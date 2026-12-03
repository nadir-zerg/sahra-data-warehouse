import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { q } from "./db";

/** Every reader of the marts is cached under the "marts" tag: an ETL run (Chaos Mode) revalidates it. */
function marts() {
  cacheLife("hours");
  cacheTag("marts");
}

export type DayRow = {
  date: string;
  active: number;
  mrr: number;
  newSubs: number;
  churned: number;
  sessions: number;
  watchHours: number;
  errorRate: number;
  revenue: number;
  attempts: number;
  failed: number;
  isRamadan: boolean;
  isEid: boolean;
};

export async function getDaily(): Promise<DayRow[]> {
  "use cache";
  marts();
  return q<DayRow>(SQL.daily);
}

export async function getAsOf() {
  "use cache";
  marts();
  const [r] = await q<{ date: string; dayName: string; hijri: string }>(SQL.asOf);
  return r;
}

export type CountryRevenue = { code: string; name: string; revenue: number; active: number };

/** Revenue of the last complete month per country, plus month-end subscribers (semi-additive: last day). */
export async function getCountryRevenue(): Promise<{ month: string; rows: CountryRevenue[] }> {
  "use cache";
  marts();
  const [{ month }] = await q<{ month: string }>(SQL.lastFullMonth);
  const rows = await q<CountryRevenue>(SQL.countryRevenue, [month]);
  return { month, rows };
}

export type Story = {
  id: string;
  kicker: string;
  title: string;
  figure: string;
  figureLabel: string;
  body: string;
  /** values for the {placeholders} in kicker, title, figureLabel and body (the texts are translation keys) */
  v: Record<string, string | number>;
  /** ISO date shown after the kicker, formatted in the reader's language */
  date?: string;
  href: string;
  tone: "critical" | "serious" | "warning" | "good" | "info";
};

/** The data's own stories, each number computed live from the marts and facts. */
export async function getStories(): Promise<Story[]> {
  "use cache";
  marts();
  const [ram] = await q<{ ram: number; normal: number; iftar: number; other: number }>(SQL.storyRamadan);
  const [inc] = await q<{ id: string; server: string; mttd: number; mttr: number; customers: number; risk: number; date: string }>(SQL.storyOutage);
  const [dz] = await q<{ peak: number; base: number; month: string }>(SQL.storyCarrier);
  const [tv] = await q<{ bad: number; good: number; completion: number; okCompletion: number }>(SQL.storyTv);
  const [z] = await q<{ n: number; cost: number; hours: number }>(SQL.storyZombie);
  const [eid] = await q<{ after: number; normal: number }>(SQL.storyEid);

  const pct = (x: number) => `${Math.round(x * 100)}%`;
  return [
    {
      id: "outage", kicker: "Incident", date: inc.date, tone: "critical",
      title: "The night {server} went dark",
      figure: inc.customers.toLocaleString("en-US"), figureLabel: "customers hit",
      body: "During a season finale. Detected after {mttd} min, fixed after {mttr} min. ${risk} of monthly revenue at risk.",
      v: { server: inc.server, mttd: inc.mttd, mttr: inc.mttr, risk: Math.round(inc.risk).toLocaleString("en-US") },
      href: "/operations",
    },
    {
      id: "carrier", kicker: "Payments · Algeria", tone: "serious",
      title: "Carrier billing is failing quietly",
      figure: pct(dz.peak), figureLabel: "carrier failures at the peak ({month})",
      body: "Normally {base}. Customers do not cancel. Their payment fails, and they disappear as involuntary churn.",
      v: { month: dz.month, base: pct(dz.base) },
      href: "/finance",
    },
    {
      id: "ramadan", kicker: "Audience · Ramadan 2025", tone: "info",
      title: "Ramadan is our Super Bowl",
      figure: `×${(ram.ram / ram.normal).toFixed(1)}`, figureLabel: "daily sessions vs a normal day",
      body: "Viewing almost stops at Iftar (18–19h, {iftar} sessions) and explodes after Taraweeh (21–23h, {other}).",
      v: { iftar: Math.round(ram.iftar).toLocaleString("en-US"), other: Math.round(ram.other).toLocaleString("en-US") },
      href: "/audience",
    },
    {
      id: "eid", kicker: "Retention · after Eid", tone: "warning",
      title: "The Eid cliff",
      figure: `×${(eid.after / eid.normal).toFixed(1)}`, figureLabel: "voluntary cancellations in Eid week",
      body: "Viewers who joined for the Ramadan series leave as soon as it ends. Retention offers belong on the last night of Ramadan.",
      v: {},
      href: "/audience",
    },
    {
      id: "tv", kicker: "Product · Android TV app 5.2", tone: "serious",
      title: "A release that made TVs slow",
      figure: `${(tv.bad / 1000).toFixed(1)} s`, figureLabel: "startup time, vs {good} s on other TVs",
      body: "Only one OS and one version. Viewers finish {c} of what they start, vs {ok} elsewhere.",
      v: { good: (tv.good / 1000).toFixed(1), c: pct(tv.completion), ok: pct(tv.okCompletion) },
      href: "/operations",
    },
    {
      id: "zombie", kicker: "Content · licence spend", tone: "warning",
      title: "Zombie titles",
      figure: `$${(z.cost / 1e6).toFixed(1)}M`, figureLabel: "licence cost of {n} titles",
      body: "They were watched for only {h} hours in total, more than $30,000 per hour watched.",
      v: { n: z.n, h: Math.round(z.hours).toLocaleString("en-US") },
      href: "/audience",
    },
  ];
}

function fmtDate(d: string) {
  return new Date(d + "T00:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

export type MapCountryMonth = {
  m: string; code: string; active: number; mrr: number; revenue: number; watch: number; sessions: number;
  errorRate: number; failRate: number; churned: number; newSubs: number;
};
export type MapCity = { code: string; city: string; lat: number; lon: number; watch: number; viewers: number };
export type MapServer = {
  id: string; code: string; city: string; lat: number; lon: number; provider: string; capacity: number;
  errorRate: number; incidents: number; downMinutes: number;
};
export type MapCountry = { code: string; name: string; region: string; currency: string };
export type MapServerMonth = { id: string; m: string; errorRate: number; incidents: number; downMinutes: number };

/** Everything the 3D map needs, in one cached payload (~1k rows). */
export async function getMapData() {
  "use cache";
  marts();
  const [countries, months, cities, servers, serverMonths] = await Promise.all([
    q<MapCountry>(SQL.mapCountries),
    q<MapCountryMonth>(SQL.mapMonths),
    // city level of the ROLLUP mart for the latest year
    q<MapCity>(SQL.mapCities),
    q<MapServer>(SQL.mapServers),
    q<MapServerMonth>(SQL.mapServerMonths),
  ]);
  return { countries, months, cities, servers, serverMonths };
}

/** Every query of this file, by name. Pages show them in the SQL popup of the card that uses them. */
export const SQL = {
  daily: `
    SELECT full_date AS date, active_subscribers AS active, mrr_usd AS mrr, new_subscribers + reactivated AS "newSubs",
           churned_voluntary + churned_involuntary AS churned, COALESCE(sessions, 0) AS sessions,
           COALESCE(watch_hours, 0) AS "watchHours", COALESCE(error_rate, 0) AS "errorRate",
           COALESCE(revenue_usd, 0) AS revenue, COALESCE(payment_attempts, 0) AS attempts,
           COALESCE(failed_payments, 0) AS failed, is_ramadan AS "isRamadan", is_eid AS "isEid"
    FROM mart.mv_daily_kpi ORDER BY date_key`,
  asOf: `
    SELECT full_date AS date, trim(day_name) AS "dayName", hijri_label AS hijri
    FROM mart.mv_daily_kpi ORDER BY date_key DESC LIMIT 1`,
  lastFullMonth: `
    SELECT max(year_month) AS month FROM mart.mv_country_month
    WHERE year_month < (SELECT max(year_month) FROM mart.mv_country_month)`,
  countryRevenue: `
    SELECT country_code AS code, country_name AS name, COALESCE(revenue_usd, 0) AS revenue, active_end AS active
    FROM mart.mv_country_month WHERE year_month = $1 ORDER BY revenue_usd DESC NULLS LAST`,
  storyRamadan: `
    WITH d AS (SELECT is_ramadan, avg(sessions) s FROM mart.mv_daily_kpi WHERE full_date BETWEEN '2025-01-01' AND '2025-12-31' GROUP BY 1),
         h AS (SELECT sum(sessions) FILTER (WHERE hour_key IN (18,19)) iftar, sum(sessions) FILTER (WHERE hour_key IN (21,22,23)) other
               FROM mart.mv_viewing_heatmap WHERE is_ramadan)
    SELECT (SELECT s FROM d WHERE is_ramadan) ram, (SELECT s FROM d WHERE NOT is_ramadan) normal, h.iftar, h.other FROM h`,
  storyOutage: `
    SELECT i.incident_id id, s.server_id server, i.mttd_minutes mttd, i.mttr_minutes mttr,
           i.customers_affected customers, i.est_revenue_at_risk_usd risk, i.started_at_utc::date::text date
    FROM dw.fact_incident i JOIN dw.dim_server s USING (server_key)
    ORDER BY i.customers_affected DESC NULLS LAST LIMIT 1`,
  storyCarrier: `
    SELECT max(failure_rate) peak,
           (SELECT round(avg(failure_rate), 4) FROM mart.mv_payment_health WHERE country_code='DZ' AND method_code='CARRIER' AND year_month < '2025-08') base,
           (array_agg(year_month ORDER BY failure_rate DESC))[1] AS "month"
    FROM mart.mv_payment_health WHERE country_code='DZ' AND method_code='CARRIER'`,
  storyTv: `
    SELECT round(sum(avg_startup_ms * sessions) FILTER (WHERE os='Android TV' AND app_version='5.2') / sum(sessions) FILTER (WHERE os='Android TV' AND app_version='5.2')) bad,
           round(sum(avg_startup_ms * sessions) FILTER (WHERE device_type='Smart TV' AND NOT (os='Android TV' AND app_version='5.2')) / sum(sessions) FILTER (WHERE device_type='Smart TV' AND NOT (os='Android TV' AND app_version='5.2'))) good,
           round(sum(completion_rate * sessions) FILTER (WHERE os='Android TV' AND app_version='5.2') / sum(sessions) FILTER (WHERE os='Android TV' AND app_version='5.2'), 3) completion,
           round(sum(completion_rate * sessions) FILTER (WHERE device_type='Smart TV' AND NOT (os='Android TV' AND app_version='5.2')) / sum(sessions) FILTER (WHERE device_type='Smart TV' AND NOT (os='Android TV' AND app_version='5.2')), 3) "okCompletion"
    FROM mart.mv_device_quality`,
  storyZombie: `
    SELECT count(*) n, sum(license_cost_usd) cost, sum(watch_hours) hours FROM mart.mv_content_performance WHERE is_zombie`,
  storyEid: `
    WITH e AS (SELECT k.full_date FROM mart.mv_daily_kpi k     -- Eid al-Fitr: the Eid day right after Ramadan
               JOIN mart.mv_daily_kpi p ON p.full_date = k.full_date - 1 AND p.is_ramadan WHERE k.is_eid)
    SELECT avg(k.churned_voluntary) FILTER (WHERE EXISTS (SELECT 1 FROM e WHERE k.full_date BETWEEN e.full_date AND e.full_date + 6)) after,
           avg(k.churned_voluntary) FILTER (WHERE NOT k.is_ramadan AND NOT EXISTS (SELECT 1 FROM e WHERE k.full_date BETWEEN e.full_date - 40 AND e.full_date + 20)) normal
    FROM mart.mv_daily_kpi k`,
  mapCountries: `
    SELECT DISTINCT country_code AS code, country_name AS name, region, currency FROM mart.mv_country_month ORDER BY 2`,
  mapMonths: `
    SELECT year_month AS m, country_code AS code, active_end AS active, round(mrr_end) AS mrr, COALESCE(round(revenue_usd), 0) AS revenue,
           COALESCE(round(watch_hours), 0) AS watch, COALESCE(sessions, 0) AS sessions, COALESCE(error_rate, 0) AS "errorRate",
           COALESCE(round(failed_payments::numeric / NULLIF(payment_attempts, 0), 4), 0) AS "failRate",
           churned_voluntary + churned_involuntary AS churned, new_subscribers + reactivated AS "newSubs"
    FROM mart.mv_country_month ORDER BY 1, 2`,
  mapCities: `
    SELECT r.country_code AS code, r.city_name AS city, g.latitude AS lat, g.longitude AS lon, round(r.watch_hours) AS watch, r.viewers
    FROM mart.mv_geo_rollup r JOIN dw.dim_geography g ON g.city_name = r.city_name AND g.country_code = r.country_code
    WHERE r.level = 'city' AND r.year = (SELECT max(year) FROM mart.mv_geo_rollup) AND g.latitude IS NOT NULL`,
  mapServers: `
    SELECT s.server_id AS id, s.country_code AS code, s.city_name AS city, g.latitude AS lat, g.longitude AS lon, s.provider,
           s.capacity_gbps AS capacity,
           COALESCE(round(sum(d.errors_5xx) FILTER (WHERE d.date_key > to_char((SELECT max(full_date) FROM mart.mv_daily_kpi) - 30, 'YYYYMMDD')::int)::numeric
                 / NULLIF(sum(d.requests) FILTER (WHERE d.date_key > to_char((SELECT max(full_date) FROM mart.mv_daily_kpi) - 30, 'YYYYMMDD')::int), 0), 5), 0) AS "errorRate",
           COALESCE(sum(d.incidents), 0) AS incidents, COALESCE(sum(d.down_minutes), 0) AS "downMinutes"
    FROM dw.dim_server s JOIN dw.dim_geography g USING (geo_key) LEFT JOIN mart.mv_server_daily d USING (server_key)
    GROUP BY 1, 2, 3, 4, 5, 6, 7`,
  mapServerMonths: `
    SELECT d.server_id AS id, to_char(to_date(d.date_key::text, 'YYYYMMDD'), 'YYYY-MM') AS m,
           round(sum(d.errors_5xx)::numeric / NULLIF(sum(d.requests), 0), 5) AS "errorRate",
           sum(d.incidents) AS incidents, sum(d.down_minutes) AS "downMinutes"
    FROM mart.mv_server_daily d GROUP BY 1, 2`,
} as const;
