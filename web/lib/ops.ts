import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { q } from "./db";

function marts() {
  cacheLife("hours");
  cacheTag("marts");
}

export type Incident = {
  id: string; server: string; city: string; country: string; utcOffset: number; category: string; severity: string;
  errorCode: string; description: string; rootCause: string | null;
  startedAt: string; detectedAt: string | null; resolvedAt: string | null;
  mttd: number | null; mttr: number | null; sessions: number; customers: number; risk: number;
};

/** The accumulating snapshot: one row per incident, milestones filled in as it moves along. */
export async function getIncidents(): Promise<Incident[]> {
  "use cache";
  marts();
  return q<Incident>(SQL.incidents);
}

export type OpsKpis = {
  errorRate: number; errorRatePrev: number; startup: number; startupPrev: number;
  rebufferPerHour: number; rebufferPerHourPrev: number; availability: number; availabilityPrev: number;
  incidents30: number; incidentsPrev: number; mttdMedian: number; mttrMedian: number; asOf: string;
};

export async function getOpsKpis(): Promise<OpsKpis> {
  "use cache";
  marts();
  const [k] = await q<OpsKpis>(SQL.kpis);
  return k;
}

export type HeatCell = { server: string; d: string; errorRate: number; down: number; incidents: number };
export type ServerRow = { server: string; city: string; country: string; region: string; provider: string };

/** CDN heartbeat: daily 5xx rate per server for the last N days. */
export async function getServerHeat(days = 120): Promise<{ servers: ServerRow[]; cells: HeatCell[]; dates: string[] }> {
  "use cache";
  marts();
  const servers = await q<ServerRow>(SQL.servers);
  const cells = await q<HeatCell>(SQL.heat, [days]);
  const dates = [...new Set(cells.map((c) => c.d))].sort();
  return { servers, cells, dates };
}

export type ReleasePoint = { m: string; androidTv: number; otherTv: number; share52: number };
export type ReleaseRow = { version: string; first: string; last: string; sessions: number; startup: number; p95: number; completion: number; errorRate: number };

/** Smart TV startup time per month: Android TV vs every other TV OS, and the Android TV versions. */
export async function getReleases(): Promise<{ series: ReleasePoint[]; versions: ReleaseRow[] }> {
  "use cache";
  marts();
  const series = await q<ReleasePoint>(SQL.releaseSeries);
  const versions = await q<ReleaseRow>(SQL.releaseVersions);
  return { series, versions };
}

export type TimelinePoint = { t: string; sessions: number; errors: number };

/** Drill-through to the grain: 10-minute buckets of fact_viewing around an incident, for that server. */
export async function getIncidentTimeline(id: string): Promise<{ points: TimelinePoint[]; incident: { started: string; detected: string; resolved: string } } | null> {
  "use cache";
  marts();
  const [inc] = await q<{ server_key: number; started: string; detected: string; resolved: string; from_key: number; to_key: number }>(SQL.incident, [id]);
  if (!inc) return null;
  // date_key bounds let the planner prune the monthly partitions of fact_viewing
  const points = await q<TimelinePoint>(SQL.timeline, [inc.server_key, inc.from_key, inc.to_key, inc.started, inc.resolved]);
  return { points, incident: { started: inc.started, detected: inc.detected, resolved: inc.resolved } };
}

/** Every query of this file, by name. Pages show them in the SQL popup of the card that uses them. */
export const SQL = {
  incidents: `
    SELECT i.incident_id AS id, s.server_id AS server, s.city_name AS city, s.country_code AS country, g.utc_offset AS "utcOffset",
           i.category, i.severity, e.error_code AS "errorCode", e.description, i.root_cause AS "rootCause",
           to_char(i.started_at_utc, 'YYYY-MM-DD"T"HH24:MI') AS "startedAt",
           to_char(i.detected_at_utc, 'YYYY-MM-DD"T"HH24:MI') AS "detectedAt",
           to_char(i.resolved_at_utc, 'YYYY-MM-DD"T"HH24:MI') AS "resolvedAt",
           i.mttd_minutes AS mttd, i.mttr_minutes AS mttr, COALESCE(i.sessions_affected, 0) AS sessions,
           COALESCE(i.customers_affected, 0) AS customers, COALESCE(i.est_revenue_at_risk_usd, 0) AS risk
    FROM dw.fact_incident i JOIN dw.dim_server s USING (server_key) JOIN dw.dim_geography g ON g.geo_key = s.geo_key
    JOIN dw.dim_error e ON e.error_key = i.error_key
    ORDER BY i.started_at_utc`,
  kpis: `
    WITH last AS (SELECT max(full_date) d FROM mart.mv_daily_kpi),
    w AS (SELECT k.*, CASE WHEN k.full_date > l.d - 30 THEN 'cur' WHEN k.full_date > l.d - 60 THEN 'prev' END win
          FROM mart.mv_daily_kpi k, last l),
    v AS (SELECT win, sum(error_rate * sessions) / sum(sessions) er,
                 sum(avg_startup_ms * sessions) / sum(sessions) su,
                 sum(rebuffer_hours) * 3600 / sum(watch_hours) rb            -- rebuffer seconds per hour watched
          FROM w WHERE win IS NOT NULL GROUP BY win),
    s AS (SELECT CASE WHEN to_date(d.date_key::text, 'YYYYMMDD') > l.d - 30 THEN 'cur' ELSE 'prev' END win,
                 1 - sum(d.down_minutes)::numeric / (count(*) * 1440) av
          FROM mart.mv_server_daily d, last l
          WHERE to_date(d.date_key::text, 'YYYYMMDD') > l.d - 60 GROUP BY 1),
    i AS (SELECT count(*) FILTER (WHERE started_at_utc::date > l.d - 30) c30,
                 count(*) FILTER (WHERE started_at_utc::date <= l.d - 30 AND started_at_utc::date > l.d - 60) cprev,
                 percentile_cont(0.5) WITHIN GROUP (ORDER BY mttd_minutes) FILTER (WHERE started_at_utc::date > l.d - 365) mttd,
                 percentile_cont(0.5) WITHIN GROUP (ORDER BY mttr_minutes) FILTER (WHERE started_at_utc::date > l.d - 365) mttr
          FROM dw.fact_incident, last l)
    SELECT (SELECT er FROM v WHERE win='cur') "errorRate", (SELECT er FROM v WHERE win='prev') "errorRatePrev",
           (SELECT su FROM v WHERE win='cur') startup, (SELECT su FROM v WHERE win='prev') "startupPrev",
           (SELECT rb FROM v WHERE win='cur') "rebufferPerHour", (SELECT rb FROM v WHERE win='prev') "rebufferPerHourPrev",
           (SELECT av FROM s WHERE win='cur') availability, (SELECT av FROM s WHERE win='prev') "availabilityPrev",
           i.c30 "incidents30", i.cprev "incidentsPrev", i.mttd "mttdMedian", i.mttr "mttrMedian", (SELECT d::text FROM last) "asOf"
    FROM i`,
  servers: `
    SELECT server_id AS server, city_name AS city, country_code AS country, region, provider FROM dw.dim_server ORDER BY region, country_code, server_id`,
  heat: `
    SELECT server_id AS server, to_char(to_date(date_key::text, 'YYYYMMDD'), 'YYYY-MM-DD') AS d, COALESCE(error_rate, 0) AS "errorRate",
           down_minutes AS down, incidents
    FROM mart.mv_server_daily
    WHERE date_key > to_char((SELECT max(full_date) FROM mart.mv_daily_kpi) - $1::int, 'YYYYMMDD')::int`,
  releaseSeries: `
    SELECT year_month AS m,
           round(sum(avg_startup_ms * sessions) FILTER (WHERE os = 'Android TV') / NULLIF(sum(sessions) FILTER (WHERE os = 'Android TV'), 0)) AS "androidTv",
           round(sum(avg_startup_ms * sessions) FILTER (WHERE os <> 'Android TV') / NULLIF(sum(sessions) FILTER (WHERE os <> 'Android TV'), 0)) AS "otherTv",
           round(COALESCE(sum(sessions) FILTER (WHERE os = 'Android TV' AND app_version = '5.2'), 0)::numeric
                 / NULLIF(sum(sessions) FILTER (WHERE os = 'Android TV'), 0), 3) AS share52
    FROM mart.mv_device_quality WHERE device_type = 'Smart TV'
      AND year_month < (SELECT max(year_month) FROM mart.mv_device_quality)
    GROUP BY 1 ORDER BY 1`,
  releaseVersions: `
    SELECT app_version AS version, min(year_month) AS first, max(year_month) AS last, sum(sessions) AS sessions,
           round(sum(avg_startup_ms * sessions) / sum(sessions)) AS startup, round(max(p95_startup_ms)) AS p95,
           round(sum(completion_rate * sessions) / sum(sessions), 3) AS completion,
           round(sum(error_rate * sessions) / sum(sessions), 4) AS "errorRate"
    FROM mart.mv_device_quality WHERE os = 'Android TV' GROUP BY 1 ORDER BY 1`,
  incident: `
    SELECT server_key, started_at_utc::text started, detected_at_utc::text detected, resolved_at_utc::text resolved,
           to_char(started_at_utc - interval '4 hours', 'YYYYMMDD')::int from_key,
           to_char(COALESCE(resolved_at_utc, started_at_utc) + interval '4 hours', 'YYYYMMDD')::int to_key
    FROM dw.fact_incident WHERE incident_id = $1`,
  timeline: `
    SELECT to_char(date_bin('10 minutes', f.started_at_utc, timestamp '2000-01-01'), 'YYYY-MM-DD"T"HH24:MI') AS t,
           count(*) AS sessions, count(*) FILTER (WHERE f.error_key <> 0) AS errors
    FROM dw.fact_viewing f
    WHERE f.server_key = $1 AND f.date_key BETWEEN $2 AND $3
      AND f.started_at_utc BETWEEN $4::timestamp - interval '3 hours' AND COALESCE($5::timestamp, $4::timestamp) + interval '3 hours'
    GROUP BY 1 ORDER BY 1`,
} as const;
