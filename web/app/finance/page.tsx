import { withWarehouse } from "@/components/NotConnected";
import { Globe2, Sparkles, Wallet } from "lucide-react";
import { T } from "@/components/i18n/Lang";
import { getDaily } from "@/lib/queries";
import { delta, Hi, PageHeader, StatPill, StatTile } from "@/components/layout/Page";
import { getFinanceKpis, getFx, getMrrByPlan, getPayments, SQL } from "@/lib/finance";
import { SqlButton } from "@/components/SqlButton";
import type { ConceptKey } from "@/components/concepts";
import { MrrByPlan } from "@/components/finance/MrrByPlan";
import { FxExplorer } from "@/components/finance/FxExplorer";
import { PaymentExplorer } from "@/components/finance/PaymentExplorer";
import { usd } from "@/components/finance/fmt";

export const metadata = { title: "Finance" };

async function FinancePage() {
  const [k, plans, fx, pay, daily] = await Promise.all([getFinanceKpis(), getMrrByPlan(), getFx(), getPayments(), getDaily()]);
  const arpu = k.mrr / k.active;
  const arpuAgo = k.mrrAgo / k.activeAgo;
  const asOf = new Date(k.asOf + "T00:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  const kd = (label: string, c: ConceptKey[]) => ({ title: label, concepts: c, queries: [{ label: "All the finance numbers come from this one query", sql: SQL.kpis }] });
  // month-end MRR, last 8 months: summed across plans for one month (allowed), never across months
  const mrrMonths = plans.slice(-8).map((p) => p.MOBILE + p.BASIC + p.STANDARD + p.PREMIUM);
  // revenue collected per week, last 8 weeks (additive)
  const revWeeks = Array.from({ length: 8 }, (_, w) => daily.slice(daily.length - (8 - w) * 7, daily.length - (7 - w) * 7).reduce((a, r) => a + r.revenue, 0));

  return (
    <div className="space-y-6">
      <PageHeader eyebrow={<T v={{ d: asOf }}>{"Finance · data to {d}"}</T>} icon={Wallet} title="Finance"
        lead={<T v={{ r: <Hi>{usd(k.mrr * 12)}</Hi> }}>{"{r} a year in run-rate, collected in 22 currencies. Where the revenue comes from, what the exchange rates take away, and the money lost when a payment fails."}</T>}
        actions={[{ href: "/map", label: "Revenue on the map", icon: Globe2 }, { href: "/ask", label: "Ask Sahra", icon: Sparkles, dark: true }]} />

      <section aria-label="Finance numbers" className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatTile i={0} hero label="Monthly recurring revenue" value={usd(k.mrr)} d={delta(k.mrr, k.mrrAgo, true)} vs="vs a year ago"
          note="Stock on the last day · semi-additive" bars={mrrMonths} doc={kd("Monthly recurring revenue", ["semiAdditive"])} />
        <StatTile i={1} label="Revenue · last 12 months" value={usd(k.ttm)} d={delta(k.ttm, k.ttmPrev, true)} vs="vs the 12 before"
          note="Successful payments, USD · additive" bars={revWeeks} doc={kd("Revenue · last 12 months", ["additive"])} />
        <StatTile i={2} label="Revenue per subscriber" value={`$${arpu.toFixed(2)}`} d={delta(arpu, arpuAgo, true)} vs="vs a year ago"
          note="MRR ÷ subscribers · non-additive" doc={kd("Revenue per subscriber", ["nonAdditive"])} />
        <StatTile i={3} label="Payment success rate" value={`${(k.success30 * 100).toFixed(1)}%`} d={delta(k.success30, k.successPrev, true, "pts", 1)} vs="vs prior 30 days"
          note="Successful ÷ attempted, 30 days" doc={kd("Payment success rate", ["nonAdditive"])} />
      </section>

      <section className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <StatPill dark figure={usd(k.failedUsd30)} title="Lost to failed payments · 30 days" d={delta(k.failedUsd30, k.failedUsdPrev, false)}
          body="Value of the payment attempts that failed, in USD" doc={kd("Failed payments · 30 days", ["transaction", "star"])} />
        <StatPill ring={{ value: k.invShare90, label: `${(k.invShare90 * 100).toFixed(0)}%` }} title="Involuntary churn share" d={delta(k.invShare90, k.invSharePrev, false, "pts", 1)}
          body="Of all cancellations in 90 days, the ones lost to a failed payment" doc={kd("Involuntary churn share", ["nonAdditive"])} />
      </section>

      <section className="card p-5 sm:p-6">
        <h2 className="text-[16px] font-semibold"><T>Recurring revenue by plan</T></h2>
        <p className="mb-4 mt-1 text-[13px] text-ink-2"><T>Taken on the last day of each month: a stock is never added up across days.</T></p>
        <MrrByPlan data={plans} />
        <SqlButton doc={{
          title: "Recurring revenue by plan",
          concepts: ["periodicSnapshot", "semiAdditive", "star", "pivot"],
          queries: [{ label: "Month-end MRR per plan from the daily subscription snapshot", sql: SQL.mrrByPlan }],
          note: "The last_day CTE keeps one day per month: summing all the days of a month would count each subscriber about 30 times. The page pivots the plans into columns.",
        }} />
      </section>

      <section className="card p-5 sm:p-6">
        <h2 className="text-[16px] font-semibold"><T>What the exchange rates take away</T></h2>
        <p className="mb-4 mt-1 text-[13px] text-ink-2">
          Local-currency revenue converted at the January 2024 rate, next to what was actually reported in dollars.
        </p>
        <FxExplorer months={fx.months} prices={fx.prices} countries={fx.countries} />
        <SqlButton doc={{
          title: "What the exchange rates take away",
          concepts: ["mview", "drillAcross", "etl"],
          queries: [
            { label: "1 · Reported USD vs constant-currency revenue per country and month", sql: SQL.fxMonths },
            { label: "2 · The price book (local prices with validity dates)", sql: SQL.priceBook },
            { label: "3 · Countries and their currency", sql: SQL.countries },
          ],
        }} />
      </section>

      <section className="card p-5 sm:p-6">
        <h2 className="text-[16px] font-semibold"><T>Payments that fail</T></h2>
        <p className="mb-4 mt-1 text-[13px] text-ink-2"><T>A failed renewal is a customer who did not choose to leave.</T></p>
        <PaymentExplorer months={pay.months} reasons={pay.reasons} countries={fx.countries} />
        <SqlButton doc={{
          title: "Payments that fail",
          concepts: ["mview", "dice", "transaction", "star"],
          queries: [
            { label: "1 · Failure rate per month × country × method (payment-health mart)", sql: SQL.paymentMonths },
            { label: "2 · Failed payments by reason and method, last 12 months, from the fact table", sql: SQL.failureReasons },
          ],
          note: "Picking a country and a method is a dice: two dimensions restricted at once.",
        }} />
      </section>
    </div>
  );
}

export default withWarehouse(FinancePage);
