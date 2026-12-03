import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { q } from "./db";

/** The starting point of the What-If simulator, read from the marts. The simulation itself runs in the browser. */

export type WhatIfBase = {
  asOf: string;
  active: number; mrr: number;
  newPerMonth: number; volPerMonth: number; invPerMonth: number; avgActive: number;
  payFail: number;
  plans: { plan: string; subs: number; mrr: number }[];
};

export const WHATIF_SQL = {
  flows: `-- the last 90 days: stocks on the last day, flows per 30 days, churn against the average stock
WITH l AS (SELECT max(full_date) d FROM mart.mv_daily_kpi),
w AS (SELECT k.* FROM mart.mv_daily_kpi k, l WHERE k.full_date > l.d - 90)
SELECT (SELECT d::text FROM l)                                               AS "asOf",
       (SELECT active_subscribers FROM mart.mv_daily_kpi, l WHERE full_date = l.d) AS active,
       (SELECT mrr_usd FROM mart.mv_daily_kpi, l WHERE full_date = l.d)      AS mrr,
       sum(new_subscribers + reactivated) / 3.0                              AS "newPerMonth",
       sum(churned_voluntary) / 3.0                                          AS "volPerMonth",
       sum(churned_involuntary) / 3.0                                        AS "invPerMonth",
       avg(active_subscribers)                                               AS "avgActive",
       sum(failed_payments)::numeric / nullif(sum(payment_attempts), 0)      AS "payFail"
FROM w`,
  plans: `-- subscribers and MRR per plan on the last day (a stock: one day, summed across cities)
SELECT p.plan_code AS plan, sum(s.active_subscribers) AS subs, sum(s.mrr_usd) AS mrr
FROM dw.fact_subscription_daily s JOIN dw.dim_plan p USING (plan_key)
WHERE s.date_key = (SELECT max(date_key) FROM dw.fact_subscription_daily)
GROUP BY 1 ORDER BY 3 DESC`,
} as const;

export async function getWhatIfBase(): Promise<WhatIfBase> {
  "use cache";
  cacheLife("hours");
  cacheTag("marts");
  const [[f], plans] = await Promise.all([
    q<Omit<WhatIfBase, "plans">>(WHATIF_SQL.flows),
    q<{ plan: string; subs: number; mrr: number }>(WHATIF_SQL.plans),
  ]);
  return { ...f, plans };
}
