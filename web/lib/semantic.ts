import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { q } from "./db";

/**
 * The semantic layer: what the assistant may query, at which grain, and how each measure may be aggregated.
 * The model only sees this description (never the raw catalogue of the database), and every SQL it writes is
 * checked against it before it runs (see guardSql).
 */

type Rel = { name: string; grain: string; use: string; columns: string };

export const RELATIONS: Rel[] = [
  {
    name: "mart.mv_daily_kpi", grain: "one row per day (whole company)",
    use: "daily trends of subscribers, MRR, churn, viewing and revenue; Ramadan/Eid comparisons",
    columns: "date_key int (YYYYMMDD), full_date date, day_name, is_weekend, is_ramadan, ramadan_day, is_eid, season, hijri_label, active_subscribers*, mrr_usd*, new_subscribers, reactivated, churned_voluntary, churned_involuntary, sessions, watch_hours, viewers†, completion_rate† (0-1), error_rate† (0-1), avg_startup_ms†, rebuffer_hours, revenue_usd, payment_attempts, failed_payments",
  },
  {
    name: "mart.mv_country_month", grain: "one row per country per month",
    use: "comparing countries, monthly trends per country",
    columns: "year_month char(7) 'YYYY-MM', country_code char(2), country_name, region, currency, active_end* (subscribers at month end), mrr_end* (MRR at month end, USD), new_subscribers, reactivated, churned_voluntary, churned_involuntary, sessions, watch_hours, viewers†, completion_rate†, error_rate†, avg_startup_ms†, revenue_usd, revenue_local, payment_attempts, failed_payments",
  },
  {
    name: "mart.mv_content_performance", grain: "one row per title (all time)",
    use: "top titles, genres, originals vs licensed, cost per watch hour, zombie titles (paid for, barely watched)",
    columns: "content_key, title, content_type ('Movie'|'Series'), genre (Action, Comedy, Documentary, Drama, Historical, Horror, Kids, Reality, Romance, Thriller), original_language, language_family, is_sahra_original, is_ramadan_series, ramadan_year, license_cost_usd, available_from, sessions, viewers†, watch_hours, completion_rate†, cost_per_watch_hour†, is_zombie",
  },
  {
    name: "mart.mv_viewing_heatmap", grain: "one row per country × Ramadan flag × weekday × hour",
    use: "when people watch: hour of day, weekday, Ramadan vs normal days",
    columns: "region, country_code, is_ramadan, day_of_week (1=Monday … 7=Sunday), hour_key 0-23 (local time), sessions, watch_hours",
  },
  {
    name: "mart.mv_server_daily", grain: "one row per server per day",
    use: "server reliability, outages, latency, CDN errors per country",
    columns: "date_key, server_key, server_id, country_code, region, provider, requests, errors_5xx, error_rate†, max_p95_latency_ms†, avg_cpu_pct†, down_minutes, incidents",
  },
  {
    name: "mart.mv_payment_health", grain: "one row per month × country × payment method",
    use: "payment failures by method and country",
    columns: "year_month, country_code, method_code, attempts, failed, failure_rate†, top_failure_reason, revenue_usd",
  },
  {
    name: "mart.mv_device_quality", grain: "one row per month × device type × OS × app version",
    use: "playback quality per device and app version",
    columns: "year_month, device_type, os, app_version, sessions, avg_startup_ms†, p95_startup_ms†, completion_rate†, error_rate†",
  },
  {
    name: "mart.mv_geo_rollup", grain: "one row per year × level ('all'|'region'|'country'|'city') (a ROLLUP)",
    use: "viewing by region, country or city per year. Always filter on level, or rows are counted twice",
    columns: "year, region, country_code, city_name, level, sessions, watch_hours, viewers†",
  },
  {
    name: "dw.fact_viewing", grain: "one row per playback session (2.4 million rows, partitioned by date_key)",
    use: "only when no mart answers: e.g. per device + per genre combinations, single days. Always filter on date_key",
    columns: "date_key, hour_key, customer_key, content_key, device_key, geo_key, server_key, plan_key, error_key (0 = no error), started_at_utc, watch_minutes, content_minutes, is_completed, startup_ms, rebuffer_count, rebuffer_seconds, avg_bitrate_kbps",
  },
  {
    name: "dw.fact_payment", grain: "one row per payment attempt",
    use: "payments by plan or detail not in mv_payment_health",
    columns: "payment_id, date_key, customer_key, plan_key, geo_key, payment_method_key, paid_at, status ('SUCCESS'|'FAILED'), failure_reason, attempt_no, is_renewal, currency, amount_local, amount_usd",
  },
  {
    name: "dw.fact_subscription_daily", grain: "one row per day × plan × city (periodic snapshot)",
    use: "subscribers or MRR per plan",
    columns: "date_key, plan_key, geo_key, active_subscribers*, new_subscribers, reactivated, churned_voluntary, churned_involuntary, mrr_usd*",
  },
  {
    name: "dw.fact_incident", grain: "one row per incident (accumulating snapshot)",
    use: "incidents, MTTD/MTTR, root causes",
    columns: "incident_id, server_key, error_key, started_date_key, detected_date_key, resolved_date_key, started_at_utc, category, severity, root_cause, mttd_minutes†, mttr_minutes†, sessions_affected, customers_affected, est_revenue_at_risk_usd",
  },
  { name: "dw.dim_date", grain: "one row per day", use: "calendar and Hijri attributes", columns: "date_key, full_date, day_name, day_of_week, is_weekend, month, month_name, quarter, year, year_month, hijri_month_name, hijri_year, hijri_label, is_ramadan, ramadan_day, is_eid, holiday_name, season" },
  { name: "dw.dim_geography", grain: "one row per city", use: "geo_key → city, country, region", columns: "geo_key, city_name, country_code, country_name, region, currency" },
  { name: "dw.dim_content", grain: "one row per title", use: "content_key → title, genre…", columns: "content_key, title, content_type, genre, original_language, is_sahra_original, is_ramadan_series, license_cost_usd" },
  { name: "dw.dim_device", grain: "one row per device × OS × app version", use: "device_key → device", columns: "device_key, device_type, os, app_version" },
  { name: "dw.dim_plan", grain: "one row per plan", use: "plan_key → plan", columns: "plan_key, plan_code, plan_name, base_price_usd, max_quality, screens" },
  { name: "dw.dim_server", grain: "one row per server", use: "server_key → server", columns: "server_key, server_id, city_name, country_code, region, provider, capacity_gbps" },
  { name: "dw.dim_error", grain: "one row per error code", use: "error_key → error", columns: "error_key, error_code, category, severity, description" },
  { name: "dw.dim_payment_method", grain: "one row per payment method", use: "payment_method_key → method", columns: "payment_method_key, method_code, method_name, method_family" },
  { name: "dw.dim_hour", grain: "one row per hour", use: "hour_key → label and part of day", columns: "hour_key, hour_label, day_part" },
  { name: "dw.dim_customer", grain: "one row per customer version (SCD type 2)", use: "only aggregated: acquisition channel, age band, home country. Filter is_current = true", columns: "customer_key, age_band, acquisition_channel, signup_date, home_country_code, home_region, is_current" },
];

const ALLOWED = new Set(RELATIONS.map((r) => r.name));

/** Pre-aggregated columns that must never be summed (or averaged without weights) across rows. */
const NON_ADDITIVE = ["viewers", "completion_rate", "error_rate", "avg_startup_ms", "p95_startup_ms", "cost_per_watch_hour",
  "failure_rate", "max_p95_latency_ms", "avg_cpu_pct", "mttd_minutes", "mttr_minutes"];
/** Stock measures: they can be summed across places or plans, never across days or months. */
const SEMI_ADDITIVE = ["active_subscribers", "mrr_usd", "active_end", "mrr_end"];

export type Coverage = { first: string; last: string; countries: string };

export async function getCoverage(): Promise<Coverage> {
  "use cache";
  cacheLife("hours");
  cacheTag("marts");
  const [r] = await q<Coverage>(`
    SELECT min(full_date)::text first, max(full_date)::text last,
           (SELECT string_agg(DISTINCT country_code || '=' || country_name, ', ') FROM dw.dim_geography WHERE geo_key <> 0) countries
    FROM mart.mv_daily_kpi`);
  return r;
}

export function describe(c: Coverage): string {
  const rels = RELATIONS.map((r) => `- ${r.name} — ${r.grain}. Use for: ${r.use}.\n  Columns: ${r.columns}`).join("\n");
  return `DATA: Sahra, a fictional Arab streaming service. Data covers ${c.first} to ${c.last}; "now", "this month" and "last month" mean relative to ${c.last}.
Countries: ${c.countries}. Regions: Arabian Peninsula, Levant & Iraq, Nile Valley, Maghreb, Horn & Islands. Plans (plan_code): BASIC, MOBILE, STANDARD, PREMIUM. Amounts are in USD unless the column says local.

RELATIONS (PostgreSQL; always qualify with the schema):
${rels}

MEASURE RULES (from dw.measure_catalog):
- † non-additive: never SUM or plain AVG them across rows. Recompute from additive parts when you aggregate, e.g.
  completion rate across days = sum(completion_rate*sessions)/sum(sessions); error rate likewise weighted by sessions;
  failure rate = sum(failed)::numeric/sum(attempts); viewers cannot be added across days, countries or titles —
  say so, or use the value of a single row.
- * semi-additive (stocks): may be summed across countries/plans for ONE date or month, never across dates. For a period,
  take the last date's value or an AVG over dates.
- Everything else (sessions, watch_hours, revenue_usd, new_subscribers, churned_*, requests, down_minutes, attempts…) is additive.
- Rates are fractions 0-1; multiply by 100 for a percentage.`;
}

/** Checks a model-written SQL statement before it runs. Returns a reason when it must be rejected. */
export function guardSql(sql: string): string | null {
  const s = sql.trim().replace(/;\s*$/, "");
  const lower = s.toLowerCase();
  if (!/^(select|with)\b/.test(lower)) return "Only one SELECT (or WITH … SELECT) statement is allowed.";
  if (s.includes(";")) return "Only one statement is allowed.";
  if (/\b(insert|update|delete|merge|drop|alter|create|truncate|grant|revoke|copy|call|do|vacuum|analyze|refresh|set|reset|lock|listen|notify|prepare|execute)\b/.test(lower.replace(/'[^']*'/g, "''")))
    return "The statement contains a keyword that is not allowed in a read-only question.";
  // Quoted identifiers ("pg_catalog"."pg_authid", "etl".x) would slip past the name checks below, so they are refused.
  // Only a quoted column alias after AS is allowed (readable Arabic or French headers).
  if (lower.replace(/'[^']*'/g, "''").replace(/\bas\s+"[^"]*"/g, "as x").includes('"'))
    return "Quoted identifiers are not allowed: write plain schema.table and column names.";
  if (/\b(pg_\w+|current_setting|set_config|dblink\w*|lo_\w+|query_to_xml)\s*\(/.test(lower)) return "System functions are not allowed.";
  if (/\b(pg_catalog|information_schema|staging|etl|public)\s*\./.test(lower)) return "Only the dw and mart schemas described above may be queried.";
  for (const m of lower.matchAll(/\b(dw|mart)\.([a-z_][a-z0-9_]*)/g)) {
    const rel = `${m[1]}.${m[2]}`;
    if (!ALLOWED.has(rel)) return `${rel} is not part of the semantic layer.`;
  }
  // dw.fact_viewing holds 2.4 million rows partitioned by date_key: without a date_key filter every partition is read.
  if (/\bdw\.fact_viewing\b/.test(lower) && !/\bwhere\b[\s\S]*\bdate_key\s*(=|<|>|between\b|in\b)/.test(lower))
    return "dw.fact_viewing must be filtered on date_key (e.g. WHERE f.date_key BETWEEN 20261101 AND 20261130) so only the needed partitions are read.";
  // additivity guard
  for (const col of NON_ADDITIVE) {
    const re = new RegExp(`\\b(sum|avg)\\s*\\(\\s*(distinct\\s+)?([a-z_]+\\.)?${col}\\s*\\)`);
    if (re.test(lower)) return `${col} is non-additive: it cannot be summed or plainly averaged across rows. Recompute it from additive parts (weighted by sessions/attempts) or report a single row.`;
  }
  for (const col of SEMI_ADDITIVE) {
    const re = new RegExp(`\\bsum\\s*\\(\\s*([a-z_]+\\.)?${col}\\s*\\)`);
    if (!re.test(lower)) continue;
    if (/mart\.mv_daily_kpi/.test(lower)) return `${col} is a stock (semi-additive): mv_daily_kpi has one row per day, so SUM adds days together. Take the last day's value or AVG over days.`;
    const grouped = /group\s+by[\s\S]*\b(date_key|full_date|year_month)\b/.test(lower) || /\b(date_key|year_month|full_date)\s*=/.test(lower);
    if (!grouped) return `${col} is a stock (semi-additive): it may be summed across places or plans for one date or month, never across dates. Group by the date (or year_month) or filter to one.`;
  }
  return null;
}
