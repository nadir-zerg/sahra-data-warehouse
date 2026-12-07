import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { pool, q } from "./db";

/**
 * Every table of the warehouse, read row by row with every column exactly as stored.
 *
 * The big facts are never sorted as a whole: sorting 2.4 million rows is more than the database plan allows.
 * They are read one day at a time instead (one day = one partition slice, a few thousand rows), and a cached count
 * per day turns a global row number (row 1 … row 2,461,111) into "that day, that offset".
 */

export type Kind = "fact" | "dimension" | "mart" | "catalog";
type Spec = { name: string; kind: Kind; order: string; byDay?: boolean; about: string };

/** The whitelist: only these relations can be read, in this order of columns. */
export const SPECS: Spec[] = [
  { name: "dw.fact_viewing", kind: "fact", byDay: true, order: "session_id", about: "One row per playback session" },
  { name: "dw.fact_payment", kind: "fact", byDay: true, order: "payment_id", about: "One row per payment attempt" },
  { name: "dw.fact_server_health", kind: "fact", byDay: true, order: "hour_key, server_key", about: "One row per server per hour" },
  { name: "dw.fact_subscription_daily", kind: "fact", byDay: true, order: "plan_key, geo_key", about: "One row per day, plan and city (a periodic snapshot)" },
  { name: "dw.fact_incident", kind: "fact", order: "incident_key", about: "One row per CDN incident (an accumulating snapshot)" },
  { name: "dw.dim_customer", kind: "dimension", order: "customer_key", about: "Customers, SCD Type 2 on home city" },
  { name: "dw.dim_date", kind: "dimension", order: "date_key", about: "Gregorian and Hijri calendar" },
  { name: "dw.dim_content", kind: "dimension", order: "content_key", about: "Movies and series" },
  { name: "dw.dim_geography", kind: "dimension", order: "geo_key", about: "City → country → region" },
  { name: "dw.dim_device", kind: "dimension", order: "device_key", about: "Device type → OS → app version" },
  { name: "dw.dim_server", kind: "dimension", order: "server_key", about: "CDN edge servers" },
  { name: "dw.dim_plan", kind: "dimension", order: "plan_key", about: "Subscription plans" },
  { name: "dw.dim_hour", kind: "dimension", order: "hour_key", about: "Hours and day parts" },
  { name: "dw.dim_error", kind: "dimension", order: "error_key", about: "Playback error codes" },
  { name: "dw.dim_payment_method", kind: "dimension", order: "payment_method_key", about: "Payment methods" },
  { name: "dw.dim_hierarchy", kind: "catalog", order: "dimension, hierarchy, level_no", about: "The drill paths of each dimension" },
  { name: "dw.measure_catalog", kind: "catalog", order: "fact_table, measure", about: "Every measure and its additivity" },
  { name: "mart.mv_daily_kpi", kind: "mart", order: "date_key", about: "One row per day" },
  { name: "mart.mv_country_month", kind: "mart", order: "year_month, country_code", about: "One row per country per month" },
  { name: "mart.mv_content_performance", kind: "mart", order: "content_key", about: "One row per title" },
  { name: "mart.mv_server_daily", kind: "mart", order: "date_key, server_key", about: "One row per server per day" },
  { name: "mart.mv_device_quality", kind: "mart", order: "year_month, device_type, os, app_version", about: "One row per app version per month" },
  { name: "mart.mv_payment_health", kind: "mart", order: "year_month, country_code, method_code", about: "One row per country, method and month" },
  { name: "mart.mv_viewing_heatmap", kind: "mart", order: "region, country_code, is_ramadan, day_of_week, hour_key", about: "Sessions by weekday and hour" },
  { name: "mart.mv_geo_rollup", kind: "mart", order: "year, level, region, country_code, city_name", about: "A ROLLUP over region, country and city" },
];

const SPEC = new Map(SPECS.map((s) => [s.name, s]));
export const isTable = (t: string) => SPEC.has(t);

export type Column = { name: string; type: string };
export type TableInfo = { name: string; kind: Kind; about: string; rows: number; bytes: number; columns: Column[]; byDay: boolean };
export type DayCount = { k: number; n: number; start: number };
export type Page = { table: string; from: number; total: number; columns: string[]; rows: (string | null)[][]; date: string | null };

export const PAGE_ROWS = 100;

export const TABLES_SQL = {
  columns: `
    SELECT n.nspname || '.' || c.relname AS rel, a.attname AS name, format_type(a.atttypid, a.atttypmod) AS type
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped
    WHERE n.nspname IN ('dw', 'mart') AND c.relkind IN ('r', 'p', 'm') AND NOT c.relispartition
    ORDER BY rel, a.attnum`,
  // a partitioned table has no storage of its own: its size is the sum of its partitions
  size: `SELECT COALESCE(sum(pg_total_relation_size(relid)), 0)::bigint AS bytes FROM pg_partition_tree($1::regclass)`,
  count: (t: string) => `SELECT count(*)::bigint AS n FROM ${t}`,
  days: (t: string) => `SELECT date_key AS k, count(*)::int AS n FROM ${t} GROUP BY date_key ORDER BY date_key`,
  // every value cast to text: the page shows what is stored (12.50 stays 12.50, timestamps keep their exact form)
  pageByDay: (t: string, cols: string, order: string) => `SELECT ${cols} FROM ${t} WHERE date_key = $1 ORDER BY ${order} LIMIT $2 OFFSET $3`,
  page: (t: string, cols: string, order: string) => `SELECT ${cols} FROM ${t} ORDER BY ${order} LIMIT $1 OFFSET $2`,
};

const ident = (s: string) => `"${s.replace(/"/g, '""')}"`;

async function columnsOf(): Promise<Record<string, Column[]>> {
  "use cache";
  cacheLife("days");
  cacheTag("marts");
  const rows = await q<{ rel: string; name: string; type: string }>(TABLES_SQL.columns);
  const m: Record<string, Column[]> = {};
  for (const r of rows) (m[r.rel] ??= []).push({ name: r.name, type: r.type });
  return m;
}

/** Every table with its exact row count, size on disk and columns. */
export async function getTables(): Promise<TableInfo[]> {
  "use cache";
  cacheLife("hours");
  cacheTag("marts");
  const cols = await columnsOf();
  return Promise.all(
    SPECS.map(async (s) => {
      const [[{ n }], [{ bytes }]] = await Promise.all([
        q<{ n: number }>(TABLES_SQL.count(s.name)),
        q<{ bytes: number }>(TABLES_SQL.size, [s.name]),
      ]);
      return { name: s.name, kind: s.kind, about: s.about, rows: Number(n), bytes: Number(bytes), columns: cols[s.name] ?? [], byDay: !!s.byDay };
    }),
  );
}

/** Rows per day of a fact, with the global number of each day's first row. */
export async function getDayCounts(table: string): Promise<DayCount[]> {
  "use cache";
  cacheLife("hours");
  cacheTag("marts");
  const spec = SPEC.get(table);
  if (!spec?.byDay) return [];
  const rows = await q<{ k: number; n: number }>(TABLES_SQL.days(spec.name));
  let start = 0;
  return rows.map((r) => {
    const d = { k: r.k, n: r.n, start };
    start += r.n;
    return d;
  });
}

const keyToDate = (k: number) => `${String(k).slice(0, 4)}-${String(k).slice(4, 6)}-${String(k).slice(6, 8)}`;

/** The index of the day that holds global row `from` (binary search over the running totals). */
function dayIndex(days: DayCount[], from: number) {
  let lo = 0, hi = days.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (days[mid].start <= from) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

async function arrays(sql: string, values: unknown[]): Promise<(string | null)[][]> {
  const r = await pool.query({ text: sql, values, rowMode: "array" });
  return r.rows as (string | null)[][];
}

/** The first row number of a date (or of the next date that has rows). */
export async function rowOfDate(table: string, date: string): Promise<number | null> {
  const days = await getDayCounts(table);
  const k = Number(date.replaceAll("-", ""));
  const d = days.find((x) => x.k >= k);
  return d ? d.start : days.length ? days[days.length - 1].start : null;
}

/** One page of a table: rows from..from+PAGE_ROWS, every column as text. */
export async function getPage(table: string, from: number): Promise<Page> {
  const spec = SPEC.get(table);
  if (!spec) throw new Error("unknown table");
  const columns = ((await columnsOf())[table] ?? []).map((c) => c.name);
  const cols = columns.map((c) => `${ident(c)}::text`).join(", ");

  if (!spec.byDay) {
    const total = (await getTables()).find((t) => t.name === table)?.rows ?? 0;
    const start = Math.max(0, Math.min(from, Math.max(0, total - 1)));
    const rows = await arrays(TABLES_SQL.page(spec.name, cols, spec.order), [PAGE_ROWS, start]);
    return { table, from: start, total, columns, rows, date: null };
  }

  const days = await getDayCounts(table);
  const total = days.length ? days[days.length - 1].start + days[days.length - 1].n : 0;
  const start = Math.max(0, Math.min(from, Math.max(0, total - 1)));
  const rows: (string | null)[][] = [];
  let i = dayIndex(days, start);
  let off = start - (days[i]?.start ?? 0);
  // a page can run over the end of a day: carry on into the next one
  while (rows.length < PAGE_ROWS && i < days.length) {
    rows.push(...(await arrays(TABLES_SQL.pageByDay(spec.name, cols, spec.order), [days[i].k, PAGE_ROWS - rows.length, off])));
    i++;
    off = 0;
  }
  return { table, from: start, total, columns, rows, date: days.length ? keyToDate(days[dayIndex(days, start)].k) : null };
}

/** The months a fact can be downloaded by (YYYY-MM), newest first. */
export async function monthsOf(table: string): Promise<string[]> {
  const days = await getDayCounts(table);
  return [...new Set(days.map((d) => keyToDate(d.k).slice(0, 7)))].reverse();
}

/** The SQL a reader can run to get the same rows themselves. */
export function pageSql(table: string, byDay: boolean, order: string) {
  return byDay
    ? `-- one page of one day (the table is read day by day, never sorted whole)\nSELECT *\nFROM ${table}\nWHERE date_key = 20261204\nORDER BY ${order}\nLIMIT 100 OFFSET 0;`
    : `SELECT *\nFROM ${table}\nORDER BY ${order}\nLIMIT 100 OFFSET 0;`;
}
export const orderOf = (t: string) => SPEC.get(t)?.order ?? "1";

export async function* csvOf(table: string, month: string | null): AsyncGenerator<string> {
  const spec = SPEC.get(table);
  if (!spec) throw new Error("unknown table");
  const columns = ((await columnsOf())[table] ?? []).map((c) => c.name);
  const cols = columns.map((c) => `${ident(c)}::text`).join(", ");
  const cell = (v: string | null) => (v === null ? "" : /[",\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  yield "﻿" + columns.join(",") + "\n"; // the BOM lets Excel read Arabic titles as UTF-8
  if (spec.byDay) {
    const days = (await getDayCounts(table)).filter((d) => !month || keyToDate(d.k).startsWith(month));
    for (const d of days) {
      const rows = await arrays(TABLES_SQL.pageByDay(spec.name, cols, spec.order), [d.k, d.n + 1000, 0]);
      yield rows.map((r) => r.map(cell).join(",")).join("\n") + "\n";
    }
  } else {
    for (let off = 0; ; off += 20_000) {
      const rows = await arrays(TABLES_SQL.page(spec.name, cols, spec.order), [20_000, off]);
      if (!rows.length) break;
      yield rows.map((r) => r.map(cell).join(",")).join("\n") + "\n";
      if (rows.length < 20_000) break;
    }
  }
}
