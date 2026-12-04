import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { q } from "./db";

/** The biggest table of the warehouse, browsed row by row: dw.fact_viewing, one viewer's day at a time. */

export type Day = { dateKey: number; date: string; dayName: string; rows: number; run: number | null; runType: string | null; loadedAt: string | null };
export type FactInfo = { rows: number; bytes: number; partitions: number; first: string; last: string; days: Day[] };
export type FactRow = {
  date_key: number; hour_key: number; session_id: string; started_at_utc: string;
  customer_key: number; customer_id: number; city: string; country: string;
  content_key: number; title: string; episode_no: number | null;
  device_key: number; device: string; server_key: number; server_id: string;
  plan_key: number; plan: string; error_key: number; error_code: string;
  watch_minutes: number; content_minutes: number; is_completed: boolean;
  startup_ms: number | null; rebuffer_count: number | null; rebuffer_seconds: number | null; avg_bitrate_kbps: number | null;
};

export const PAGE_SIZE = 50;

export const ROWS_SQL = {
  info: `
    SELECT (SELECT count(*) FROM dw.fact_viewing)::bigint AS rows,
           (SELECT sum(pg_relation_size(relid)) FROM pg_partition_tree('dw.fact_viewing'))::bigint AS bytes,
           (SELECT count(*) - 1 FROM pg_partition_tree('dw.fact_viewing') WHERE isleaf)::int AS partitions,
           (SELECT min(full_date)::text FROM mart.mv_daily_kpi) AS first,
           (SELECT max(full_date)::text FROM mart.mv_daily_kpi) AS last`,
  // the last 21 days, each with the load run that brought it in (daily runs log "extract YYYY-MM-DD")
  days: `
    WITH last AS (SELECT max(full_date) d FROM mart.mv_daily_kpi),
    d AS (
        SELECT f.date_key, count(*)::int AS rows
        FROM dw.fact_viewing f, last
        WHERE f.date_key BETWEEN etl.date_key(last.d - 20) AND etl.date_key(last.d)
        GROUP BY 1),
    inc AS (
        SELECT DISTINCT ON (substring(l.step FROM 'extract (\\d{4}-\\d{2}-\\d{2})'))
               substring(l.step FROM 'extract (\\d{4}-\\d{2}-\\d{2})')::date AS day, l.run_id, r.finished_at
        FROM etl.load_log l JOIN etl.load_run r USING (run_id)
        WHERE l.step LIKE 'extract %' AND r.status = 'SUCCESS'
        ORDER BY substring(l.step FROM 'extract (\\d{4}-\\d{2}-\\d{2})'), l.run_id DESC),
    full_run AS (SELECT max(run_id) id, max(finished_at) at FROM etl.load_run WHERE run_type = 'FULL' AND status = 'SUCCESS')
    SELECT d.date_key "dateKey", dd.full_date::text date, trim(dd.day_name) "dayName", d.rows,
           COALESCE(inc.run_id, full_run.id) run, CASE WHEN inc.run_id IS NOT NULL THEN 'INCREMENTAL' ELSE 'FULL' END "runType",
           to_char(COALESCE(inc.finished_at, full_run.at) AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI') "loadedAt"
    FROM d JOIN dw.dim_date dd USING (date_key) CROSS JOIN full_run
    LEFT JOIN inc ON inc.day = dd.full_date
    ORDER BY d.date_key DESC`,
  // one page of one day: the fact row as stored (keys and measures) with the dimension names next to the keys
  rows: `
    SELECT f.date_key, f.hour_key, f.session_id::text, to_char(f.started_at_utc, 'YYYY-MM-DD HH24:MI:SS') started_at_utc,
           f.customer_key, c.customer_id, c.home_city city, c.home_country_code country,
           f.content_key, ct.title, f.episode_no,
           f.device_key, dv.device_type || ' · ' || dv.os || ' ' || dv.app_version device,
           f.server_key, sv.server_id, f.plan_key, pl.plan_name plan, f.error_key, er.error_code,
           f.watch_minutes::float, f.content_minutes, f.is_completed, f.startup_ms, f.rebuffer_count,
           f.rebuffer_seconds::float, f.avg_bitrate_kbps
    FROM dw.fact_viewing f
    JOIN dw.dim_customer c USING (customer_key)
    JOIN dw.dim_content ct USING (content_key)
    JOIN dw.dim_device dv USING (device_key)
    JOIN dw.dim_server sv USING (server_key)
    JOIN dw.dim_plan pl USING (plan_key)
    JOIN dw.dim_error er USING (error_key)
    WHERE f.date_key = $1
    ORDER BY f.hour_key, f.started_at_utc, f.session_id
    LIMIT $2 OFFSET $3`,
  count: `SELECT count(*)::int n FROM dw.fact_viewing WHERE date_key = $1`,
};

export async function getFactInfo(): Promise<FactInfo> {
  "use cache";
  cacheLife("hours");
  cacheTag("marts");
  const [[info], days] = await Promise.all([
    q<Omit<FactInfo, "days">>(ROWS_SQL.info),
    q<Day>(ROWS_SQL.days),
  ]);
  return { ...info, rows: Number(info.rows), bytes: Number(info.bytes), days };
}

export async function getFactRows(dateKey: number, page: number): Promise<{ total: number; rows: FactRow[] }> {
  const [[{ n }], rows] = await Promise.all([
    q<{ n: number }>(ROWS_SQL.count, [dateKey]),
    q<FactRow>(ROWS_SQL.rows, [dateKey, PAGE_SIZE, page * PAGE_SIZE]),
  ]);
  return { total: n, rows };
}
