import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { q } from "./db";

function marts() {
  cacheLife("hours");
  cacheTag("marts");
}

export type Rel = { schema: string; name: string; kind: "table" | "partitioned" | "mview"; rows: number; bytes: number };
export type Partition = { name: string; month: string; rows: number; bytes: number };
export type IndexInfo = { table: string; name: string; method: string; partial: boolean; def: string; bytes: number };
export type Step = { step: string; read: number | null; loaded: number | null; rejected: number; startMs: number; ms: number };
export type Run = { id: number; type: string; started: string; seconds: number | null; status: string };
export type RejectReason = { reason: string; source: string; n: number; sample: Record<string, unknown> };
export type Measure = { fact: string; measure: string; expression: string; additivity: string; notOver: string[] | null; agg: string; unit: string; description: string };
export type Spelling = { raw: string; n: number; code: string | null };
export type HierarchyLevel = { dimension: string; hierarchy: string; level: number; name: string; expr: string; parent: string | null; members: number; violations: number };

export type Warehouse = {
  rels: Rel[]; partitions: Partition[]; indexes: IndexInfo[];
  runs: Run[]; steps: Step[]; rejects: RejectReason[]; measures: Measure[];
  spellings: Spelling[]; hierarchies: HierarchyLevel[]; names: Record<string, string>; commaAmounts: number; paymentRows: number; messyCities: number;
};

export async function getWarehouse(): Promise<Warehouse> {
  "use cache";
  marts();
  const [rels, partitions, indexes, runs, steps, rejects, measures, spellings, dirt, countries, hierarchies] = await Promise.all([
    // exact counts for the warehouse itself; the staging tables come from the snapshot taken at load time
    // (etl.source_profile), because the online copy ships without the raw staging data
    q<Rel>(SQL.relations),
    q<Partition>(SQL.partitions),
    q<IndexInfo>(SQL.indexes),
    q<Run>(SQL.runs),
    q<Step>(SQL.steps),
    q<RejectReason>(SQL.rejects),
    q<Measure>(SQL.measures),
    // how the CRM spells countries, and which code the ETL resolved each spelling to
    q<Spelling>(SQL.spellings),
    q<{ comma: number; payments: number; cities: number }>(SQL.quirks),
    q<{ code: string; name: string }>(SQL.countryNames),
    // older copies of the warehouse have no hierarchy metadata yet: show the card empty rather than fail the page
    q<HierarchyLevel>(SQL.hierarchies).catch(() => [] as HierarchyLevel[]),
  ]);
  return {
    rels, partitions, indexes, runs, steps, rejects, measures, spellings, hierarchies,
    names: Object.fromEntries(countries.map((c) => [c.code, c.name])),
    commaAmounts: dirt[0].comma, paymentRows: dirt[0].payments, messyCities: dirt[0].cities,
  };
}

// ------------------------------------------------------------------------------------------------ X-Ray
/** Questions X-Ray can time. The SQL is fixed here: the browser only sends the key. */
export const XRAY = {
  monthly: {
    question: "Hours watched per country and month",
    lesson: "A materialized view answers from 792 pre-aggregated rows instead of 2.4 million sessions.",
    a: { label: "From the materialized view", sql: `SELECT year_month, country_code, watch_hours FROM mart.mv_country_month` },
    b: { label: "From the fact table", sql: `SELECT d.year_month, g.country_code, round(sum(f.watch_minutes) / 60, 1) AS watch_hours
FROM dw.fact_viewing f JOIN dw.dim_date d USING (date_key) JOIN dw.dim_geography g USING (geo_key)
GROUP BY 1, 2` },
  },
  view: {
    question: "Plain view or materialized view?",
    lesson: "A plain view stores only the query, so every read scans the 2.4 million sessions again. The materialized view stored the result.",
    a: { label: "Materialized view (stored result)", sql: `SELECT year_month, country_code, sessions, watch_hours FROM mart.mv_country_month` },
    b: { label: "Plain view (stored query)", sql: `SELECT year_month, country_code, sessions, watch_hours FROM mart.v_viewing_country_month` },
  },
  rollup: {
    question: "Hours watched per year",
    lesson: "Hours are additive, so the yearly total is rolled up from the monthly view (month → year in the calendar hierarchy) instead of from the sessions. A stock such as subscribers could not be summed this way.",
    a: { label: "Roll-up from the monthly view", sql: `SELECT left(year_month, 4) AS year, sum(watch_hours) AS watch_hours
FROM mart.mv_country_month GROUP BY 1 ORDER BY 1` },
    b: { label: "From the fact table", sql: `SELECT d.year, round(sum(f.watch_minutes) / 60, 1) AS watch_hours
FROM dw.fact_viewing f JOIN dw.dim_date d USING (date_key)
GROUP BY 1 ORDER BY 1` },
  },
  ramadan: {
    question: "Sessions per hour during Ramadan",
    lesson: "The heatmap view already grouped sessions by country, Ramadan flag, weekday and hour.",
    a: { label: "From the materialized view", sql: `SELECT hour_key, sum(sessions) AS sessions FROM mart.mv_viewing_heatmap
WHERE is_ramadan GROUP BY 1 ORDER BY 1` },
    b: { label: "From the fact table", sql: `SELECT f.hour_key, count(*) AS sessions
FROM dw.fact_viewing f JOIN dw.dim_date d USING (date_key)
WHERE d.is_ramadan GROUP BY 1 ORDER BY 1` },
  },
  pruning: {
    question: "Sessions on the night of the Cairo outage",
    lesson: "Filtering on the partition key lets PostgreSQL open 1 monthly partition. The same day expressed on another column opens all of them.",
    a: { label: "Filter on date_key (partition key)", sql: `SELECT count(*) FROM dw.fact_viewing
WHERE date_key = 20250327` },
    b: { label: "Filter on started_at_utc", sql: `SELECT count(*) FROM dw.fact_viewing
WHERE started_at_utc >= '2025-03-27' AND started_at_utc < '2025-03-28'` },
  },
} as const;
export type XrayKey = keyof typeof XRAY;

export type PlanNode = { type: string; rel?: string; rows: number; ms: number; loops: number; depth: number };
export type XrayResult = { label: string; sql: string; ms: number; planMs: number; rows: number; buffers: number; partitions: number; nodes: PlanNode[] };

type RawPlan = {
  "Node Type": string; "Relation Name"?: string; "Actual Rows": number; "Actual Total Time": number; "Actual Loops": number;
  "Shared Hit Blocks"?: number; "Shared Read Blocks"?: number; Plans?: RawPlan[];
};

export async function runXray(key: XrayKey): Promise<{ question: string; lesson: string; a: XrayResult; b: XrayResult }> {
  const x = XRAY[key];
  const one = async (side: { label: string; sql: string }): Promise<XrayResult> => {
    const [r] = await q<{ "QUERY PLAN": [{ Plan: RawPlan; "Execution Time": number; "Planning Time": number }] }>(
      `EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) ${side.sql}`);
    const top = r["QUERY PLAN"][0];
    const nodes: PlanNode[] = [];
    const rels = new Set<string>();
    const walk = (p: RawPlan, depth: number) => {
      if (p["Relation Name"]?.startsWith("fact_viewing_")) rels.add(p["Relation Name"]);
      nodes.push({ type: p["Node Type"], rel: p["Relation Name"], rows: p["Actual Rows"] * p["Actual Loops"], ms: p["Actual Total Time"], loops: p["Actual Loops"], depth });
      p.Plans?.forEach((c) => walk(c, depth + 1));
    };
    walk(top.Plan, 0);
    return {
      label: side.label, sql: side.sql, ms: top["Execution Time"], planMs: top["Planning Time"], rows: top.Plan["Actual Rows"],
      buffers: (top.Plan["Shared Hit Blocks"] ?? 0) + (top.Plan["Shared Read Blocks"] ?? 0), partitions: rels.size, nodes,
    };
  };
  // one after the other, so the two do not compete for the same CPU
  const a = await one(x.a);
  const b = await one(x.b);
  return { question: x.question, lesson: x.lesson, a, b };
}

/** Every query of this file, by name. Pages show them in the SQL popup of the card that uses them. */
export const SQL = {
  relations: `
    SELECT n.nspname "schema", c.relname "name",
           CASE c.relkind WHEN 'p' THEN 'partitioned' WHEN 'm' THEN 'mview' ELSE 'table' END kind,
           CASE WHEN n.nspname IN ('dw', 'mart')
                THEN (xpath('/row/c/text()', query_to_xml(format('SELECT count(*) AS c FROM %I.%I', n.nspname, c.relname), false, true, '')))[1]::text::bigint
                ELSE greatest(c.reltuples, 0)::bigint END "rows",
           CASE WHEN c.relkind = 'p' THEN (SELECT sum(pg_total_relation_size(relid))::bigint FROM pg_partition_tree(c.oid))
                ELSE pg_total_relation_size(c.oid) END bytes
    FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname IN ('etl', 'dw', 'mart') AND c.relkind IN ('r', 'p', 'm') AND NOT c.relispartition
    UNION ALL
    SELECT 'staging', table_name, 'table', row_count, bytes FROM etl.source_profile
    ORDER BY 1, 2`,
  partitions: `
    SELECT ch.relname "name", substr(pg_get_expr(ch.relpartbound, ch.oid), 1, 200) "month",
           greatest(ch.reltuples, 0)::bigint "rows", pg_total_relation_size(ch.oid) bytes
    FROM pg_inherits i JOIN pg_class ch ON ch.oid = i.inhrelid
    WHERE i.inhparent = 'dw.fact_viewing'::regclass ORDER BY ch.relname`,
  indexes: `
    SELECT t.relname "table", ic.relname "name", am.amname method, x.indpred IS NOT NULL partial,
           pg_get_indexdef(x.indexrelid) def,
           CASE WHEN ic.relkind = 'I' THEN (SELECT sum(pg_relation_size(relid))::bigint FROM pg_partition_tree(ic.oid))
                ELSE pg_relation_size(ic.oid) END bytes
    FROM pg_index x JOIN pg_class ic ON ic.oid = x.indexrelid JOIN pg_class t ON t.oid = x.indrelid
    JOIN pg_namespace n ON n.oid = t.relnamespace JOIN pg_am am ON am.oid = ic.relam
    WHERE n.nspname IN ('dw', 'mart') AND NOT t.relispartition
    ORDER BY n.nspname, t.relname, ic.relname`,
  runs: `
    SELECT run_id id, run_type "type", started_at::text started,
           extract(epoch FROM finished_at - started_at)::float seconds,
           CASE WHEN status = 'RUNNING' AND finished_at IS NULL AND run_id < (SELECT max(run_id) FROM etl.load_run) THEN 'ABANDONED' ELSE status END status
    FROM etl.load_run ORDER BY run_id`,
  steps: `
    WITH r AS (SELECT max(run_id) id FROM etl.load_run WHERE status = 'SUCCESS' AND run_type = 'FULL'),
    s AS (SELECT min(started_at) t0 FROM etl.load_log, r WHERE run_id = r.id)
    SELECT step, rows_read "read", rows_loaded loaded, COALESCE(rows_rejected, 0) rejected,
           (extract(epoch FROM started_at - s.t0) * 1000)::int "startMs", duration_ms ms
    FROM etl.load_log, r, s WHERE run_id = r.id ORDER BY started_at`,
  rejects: `
    WITH r AS (SELECT max(e.run_id) id FROM etl.rejects e JOIN etl.load_run l USING (run_id) WHERE l.run_type = 'FULL')
    SELECT reason, source_table source, count(*)::int n,
           (array_agg(raw_row ORDER BY reject_id))[1] sample
    FROM etl.rejects, r WHERE run_id = r.id GROUP BY 1, 2 ORDER BY 3 DESC`,
  measures: `
    SELECT fact_table fact, measure, expression, additivity, not_additive_over "notOver", default_agg agg, unit, description
    FROM dw.measure_catalog ORDER BY fact_table, additivity, measure`,
  spellings: `
    SELECT raw, customers n, country_code code FROM etl.source_spelling ORDER BY 2 DESC`,
  quirks: `
    SELECT (SELECT n FROM etl.source_quirk WHERE quirk = 'decimal_comma_amounts')::int comma,
           (SELECT n FROM etl.source_quirk WHERE quirk = 'payment_rows')::int payments,
           (SELECT n FROM etl.source_quirk WHERE quirk = 'messy_city_names')::int cities`,
  hierarchies: `
    SELECT dimension, hierarchy, level_no AS level, level_name AS name, level_expr AS expr, parent_name AS parent,
           members, violations
    FROM dw.check_hierarchies()`,
  countryNames: `
    SELECT DISTINCT country_code code, country_name name FROM dw.dim_geography WHERE geo_key <> 0`,
} as const;
