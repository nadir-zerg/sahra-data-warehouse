import type { DayRow } from "./queries";

export type Kpi = {
  id: string;
  label: string;
  value: string;
  delta: number | null;          // relative change vs the previous window
  deltaText: string;
  upIsGood: boolean;
  note: string;                  // how the number is aggregated (additivity matters)
  spark: number[];
};

const sum = (a: number[]) => a.reduce((s, x) => s + x, 0);
const money = (x: number) =>
  x >= 1e6 ? `$${(x / 1e6).toFixed(2)}M` : x >= 1e4 ? `$${(x / 1e3).toFixed(1)}k` : `$${Math.round(x).toLocaleString("en-US")}`;
const int = (x: number) => Math.round(x).toLocaleString("en-US");
const pct = (x: number, d = 1) => `${(x * 100).toFixed(d)}%`;

/** Weekly buckets (ending at the last day) for sparklines of flow measures. */
function weekly(rows: DayRow[], f: (r: DayRow[]) => number, weeks = 26) {
  const out: number[] = [];
  for (let w = weeks - 1; w >= 0; w--) {
    const end = rows.length - w * 7;
    out.push(f(rows.slice(Math.max(0, end - 7), end)));
  }
  return out;
}

export function computeKpis(rows: DayRow[]): Kpi[] {
  const n = rows.length;
  const cur = rows.slice(n - 30);
  const prev = rows.slice(n - 60, n - 30);
  const last = rows[n - 1];
  const ago = rows[n - 31];
  const rel = (a: number, b: number) => (b ? a / b - 1 : null);

  const churnRate = (w: DayRow[]) => sum(w.map((r) => r.churned)) / (sum(w.map((r) => r.active)) / w.length);
  const errRate = (w: DayRow[]) => sum(w.map((r) => r.errorRate * r.sessions)) / Math.max(1, sum(w.map((r) => r.sessions)));
  const failRate = (w: DayRow[]) => sum(w.map((r) => r.failed)) / Math.max(1, sum(w.map((r) => r.attempts)));

  const mk = (
    id: string, label: string, value: string, a: number, b: number, upIsGood: boolean, note: string, spark: number[], points = false,
  ): Kpi => {
    const delta = points ? a - b : rel(a, b);
    const deltaText =
      delta === null ? "–" : points ? `${delta >= 0 ? "+" : "−"}${Math.abs(delta * 100).toFixed(2)} pts` : `${delta >= 0 ? "+" : "−"}${Math.abs(delta * 100).toFixed(1)}%`;
    return { id, label, value, delta, deltaText, upIsGood, note, spark };
  };

  const stockSpark = (f: (r: DayRow) => number) => rows.slice(n - 182).filter((_, i) => i % 7 === 6).map(f);

  return [
    mk("active", "Active subscribers", int(last.active), last.active, ago.active, true,
      "Stock on the last day · semi-additive: never summed over time", stockSpark((r) => r.active)),
    mk("mrr", "Monthly recurring revenue", money(last.mrr), last.mrr, ago.mrr, true,
      "Stock on the last day, in USD at that month's FX rate", stockSpark((r) => r.mrr)),
    mk("revenue", "Revenue collected · 30 days", money(sum(cur.map((r) => r.revenue))),
      sum(cur.map((r) => r.revenue)), sum(prev.map((r) => r.revenue)), true,
      "Successful payments · additive", weekly(rows, (w) => sum(w.map((r) => r.revenue)))),
    mk("watch", "Hours watched · 30 days", int(sum(cur.map((r) => r.watchHours))),
      sum(cur.map((r) => r.watchHours)), sum(prev.map((r) => r.watchHours)), true,
      "Sum of session minutes ÷ 60 · additive", weekly(rows, (w) => sum(w.map((r) => r.watchHours)))),
    mk("churn", "Churn rate · 30 days", pct(churnRate(cur)), churnRate(cur), churnRate(prev), false,
      "Cancellations ÷ average active subscribers · non-additive", weekly(rows, churnRate), true),
    mk("errors", "Playback error rate", pct(errRate(cur), 2), errRate(cur), errRate(prev), false,
      "Failed sessions ÷ sessions · non-additive, recomputed", weekly(rows, errRate), true),
    mk("payfail", "Payment failure rate", pct(failRate(cur)), failRate(cur), failRate(prev), false,
      "Failed ÷ attempted payments · non-additive", weekly(rows, failRate), true),
    mk("arpu", "Revenue per subscriber", `$${(last.mrr / last.active).toFixed(2)}`, last.mrr / last.active, ago.mrr / ago.active, true,
      "MRR ÷ active subscribers, per month", stockSpark((r) => r.mrr / r.active)),
  ];
}

export type TrendPoint = { d: string; active: number; mrr: number; watch: number; revenue: number };

/** Server-side shaping for the trend chart: stocks daily, flows smoothed. */
export function trendSeries(rows: DayRow[]): { points: TrendPoint[]; ramadan: { from: string; to: string; label: string }[] } {
  const points = rows.map((r, i) => {
    const w7 = rows.slice(Math.max(0, i - 6), i + 1);
    const w30 = rows.slice(Math.max(0, i - 29), i + 1);
    return {
      d: r.date,
      active: r.active,
      mrr: Math.round(r.mrr),
      watch: Math.round(sum(w7.map((x) => x.watchHours)) / w7.length),
      revenue: Math.round(sum(w30.map((x) => x.revenue))),
    };
  });
  const ramadan: { from: string; to: string; label: string }[] = [];
  let start: string | null = null;
  rows.forEach((r, i) => {
    if (r.isRamadan && !start) start = r.date;
    if (start && (!r.isRamadan || i === rows.length - 1)) {
      const end = r.isRamadan ? r.date : rows[i - 1].date;
      ramadan.push({ from: start, to: end, label: `Ramadan ${start.slice(0, 4)}` });
      start = null;
    }
  });
  return { points, ramadan };
}

/** The same KPI written as one SQL statement on the daily mart (what the page computes from getDaily()). */
const LAST_30 = `full_date > (SELECT max(full_date) FROM mart.mv_daily_kpi) - 30`;
export const KPI_SQL: Record<string, string> = {
  active: `-- a stock (semi-additive): read the last day, never add days together
SELECT full_date, active_subscribers
FROM mart.mv_daily_kpi
ORDER BY date_key DESC
LIMIT 1`,
  mrr: `-- a stock (semi-additive): read the last day
SELECT full_date, mrr_usd
FROM mart.mv_daily_kpi
ORDER BY date_key DESC
LIMIT 1`,
  revenue: `-- a flow (additive): summing the days is correct
SELECT sum(revenue_usd) AS revenue_30_days
FROM mart.mv_daily_kpi
WHERE ${LAST_30}`,
  watch: `-- a flow (additive)
SELECT sum(watch_hours) AS hours_30_days
FROM mart.mv_daily_kpi
WHERE ${LAST_30}`,
  churn: `-- a ratio (non-additive): recomputed from its additive parts
SELECT sum(churned_voluntary + churned_involuntary)
       / avg(active_subscribers) AS churn_rate_30_days
FROM mart.mv_daily_kpi
WHERE ${LAST_30}`,
  errors: `-- a ratio (non-additive): weight each day's rate by its sessions
SELECT sum(error_rate * sessions) / sum(sessions) AS error_rate_30_days
FROM mart.mv_daily_kpi
WHERE ${LAST_30}`,
  payfail: `-- a ratio (non-additive): failed over attempted, never an average of rates
SELECT sum(failed_payments)::numeric / sum(payment_attempts) AS failure_rate_30_days
FROM mart.mv_daily_kpi
WHERE ${LAST_30}`,
  arpu: `-- ratio of two stocks on the same (last) day
SELECT mrr_usd / active_subscribers AS revenue_per_subscriber
FROM mart.mv_daily_kpi
ORDER BY date_key DESC
LIMIT 1`,
};

export const KPI_CONCEPTS: Record<string, ("semiAdditive" | "additive" | "nonAdditive")> = {
  active: "semiAdditive", mrr: "semiAdditive", revenue: "additive", watch: "additive",
  churn: "nonAdditive", errors: "nonAdditive", payfail: "nonAdditive", arpu: "nonAdditive",
};

/** The trend chart's smoothing, written with analytic (window) functions instead of TypeScript. */
export const TREND_WINDOW_SQL = `SELECT full_date,
       active_subscribers,                                   -- stock: daily value
       mrr_usd,
       avg(watch_hours) OVER (ORDER BY full_date ROWS 6 PRECEDING)  AS watch_hours_7d_avg,
       sum(revenue_usd) OVER (ORDER BY full_date ROWS 29 PRECEDING) AS revenue_rolling_30d
FROM mart.mv_daily_kpi
ORDER BY full_date`;
