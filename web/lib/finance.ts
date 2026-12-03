import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { q } from "./db";

function marts() {
  cacheLife("hours");
  cacheTag("marts");
}

export type FinanceKpis = {
  asOf: string; mrr: number; mrrAgo: number; active: number; activeAgo: number;
  ttm: number; ttmPrev: number; success30: number; successPrev: number;
  failedUsd30: number; failedUsdPrev: number; invShare90: number; invSharePrev: number;
};

export async function getFinanceKpis(): Promise<FinanceKpis> {
  "use cache";
  marts();
  const [k] = await q<FinanceKpis>(SQL.kpis);
  return k;
}

export type PlanMonth = { m: string; MOBILE: number; BASIC: number; STANDARD: number; PREMIUM: number; subs: Record<string, number> };

/** MRR by plan at each month end: semi-additive, so take the last day, never sum the days. */
export async function getMrrByPlan(): Promise<PlanMonth[]> {
  "use cache";
  marts();
  const rows = await q<{ m: string; plan: string; mrr: number; subs: number }>(SQL.mrrByPlan);
  const by = new Map<string, PlanMonth>();
  for (const r of rows) {
    const e = by.get(r.m) ?? { m: r.m, MOBILE: 0, BASIC: 0, STANDARD: 0, PREMIUM: 0, subs: {} };
    e[r.plan as "MOBILE"] = r.mrr;
    e.subs[r.plan] = r.subs;
    by.set(r.m, e);
  }
  return [...by.values()];
}

export type FxMonth = { m: string; code: string; reported: number; constant: number; fx: number };
export type PricePoint = { code: string; plan: string; from: string; to: string; price: number; currency: string };
export type CountryInfo = { code: string; name: string; currency: string };

/** Constant-currency revenue: local revenue converted at January 2024 rates, next to the reported USD. */
export async function getFx(): Promise<{ months: FxMonth[]; prices: PricePoint[]; countries: CountryInfo[] }> {
  "use cache";
  marts();
  const months = await q<FxMonth>(SQL.fxMonths);
  const prices = await q<PricePoint>(SQL.priceBook);
  const countries = await q<CountryInfo>(SQL.countries);
  return { months, prices, countries };
}

export type PayMonth = { m: string; code: string; method: string; attempts: number; failed: number; rate: number; reason: string | null };
export type ReasonRow = { reason: string; method: string; failed: number; usd: number };

export async function getPayments(): Promise<{ months: PayMonth[]; reasons: ReasonRow[] }> {
  "use cache";
  marts();
  const months = await q<PayMonth>(SQL.paymentMonths);
  const reasons = await q<ReasonRow>(SQL.failureReasons);
  return { months, reasons };
}

/** Every query of this file, by name. Pages show them in the SQL popup of the card that uses them. */
export const SQL = {
  kpis: `
    WITH l AS (SELECT max(full_date) d FROM mart.mv_daily_kpi),
    k AS (SELECT m.*, (l.d - m.full_date) age FROM mart.mv_daily_kpi m, l),
    f AS (SELECT (l.d - d.full_date) age, sum(p.amount_usd) usd
          FROM dw.fact_payment p JOIN dw.dim_date d USING (date_key), l
          WHERE p.status = 'FAILED' AND d.full_date > l.d - 60 GROUP BY 1)
    SELECT (SELECT d::text FROM l) "asOf",
      (SELECT mrr_usd FROM k WHERE age = 0) mrr, (SELECT mrr_usd FROM k WHERE age = 365) "mrrAgo",
      (SELECT active_subscribers FROM k WHERE age = 0) active, (SELECT active_subscribers FROM k WHERE age = 365) "activeAgo",
      (SELECT sum(revenue_usd) FROM k WHERE age < 365) ttm, (SELECT sum(revenue_usd) FROM k WHERE age BETWEEN 365 AND 729) "ttmPrev",
      (SELECT 1 - sum(failed_payments)::numeric / sum(payment_attempts) FROM k WHERE age < 30) success30,
      (SELECT 1 - sum(failed_payments)::numeric / sum(payment_attempts) FROM k WHERE age BETWEEN 30 AND 59) "successPrev",
      (SELECT COALESCE(sum(usd), 0) FROM f WHERE age < 30) "failedUsd30", (SELECT COALESCE(sum(usd), 0) FROM f WHERE age BETWEEN 30 AND 59) "failedUsdPrev",
      (SELECT sum(churned_involuntary)::numeric / NULLIF(sum(churned_involuntary + churned_voluntary), 0) FROM k WHERE age < 90) "invShare90",
      (SELECT sum(churned_involuntary)::numeric / NULLIF(sum(churned_involuntary + churned_voluntary), 0) FROM k WHERE age BETWEEN 90 AND 179) "invSharePrev"`,
  mrrByPlan: `
    WITH last_day AS (SELECT d.year_month, max(f.date_key) date_key FROM dw.fact_subscription_daily f JOIN dw.dim_date d USING (date_key) GROUP BY 1)
    SELECT l.year_month m, p.plan_code plan, round(sum(f.mrr_usd)) mrr, sum(f.active_subscribers) subs
    FROM last_day l JOIN dw.fact_subscription_daily f USING (date_key) JOIN dw.dim_plan p USING (plan_key)
    WHERE l.year_month < (SELECT max(year_month) FROM last_day)
    GROUP BY 1, 2 ORDER BY 1`,
  fxMonths: `
    WITH base AS (SELECT currency, usd_to_local FROM etl.fx_rate WHERE month = DATE '2024-01-01')
    SELECT c.year_month m, c.country_code code, round(COALESCE(c.revenue_usd, 0)) reported,
           round(COALESCE(c.revenue_local, 0) / b.usd_to_local) constant, x.usd_to_local fx
    FROM mart.mv_country_month c
    JOIN base b ON b.currency = c.currency
    JOIN etl.fx_rate x ON x.currency = c.currency AND x.month = to_date(c.year_month || '-01', 'YYYY-MM-DD')
    WHERE c.year_month < (SELECT max(year_month) FROM mart.mv_country_month)
    ORDER BY 1, 2`,
  priceBook: `
    SELECT country_code code, plan_code plan, valid_from::text "from", valid_to::text "to", local_price price, currency
    FROM etl.price_book WHERE valid_from <= valid_to ORDER BY country_code, plan_code, valid_from`,
  countries: `
    SELECT DISTINCT country_code code, country_name name, currency FROM mart.mv_country_month ORDER BY 2`,
  paymentMonths: `
    SELECT year_month m, country_code code, method_code method, attempts, failed, failure_rate rate, top_failure_reason reason
    FROM mart.mv_payment_health WHERE year_month < (SELECT max(year_month) FROM mart.mv_payment_health) ORDER BY 1`,
  failureReasons: `
    SELECT p.failure_reason reason, pm.method_code method, count(*) failed, round(sum(p.amount_usd)) usd
    FROM dw.fact_payment p JOIN dw.dim_payment_method pm USING (payment_method_key) JOIN dw.dim_date d USING (date_key)
    WHERE p.status = 'FAILED' AND d.full_date > (SELECT max(full_date) FROM mart.mv_daily_kpi) - 365
    GROUP BY 1, 2 ORDER BY usd DESC`,
} as const;
