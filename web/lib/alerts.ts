import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { q } from "./db";

/**
 * Alert rules evaluated on the marts. Each rule compares a recent window with its own baseline, so an alert means
 * "unusual for us", not "above a fixed number". Ratios are always recomputed from their additive parts.
 */
export type Level = "critical" | "warning" | "info";
export type Alert = { id: string; level: Level; title: string; detail: string; href: string };

const SQL = {
  // last 7 days vs the 28 before (non-additive rates recomputed from sums)
  windows: `
    WITH l AS (SELECT max(full_date) d FROM mart.mv_daily_kpi),
    w AS (SELECT CASE WHEN k.full_date > l.d - 7 THEN 'cur' WHEN k.full_date > l.d - 35 THEN 'base' END win, k.*
          FROM mart.mv_daily_kpi k, l)
    SELECT win,
           sum(error_rate * sessions) / nullif(sum(sessions), 0)                          AS "errorRate",
           sum(failed_payments)::numeric / nullif(sum(payment_attempts), 0)               AS "payFail",
           avg(churned_voluntary + churned_involuntary) / nullif(avg(active_subscribers), 0) AS churn,
           sum(avg_startup_ms * sessions) / nullif(sum(sessions), 0)                      AS startup
    FROM w WHERE win IS NOT NULL GROUP BY win`,
  // last complete month vs the 6 months before, per country x payment method (a dice of the payment mart)
  payments: `
    WITH m AS (SELECT max(year_month) m FROM mart.mv_payment_health
               WHERE year_month < (SELECT max(year_month) FROM mart.mv_payment_health)),
    base AS (SELECT b.country_code, b.method_code, sum(b.failed)::numeric / nullif(sum(b.attempts), 0) rate
             FROM mart.mv_payment_health b, m
             WHERE b.year_month < m.m AND b.year_month >= to_char(to_date(m.m || '-01', 'YYYY-MM-DD') - interval '6 months', 'YYYY-MM')
             GROUP BY 1, 2)
    SELECT p.year_month AS month, p.country_code AS code, c.country_name AS country, p.method_code AS method,
           p.attempts, p.failure_rate AS rate, base.rate AS base
    FROM mart.mv_payment_health p JOIN m ON p.year_month = m.m
    JOIN base USING (country_code, method_code)
    JOIN (SELECT DISTINCT country_code, country_name FROM mart.mv_country_month) c USING (country_code)
    WHERE p.attempts >= 100 AND p.failure_rate >= 1.5 * base.rate
    ORDER BY p.failure_rate / base.rate DESC`,
  // incidents that started in the last 7 days (accumulating snapshot)
  incidents: `
    SELECT i.incident_id AS id, i.severity, s.server_id AS server, s.city_name AS city, i.category,
           to_char(i.started_at_utc, 'DD Mon HH24:MI') AS started, i.resolved_at_utc IS NULL AS open,
           COALESCE(i.customers_affected, 0) AS customers, i.mttr_minutes AS mttr
    FROM dw.fact_incident i JOIN dw.dim_server s USING (server_key)
    WHERE i.started_at_utc > (SELECT max(full_date) FROM mart.mv_daily_kpi) - 7
    ORDER BY i.started_at_utc DESC`,
  // CDN servers that were down on the last day
  servers: `
    SELECT server_id AS server, sum(down_minutes) AS down
    FROM mart.mv_server_daily
    WHERE date_key = (SELECT to_char(max(full_date), 'YYYYMMDD')::int FROM mart.mv_daily_kpi)
    GROUP BY 1 HAVING sum(down_minutes) > 0 ORDER BY 2 DESC`,
} as const;
export const ALERT_SQL = SQL;

type Win = { win: string; errorRate: number; payFail: number; churn: number; startup: number };

const pct = (x: number, d = 1) => `${(x * 100).toFixed(d)}%`;
const monthName = (ym: string) => new Date(ym + "-01T00:00:00Z").toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
const METHOD: Record<string, string> = { CARD: "Card", WALLET: "Mobile wallet", CARRIER: "Carrier billing", VOUCHER: "Voucher" };

/** Rising measure: warning from `warn`×, critical from `crit`× its baseline. */
function rise(id: string, title: string, cur: number, base: number, warn: number, crit: number, fmt: (x: number) => string, href: string): Alert | null {
  if (!base || !cur) return null;
  const r = cur / base;
  if (r < warn) return null;
  return {
    id, level: r >= crit ? "critical" : "warning", href,
    title: `${title} up ${Math.round((r - 1) * 100)}%`,
    detail: `${fmt(cur)} in the last 7 days, against ${fmt(base)} in the 28 days before.`,
  };
}

export async function getAlerts(): Promise<Alert[]> {
  "use cache";
  cacheLife("hours");
  cacheTag("marts");
  const [wins, pays, incs, down] = await Promise.all([
    q<Win>(SQL.windows),
    q<{ month: string; code: string; country: string; method: string; attempts: number; rate: number; base: number }>(SQL.payments),
    q<{ id: string; severity: string; server: string; city: string; category: string; started: string; open: boolean; customers: number; mttr: number | null }>(SQL.incidents),
    q<{ server: string; down: number }>(SQL.servers),
  ]);
  const cur = wins.find((w) => w.win === "cur");
  const base = wins.find((w) => w.win === "base");
  const out: (Alert | null)[] = [];

  for (const d of down) {
    out.push({ id: `down-${d.server}`, level: "critical", href: "/operations",
      title: `CDN server ${d.server} was down`, detail: `${d.down} minutes of downtime on the last day.` });
  }
  for (const i of incs) {
    out.push({
      id: `inc-${i.id}`, level: i.severity === "SEV1" ? "critical" : i.severity === "SEV2" ? "warning" : "info", href: "/operations",
      title: `${i.severity} incident on ${i.server} (${i.city})`,
      detail: `${i.category}, started ${i.started} UTC. ${i.open ? "Still open." : `Resolved${i.mttr != null ? ` in ${i.mttr} min` : ""}.`}${i.customers ? ` ${i.customers.toLocaleString("en-US")} customers affected.` : ""}`,
    });
  }
  if (cur && base) {
    out.push(rise("errors", "Playback error rate", cur.errorRate, base.errorRate, 1.2, 1.5, (x) => pct(x, 2), "/operations"));
    out.push(rise("payfail", "Payment failure rate", cur.payFail, base.payFail, 1.2, 1.5, (x) => pct(x), "/finance"));
    out.push(rise("churn", "Daily churn", cur.churn, base.churn, 1.3, 1.6, (x) => `${(x * 1000).toFixed(2)} per 1,000 subscribers a day`, "/audience"));
    out.push(rise("startup", "Startup time", cur.startup, base.startup, 1.2, 1.5, (x) => `${(x / 1000).toFixed(2)} s`, "/operations"));
  }
  for (const p of pays.slice(0, 4)) {
    out.push({
      id: `pay-${p.code}-${p.method}`, level: p.rate >= 2 * p.base ? "critical" : "warning", href: "/finance",
      title: `${METHOD[p.method] ?? p.method} payments failing in ${p.country}`,
      detail: `${pct(p.rate)} of ${p.attempts.toLocaleString("en-US")} attempts failed in ${monthName(p.month)}, against ${pct(p.base)} over the 6 months before.`,
    });
  }
  const order: Record<Level, number> = { critical: 0, warning: 1, info: 2 };
  return out.filter((a): a is Alert => a !== null).sort((a, b) => order[a.level] - order[b.level]);
}
