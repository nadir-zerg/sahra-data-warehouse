import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { getAlerts } from "./alerts";
import { q } from "./db";
import { esc } from "./telegram";

/**
 * The three Telegram reports, written for Sahra's owner:
 *   daily   – how yesterday went and whether anything deserves attention (sent every morning),
 *   weekly  – the last 7 days against the 7 before (/weekly),
 *   monthly – the last complete month against the one before (/monthly).
 * Every number comes from the marts (or a narrow, partition-pruned read of a fact for top lists).
 * A day is judged against the same weekday of the 4 weeks before (median), so a quiet Sunday is not "a drop".
 */

function marts() {
  cacheLife("hours");
  cacheTag("marts");
}

export const REPORT_SQL = {
  // yesterday and the same weekday of the four weeks before, plus the day before (for the net change)
  days: `
    WITH l AS (SELECT max(full_date) d FROM mart.mv_daily_kpi)
    SELECT (l.d - k.full_date) AS ago, k.full_date::text AS date, trim(k.day_name) AS "dayName", k.hijri_label AS hijri,
           k.active_subscribers::int AS active, k.mrr_usd::float AS mrr,
           (k.new_subscribers + k.reactivated)::int AS gained, (k.churned_voluntary + k.churned_involuntary)::int AS lost,
           k.churned_involuntary::int AS "lostInvol",
           k.sessions::int AS sessions, k.watch_hours::float AS hours, COALESCE(k.revenue_usd, 0)::float AS revenue,
           COALESCE(k.payment_attempts, 0)::int AS attempts, COALESCE(k.failed_payments, 0)::int AS failed,
           k.error_rate::float AS "errorRate", k.avg_startup_ms::float AS startup, k.completion_rate::float AS completion
    FROM mart.mv_daily_kpi k, l
    WHERE (l.d - k.full_date) IN (0, 1, 7, 14, 21, 28)`,
  // incidents that started yesterday, and servers that were down yesterday
  dayIncidents: `
    SELECT i.severity, s.server_id AS server, s.city_name AS city, i.category, i.root_cause AS cause,
           to_char(i.started_at_utc, 'HH24:MI') AS started, i.mttr_minutes AS mttr, i.resolved_at_utc IS NULL AS open,
           COALESCE(i.customers_affected, 0) AS customers, COALESCE(i.est_revenue_at_risk_usd, 0)::float AS risk
    FROM dw.fact_incident i JOIN dw.dim_server s USING (server_key)
    WHERE i.started_date_key = (SELECT max(date_key) FROM mart.mv_daily_kpi)
    ORDER BY i.severity, i.started_at_utc`,
  dayDown: `
    SELECT server_id AS server, sum(down_minutes)::int AS down FROM mart.mv_server_daily
    WHERE date_key = (SELECT max(date_key) FROM mart.mv_daily_kpi)
    GROUP BY 1 HAVING sum(down_minutes) > 0 ORDER BY 2 DESC`,
  // two windows of 7 days: cur = the last 7, prev = the 7 before (stocks taken on each window's last day)
  week: `
    WITH l AS (SELECT max(full_date) d FROM mart.mv_daily_kpi),
    w AS (SELECT CASE WHEN k.full_date > l.d - 7 THEN 'cur' ELSE 'prev' END AS win, k.*
          FROM mart.mv_daily_kpi k, l WHERE k.full_date > l.d - 14)
    SELECT win, min(full_date)::text AS "from", max(full_date)::text AS "to",
           (array_agg(active_subscribers ORDER BY full_date DESC))[1]::int AS active,
           (array_agg(mrr_usd ORDER BY full_date DESC))[1]::float AS mrr,
           sum(new_subscribers + reactivated)::int AS gained, sum(churned_voluntary + churned_involuntary)::int AS lost,
           sum(sessions)::int AS sessions, sum(watch_hours)::float AS hours,
           (sum(completion_rate * sessions) / nullif(sum(sessions), 0))::float AS completion,
           sum(revenue_usd)::float AS revenue, sum(payment_attempts)::int AS attempts, sum(failed_payments)::int AS failed,
           (sum(error_rate * sessions) / nullif(sum(sessions), 0))::float AS "errorRate",
           max(payment_attempts)::int AS "maxAttempts", (percentile_cont(0.5) WITHIN GROUP (ORDER BY payment_attempts))::float AS "medAttempts"
    FROM w GROUP BY win`,
  weekTitles: `
    SELECT c.title, round(sum(f.watch_minutes) / 60)::int AS hours
    FROM dw.fact_viewing f JOIN dw.dim_content c USING (content_key)
    WHERE f.date_key BETWEEN (SELECT to_char(max(full_date) - 6, 'YYYYMMDD')::int FROM mart.mv_daily_kpi)
                         AND (SELECT max(date_key) FROM mart.mv_daily_kpi)
    GROUP BY 1 ORDER BY 2 DESC LIMIT 3`,
  weekCountries: `
    SELECT g.country_name AS country, round(sum(f.amount_usd))::int AS revenue
    FROM dw.fact_payment f JOIN dw.dim_geography g USING (geo_key)
    WHERE f.status = 'SUCCESS'
      AND f.date_key BETWEEN (SELECT to_char(max(full_date) - 6, 'YYYYMMDD')::int FROM mart.mv_daily_kpi)
                         AND (SELECT max(date_key) FROM mart.mv_daily_kpi)
    GROUP BY 1 ORDER BY 2 DESC LIMIT 3`,
  weekIncidents: `
    SELECT i.severity, s.server_id AS server, s.city_name AS city, i.category, to_char(i.started_at_utc, 'DD Mon') AS day,
           i.mttr_minutes AS mttr, COALESCE(i.customers_affected, 0) AS customers
    FROM dw.fact_incident i JOIN dw.dim_server s USING (server_key)
    WHERE i.started_at_utc > (SELECT max(full_date) FROM mart.mv_daily_kpi) - 6
    ORDER BY i.started_at_utc`,
  // the last complete month and the one before, summed over countries (month-end stocks are semi-additive)
  month: `
    WITH m AS (SELECT max(year_month) m FROM mart.mv_country_month
               WHERE year_month < (SELECT max(year_month) FROM mart.mv_country_month))
    SELECT c.year_month AS month, sum(active_end)::int AS active, sum(mrr_end)::float AS mrr,
           sum(new_subscribers + reactivated)::int AS gained, sum(churned_voluntary + churned_involuntary)::int AS lost,
           sum(churned_involuntary)::int AS "lostInvol",
           sum(sessions)::int AS sessions, sum(watch_hours)::float AS hours,
           (sum(completion_rate * sessions) / nullif(sum(sessions), 0))::float AS completion,
           sum(revenue_usd)::float AS revenue, sum(payment_attempts)::int AS attempts, sum(failed_payments)::int AS failed,
           (sum(error_rate * sessions) / nullif(sum(sessions), 0))::float AS "errorRate"
    FROM mart.mv_country_month c, m
    WHERE c.year_month IN (m.m, to_char(to_date(m.m || '-01', 'YYYY-MM-DD') - interval '1 month', 'YYYY-MM'))
    GROUP BY 1 ORDER BY 1 DESC`,
  monthCountries: `
    WITH m AS (SELECT max(year_month) m FROM mart.mv_country_month
               WHERE year_month < (SELECT max(year_month) FROM mart.mv_country_month))
    SELECT c.country_name AS country, c.revenue_usd::float AS revenue, p.revenue_usd::float AS prev
    FROM mart.mv_country_month c JOIN m ON c.year_month = m.m
    LEFT JOIN mart.mv_country_month p ON p.country_code = c.country_code
         AND p.year_month = to_char(to_date(m.m || '-01', 'YYYY-MM-DD') - interval '1 month', 'YYYY-MM')
    ORDER BY c.revenue_usd DESC NULLS LAST LIMIT 5`,
  monthTitles: `
    WITH m AS (SELECT to_date(max(year_month) || '-01', 'YYYY-MM-DD') m FROM mart.mv_country_month
               WHERE year_month < (SELECT max(year_month) FROM mart.mv_country_month))
    SELECT c.title, round(sum(f.watch_minutes) / 60)::int AS hours
    FROM dw.fact_viewing f JOIN dw.dim_content c USING (content_key), m
    WHERE f.date_key BETWEEN to_char(m.m, 'YYYYMMDD')::int AND to_char(m.m + interval '1 month' - interval '1 day', 'YYYYMMDD')::int
    GROUP BY 1 ORDER BY 2 DESC LIMIT 3`,
  monthIncidents: `
    WITH m AS (SELECT to_date(max(year_month) || '-01', 'YYYY-MM-DD') m FROM mart.mv_country_month
               WHERE year_month < (SELECT max(year_month) FROM mart.mv_country_month))
    SELECT count(*)::int AS n, count(*) FILTER (WHERE severity = 'SEV1')::int AS sev1,
           count(*) FILTER (WHERE severity = 'SEV2')::int AS sev2, COALESCE(sum(customers_affected), 0)::int AS customers,
           COALESCE(sum(est_revenue_at_risk_usd), 0)::float AS risk
    FROM dw.fact_incident i, m
    WHERE i.started_at_utc >= m.m AND i.started_at_utc < m.m + interval '1 month'`,
  zombies: `
    SELECT count(*)::int AS n, COALESCE(sum(license_cost_usd), 0)::float AS cost
    FROM mart.mv_content_performance WHERE is_zombie`,
};

// ------------------------------------------------------------------------------------------- formatting
const int = (v: number) => Math.round(v).toLocaleString("en-US");
const usd = (v: number) => (Math.abs(v) >= 1e6 ? `$${(v / 1e6).toFixed(1)}M` : Math.abs(v) >= 10_000 ? `$${(v / 1000).toFixed(1)}k` : `$${int(v)}`);
const customers = (n: number) => `${int(n)} customer${n === 1 ? "" : "s"}`;
const pct = (v: number, d = 1) => `${(v * 100).toFixed(d)}%`;
const signed = (v: number) => `${v > 0 ? "+" : v < 0 ? "−" : "±"}${int(Math.abs(v))}`;
/** relative change, written for a person: "+4%", "−12%", "about the same" */
function change(cur: number, prev: number, unit = "") {
  if (!prev) return "";
  const r = cur / prev - 1;
  if (Math.abs(r) < 0.01) return "about the same" + unit;
  return `${r > 0 ? "+" : "−"}${Math.abs(r * 100).toFixed(Math.abs(r) < 0.1 ? 1 : 0)}%${unit}`;
}
function ptsChange(cur: number, prev: number) {
  const d = (cur - prev) * 100;
  if (Math.abs(d) < 0.05) return "about the same";
  return `${d > 0 ? "+" : "−"}${Math.abs(d).toFixed(1)} pts`;
}
const median = (xs: number[]) => {
  const s = xs.filter((x) => Number.isFinite(x)).sort((a, b) => a - b);
  if (!s.length) return NaN;
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const longDate = (iso: string) => new Date(iso + "T00:00:00Z").toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const shortDate = (iso: string) => new Date(iso + "T00:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
const monthName = (ym: string) => new Date(ym + "-01T00:00:00Z").toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
const FOOTER = "<i>/weekly · /monthly · /alerts · or just ask a question</i>";

// ------------------------------------------------------------------------------------------- daily
type DayRow = {
  ago: number; date: string; dayName: string; hijri: string; active: number; mrr: number; gained: number; lost: number; lostInvol: number;
  sessions: number; hours: number; revenue: number; attempts: number; failed: number; errorRate: number; startup: number; completion: number;
};
type Note = { level: "critical" | "warning" | "info"; text: string };
const ICON = { critical: "🔴", warning: "🟠", info: "🔵" } as const;

async function dailyData() {
  "use cache";
  marts();
  const [days, incidents, down] = await Promise.all([
    q<DayRow>(REPORT_SQL.days),
    q<{ severity: string; server: string; city: string; category: string; cause: string | null; started: string; mttr: number | null; open: boolean; customers: number; risk: number }>(REPORT_SQL.dayIncidents),
    q<{ server: string; down: number }>(REPORT_SQL.dayDown),
  ]);
  return { days, incidents, down };
}

/** The morning message: yesterday in five lines, then only what deserves attention. */
export async function dailyReport(): Promise<string> {
  const { days, incidents, down } = await dailyData();
  const y = days.find((d) => d.ago === 0);
  if (!y) return "⚠️ The warehouse has no day to report yet.";
  const before = days.find((d) => d.ago === 1);
  const lastWeek = days.find((d) => d.ago === 7);
  const usual = days.filter((d) => d.ago >= 7);              // same weekday, 1 to 4 weeks earlier
  const med = (f: (d: DayRow) => number) => median(usual.map(f));
  const failRate = (d: DayRow) => (d.attempts ? d.failed / d.attempts : NaN);

  // the month-end billing run: far more payment attempts than a usual day
  const billingRun = y.attempts > 2 * med((d) => d.attempts);
  const billingPause = y.attempts > 0 && y.attempts < 0.3 * med((d) => d.attempts);

  const notes: Note[] = [];
  for (const i of incidents) {
    notes.push({
      level: i.severity === "SEV1" ? "critical" : i.severity === "SEV2" ? "warning" : "info",
      text: `<b>${esc(i.severity)} incident on ${esc(i.server)} (${esc(i.city)})</b> at ${esc(i.started)} UTC: ${esc(i.category)}${i.cause ? `, ${esc(i.cause.toLowerCase())}` : ""}. `
        + (i.open ? "Still open." : `Resolved in ${i.mttr} min.`)
        + (i.customers ? ` ${customers(i.customers)} hit, about ${usd(i.risk)} of monthly revenue at risk.` : ""),
    });
  }
  for (const d of down) notes.push({ level: "critical", text: `<b>CDN server ${esc(d.server)} was down ${d.down} min.</b>` });

  const sessionsUsual = med((d) => d.sessions);
  if (sessionsUsual && y.sessions < 0.88 * sessionsUsual) {
    notes.push({ level: "warning", text: `<b>Viewing was low:</b> ${int(y.sessions)} sessions against about ${int(sessionsUsual)} on a usual ${esc(y.dayName)} (${change(y.sessions, sessionsUsual)}).` });
  }
  const failUsual = med(failRate);
  if (!billingPause && y.attempts >= 300 && y.failed >= 30 && failRate(y) >= 1.4 * failUsual) {
    notes.push({ level: failRate(y) >= 2 * failUsual ? "critical" : "warning", text: `<b>Payments failed more than usual:</b> ${pct(failRate(y))} of ${int(y.attempts)} attempts, against about ${pct(failUsual)} on a usual ${esc(y.dayName)}.` });
  }
  const errUsual = med((d) => d.errorRate);
  if (errUsual && y.errorRate >= 1.8 * errUsual && y.errorRate * y.sessions >= 25) {
    notes.push({ level: "warning", text: `<b>Playback errors were high:</b> ${pct(y.errorRate, 2)} of sessions failed, against about ${pct(errUsual, 2)} usually.` });
  }
  const startUsual = med((d) => d.startup);
  if (startUsual && y.startup >= 1.15 * startUsual) {
    notes.push({ level: "warning", text: `<b>Videos were slow to start:</b> ${(y.startup / 1000).toFixed(2)} s on average, against ${(startUsual / 1000).toFixed(2)} s usually.` });
  }
  const lostUsual = med((d) => d.lost);
  if (!billingRun && y.lost >= 40 && y.lost >= 1.6 * lostUsual) {
    notes.push({ level: "warning", text: `<b>More cancellations than usual:</b> ${int(y.lost)} subscribers left, against about ${int(lostUsual)} on a usual ${esc(y.dayName)}.` });
  }
  if (billingRun) {
    notes.push({ level: "info", text: `<b>Monthly billing run:</b> ${int(y.attempts)} renewals charged, ${usd(y.revenue)} collected, ${pct(failRate(y))} failed. ${int(y.lostInvol)} subscriptions ended because their renewal could not be charged.` });
  }

  const net = before ? y.active - before.active : y.gained - y.lost;
  const vs = (cur: number, prev?: number) => (prev ? ` (${change(cur, prev)})` : "");
  const order = { critical: 0, warning: 1, info: 2 };
  const serious = notes.filter((n) => n.level !== "info").length;
  const headline = serious === 0
    ? `A normal ${esc(y.dayName)}${notes.length ? ", with one thing to know" : ""}.`
    : serious === 1 ? "One thing needs your attention." : `${serious} things need your attention.`;

  return [
    `🌙 <b>Sahra · yesterday</b>`,
    `${esc(longDate(y.date))} · ${esc(y.hijri)}`,
    "",
    `<b>${headline}</b>`,
    "",
    `👥 <b>${int(y.active)}</b> subscribers · ${signed(net)} (${int(y.gained)} joined, ${int(y.lost)} left)`,
    `▶️ <b>${int(y.sessions)}</b> sessions · ${int(y.hours)} h watched${vs(y.hours, lastWeek?.hours)}`,
    billingPause
      ? `💰 <b>${usd(y.revenue)}</b> collected · a quiet billing day before the month-end run`
      : `💰 <b>${usd(y.revenue)}</b> collected${vs(y.revenue, lastWeek?.revenue)} · ${pct(failRate(y))} of payments failed`,
    `⚙️ ${pct(y.errorRate, 2)} playback errors · ${(y.startup / 1000).toFixed(2)} s to start a video`,
    lastWeek ? `<i>Changes are against last ${esc(y.dayName)}.</i>` : "",
    "",
    `<b>Worth your attention</b>`,
    ...(notes.length
      ? notes.sort((a, b) => order[a.level] - order[b.level]).map((n) => `${ICON[n.level]} ${n.text}`)
      : [`✅ Nothing unusual. Every number is within its usual range for a ${esc(y.dayName)}.`]),
    "",
    FOOTER,
  ].filter((l, i, a) => !(l === "" && a[i - 1] === "")).join("\n");
}

// ------------------------------------------------------------------------------------------- weekly
type Win = { win: string; from: string; to: string; active: number; mrr: number; gained: number; lost: number; sessions: number; hours: number;
  completion: number; revenue: number; attempts: number; failed: number; errorRate: number; maxAttempts: number; medAttempts: number };

async function weeklyData() {
  "use cache";
  marts();
  const [wins, titles, countries, incidents, alerts] = await Promise.all([
    q<Win>(REPORT_SQL.week),
    q<{ title: string; hours: number }>(REPORT_SQL.weekTitles),
    q<{ country: string; revenue: number }>(REPORT_SQL.weekCountries),
    q<{ severity: string; server: string; city: string; category: string; day: string; mttr: number | null; customers: number }>(REPORT_SQL.weekIncidents),
    getAlerts(),
  ]);
  return { wins, titles, countries, incidents, alerts };
}

/** /weekly: the last 7 days against the 7 before. */
export async function weeklyReport(): Promise<string> {
  const { wins, titles, countries, incidents, alerts } = await weeklyData();
  const c = wins.find((w) => w.win === "cur");
  const p = wins.find((w) => w.win === "prev");
  if (!c || !p) return "⚠️ Not enough days in the warehouse for a weekly report yet.";
  const fr = (w: Win) => (w.attempts ? w.failed / w.attempts : 0);
  const billing = (w: Win) => w.maxAttempts > 2 * w.medAttempts;
  const billingNote = billing(c) !== billing(p)
    ? `<i>${billing(c) ? "This" : "The previous"} week includes the month-end billing run, so revenue swings.</i>`
    : "";
  const notes = alerts.filter((a) => !a.id.startsWith("pay-") && !a.id.startsWith("inc-") && !a.id.startsWith("down-"));

  return [
    `📅 <b>Sahra · weekly report</b>`,
    `${esc(shortDate(c.from))} – ${esc(shortDate(c.to))} ${c.to.slice(0, 4)}`,
    `<i>Against the 7 days before (${esc(shortDate(p.from))} – ${esc(shortDate(p.to))}).</i>`,
    "",
    `👥 <b>${int(c.active)}</b> subscribers · ${signed(c.active - p.active)} this week (${int(c.gained)} joined, ${int(c.lost)} left)`,
    `💳 <b>${usd(c.mrr)}</b> monthly recurring revenue (${change(c.mrr, p.mrr)})`,
    `💰 <b>${usd(c.revenue)}</b> collected (${change(c.revenue, p.revenue)}) · ${pct(fr(c))} of payments failed (${ptsChange(fr(c), fr(p))})`,
    billingNote,
    `▶️ <b>${int(c.sessions)}</b> sessions · ${int(c.hours)} h watched (${change(c.hours, p.hours)}) · ${pct(c.completion, 0)} watched to the end`,
    `⚙️ ${pct(c.errorRate, 2)} playback errors (${ptsChange(c.errorRate, p.errorRate)}) · ${incidents.length ? `${incidents.length} incident${incidents.length > 1 ? "s" : ""}` : "no incident"}`,
    "",
    titles.length ? `🏆 <b>Most watched</b>\n${titles.map((t, i) => `${i + 1}. ${esc(t.title)} · ${int(t.hours)} h`).join("\n")}` : "",
    countries.length ? `\n🌍 <b>Where the money came from</b>\n${countries.map((t) => `${esc(t.country)} · ${usd(t.revenue)}`).join("\n")}` : "",
    "",
    `<b>Worth your attention</b>`,
    ...incidents.map((i) => `${i.severity === "SEV1" ? "🔴" : i.severity === "SEV2" ? "🟠" : "🔵"} ${esc(i.severity)} on ${esc(i.server)} (${esc(i.city)}), ${esc(i.day)}: ${esc(i.category)}${i.mttr != null ? `, fixed in ${i.mttr} min` : ""}${i.customers ? `, ${customers(i.customers)} hit` : ""}.`),
    ...notes.map((a) => `${a.level === "critical" ? "🔴" : "🟠"} <b>${esc(a.title)}</b>: ${esc(a.detail)}`),
    ...(incidents.length || notes.length ? [] : ["✅ Nothing unusual this week."]),
    "",
    FOOTER,
  ].filter((l, i, a) => l !== "" || a[i - 1] !== "").join("\n").replace(/\n{3,}/g, "\n\n");
}

// ------------------------------------------------------------------------------------------- monthly
type Month = { month: string; active: number; mrr: number; gained: number; lost: number; lostInvol: number; sessions: number; hours: number;
  completion: number; revenue: number; attempts: number; failed: number; errorRate: number };

async function monthlyData() {
  "use cache";
  marts();
  const [months, countries, titles, [inc], [zombie], alerts] = await Promise.all([
    q<Month>(REPORT_SQL.month),
    q<{ country: string; revenue: number; prev: number | null }>(REPORT_SQL.monthCountries),
    q<{ title: string; hours: number }>(REPORT_SQL.monthTitles),
    q<{ n: number; sev1: number; sev2: number; customers: number; risk: number }>(REPORT_SQL.monthIncidents),
    q<{ n: number; cost: number }>(REPORT_SQL.zombies),
    getAlerts(),
  ]);
  return { months, countries, titles, inc, zombie, alerts };
}

/** /monthly: the last complete month against the one before. */
export async function monthlyReport(): Promise<string> {
  const { months, countries, titles, inc, zombie, alerts } = await monthlyData();
  const [m, p] = months;
  if (!m || !p) return "⚠️ Not enough months in the warehouse for a monthly report yet.";
  const fr = (x: Month) => (x.attempts ? x.failed / x.attempts : 0);
  const churn = (x: Month, start: number) => (start ? x.lost / start : 0);
  const total = countries.reduce((s, c) => s + c.revenue, 0);
  const pay = alerts.filter((a) => a.id.startsWith("pay-"));

  return [
    `🗓️ <b>Sahra · ${esc(monthName(m.month))}</b>`,
    `<i>Against ${esc(monthName(p.month))}.</i>`,
    "",
    `👥 <b>${int(m.active)}</b> subscribers at month end · ${signed(m.active - p.active)} (${int(m.gained)} joined, ${int(m.lost)} left)`,
    `📉 Churn ${pct(churn(m, p.active))} of subscribers (${ptsChange(churn(m, p.active), churn(p, p.active - (p.gained - p.lost)))}) · ${int(m.lostInvol)} of them because a payment failed`,
    `💳 <b>${usd(m.mrr)}</b> monthly recurring revenue (${change(m.mrr, p.mrr)})`,
    `💰 <b>${usd(m.revenue)}</b> collected (${change(m.revenue, p.revenue)}) · ${pct(fr(m))} of payments failed (${ptsChange(fr(m), fr(p))})`,
    `▶️ <b>${int(m.sessions)}</b> sessions · ${int(m.hours)} h watched (${change(m.hours, p.hours)}) · ${pct(m.completion, 0)} watched to the end`,
    `⚙️ ${pct(m.errorRate, 2)} playback errors · ${inc?.n ? `${inc.n} incident${inc.n > 1 ? "s" : ""}${inc.sev1 ? `, ${inc.sev1} SEV1` : ""}${inc.customers ? `, ${customers(inc.customers)} hit` : ""}` : "no incident"}`,
    "",
    countries.length ? `🌍 <b>Top countries by revenue</b>\n${countries.map((c) => `${esc(c.country)} · ${usd(c.revenue)}${total ? ` · ${pct(c.revenue / (m.revenue || total), 0)}` : ""}${c.prev ? ` (${change(c.revenue, c.prev)})` : ""}`).join("\n")}` : "",
    titles.length ? `\n🏆 <b>Most watched</b>\n${titles.map((t, i) => `${i + 1}. ${esc(t.title)} · ${int(t.hours)} h`).join("\n")}` : "",
    "",
    `<b>Worth your attention</b>`,
    ...pay.map((a) => `${a.level === "critical" ? "🔴" : "🟠"} <b>${esc(a.title)}</b>: ${esc(a.detail)}`),
    ...(zombie?.n ? [`🧟 <b>${zombie.n} titles cost ${usd(zombie.cost)} in licences</b> and almost nobody watches them. Worth a look before renewal.`] : []),
    ...(pay.length || zombie?.n ? [] : ["✅ Nothing unusual this month."]),
    "",
    FOOTER,
  ].filter((l, i, a) => l !== "" || a[i - 1] !== "").join("\n").replace(/\n{3,}/g, "\n\n");
}
