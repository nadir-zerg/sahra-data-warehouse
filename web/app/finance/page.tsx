import { withWarehouse } from "@/components/NotConnected";
import { ArrowDownRight, ArrowRight, ArrowUpRight } from "lucide-react";
import { getFinanceKpis, getFx, getMrrByPlan, getPayments } from "@/lib/finance";
import { MrrByPlan } from "@/components/finance/MrrByPlan";
import { FxExplorer } from "@/components/finance/FxExplorer";
import { PaymentExplorer } from "@/components/finance/PaymentExplorer";
import { usd } from "@/components/finance/fmt";

export const metadata = { title: "Finance" };

async function FinancePage() {
  const [k, plans, fx, pay] = await Promise.all([getFinanceKpis(), getMrrByPlan(), getFx(), getPayments()]);
  const arpu = k.mrr / k.active;
  const arpuAgo = k.mrrAgo / k.activeAgo;
  const tiles: Tile[] = [
    { label: "Monthly recurring revenue", value: usd(k.mrr), cur: k.mrr, prev: k.mrrAgo, upIsGood: true, vs: "vs a year ago", note: "Stock on the last day · semi-additive" },
    { label: "Revenue · last 12 months", value: usd(k.ttm), cur: k.ttm, prev: k.ttmPrev, upIsGood: true, vs: "vs the 12 before", note: "Successful payments, USD · additive" },
    { label: "Revenue per subscriber", value: `$${arpu.toFixed(2)}`, cur: arpu, prev: arpuAgo, upIsGood: true, vs: "vs a year ago", note: "MRR ÷ subscribers · non-additive" },
    { label: "Payment success rate", value: `${(k.success30 * 100).toFixed(1)}%`, cur: k.success30, prev: k.successPrev, upIsGood: true, points: true, vs: "vs prior 30 days", note: "Successful ÷ attempted, 30 days" },
    { label: "Failed payments · 30 days", value: usd(k.failedUsd30), cur: k.failedUsd30, prev: k.failedUsdPrev, upIsGood: false, vs: "vs prior 30 days", note: "Value of failed attempts, USD" },
    { label: "Involuntary churn share", value: `${(k.invShare90 * 100).toFixed(0)}%`, cur: k.invShare90, prev: k.invSharePrev, upIsGood: false, points: true, vs: "vs prior 90 days", note: "Of all cancellations, lost to failed payment · 90 days" },
  ];

  return (
    <div className="space-y-8 lg:space-y-10">
      <header className="rise">
        <p className="text-[13px] text-ink-2">Finance · data to {new Date(k.asOf + "T00:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })}</p>
        <h1 className="mt-3 max-w-3xl text-[30px] font-light leading-[1.15] tracking-[-0.01em] sm:text-[38px]">
          <span className="font-medium text-amber">{usd(k.mrr * 12)}</span> a year in run-rate, collected in 22 currencies.
        </h1>
        <p className="mt-3 max-w-2xl text-[15px] leading-relaxed text-ink-2">
          Where the revenue comes from, what the exchange rates take away, and the money that is lost when a payment fails.
        </p>
      </header>

      <section aria-label="Finance numbers" className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        {tiles.map((t, i) => <FinTile key={t.label} t={t} i={i} />)}
      </section>

      <section className="card p-4 sm:p-6">
        <h2 className="text-[17px] font-medium">Recurring revenue by plan</h2>
        <p className="mb-4 mt-1 text-[13px] text-ink-2">Taken on the last day of each month: a stock is never added up across days.</p>
        <MrrByPlan data={plans} />
      </section>

      <section className="card p-4 sm:p-6">
        <h2 className="text-[17px] font-medium">What the exchange rates take away</h2>
        <p className="mb-4 mt-1 text-[13px] text-ink-2">
          Local-currency revenue converted at the January 2024 rate, next to what was actually reported in dollars.
        </p>
        <FxExplorer months={fx.months} prices={fx.prices} countries={fx.countries} />
      </section>

      <section className="card p-4 sm:p-6">
        <h2 className="text-[17px] font-medium">Payments that fail</h2>
        <p className="mb-4 mt-1 text-[13px] text-ink-2">A failed renewal is a customer who did not choose to leave.</p>
        <PaymentExplorer months={pay.months} reasons={pay.reasons} countries={fx.countries} />
      </section>
    </div>
  );
}

type Tile = { label: string; value: string; cur: number; prev: number; upIsGood: boolean; note: string; vs: string; points?: boolean };

function FinTile({ t, i }: { t: Tile; i: number }) {
  const d = t.points ? (t.cur - t.prev) * 100 : t.prev ? (t.cur / t.prev - 1) * 100 : 0;
  const flat = Math.abs(d) < (t.points ? 0.1 : 1);
  const good = flat ? null : d > 0 === t.upIsGood;
  const Arrow = flat ? ArrowRight : d > 0 ? ArrowUpRight : ArrowDownRight;
  return (
    <div className="card rise flex flex-col p-4" style={{ animationDelay: `${i * 35}ms` }}>
      <div className="text-[12.5px] leading-snug text-ink-2">{t.label}</div>
      <div className="mt-2 text-[22px] font-medium leading-none tracking-[-0.01em] tabular">{t.value}</div>
      <div className={`mt-2 flex flex-wrap items-center gap-1 text-[12px] font-medium tabular ${good === null ? "text-ink-2" : good ? "text-good" : "text-critical"}`}>
        <Arrow size={13} strokeWidth={2.25} aria-hidden />
        {d >= 0 ? "+" : "−"}{Math.abs(d).toFixed(1)}{t.points ? " pts" : "%"}
        <span className="font-normal">{good === null ? "flat" : good ? "better" : "worse"}</span>
      </div>
      <div className="text-[11px] text-ink-3">{t.vs}</div>
      <div className="mt-auto pt-3 text-[11px] leading-snug text-ink-3">{t.note}</div>
    </div>
  );
}

export default withWarehouse(FinancePage);
