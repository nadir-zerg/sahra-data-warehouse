"use client";
import { useMemo, useState } from "react";
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { RotateCcw } from "lucide-react";
import { useT } from "@/components/i18n/Lang";
import { usd } from "@/components/finance/fmt";

/**
 * What-If: move a lever, see 12 months of subscribers and recurring revenue.
 * Starts from the real last 90 days (lib/whatif.ts). The model is simple on purpose and every assumption is on screen:
 *   subscribers next month = subscribers × (1 − voluntary churn − involuntary churn) + new subscribers
 *   MRR = subscribers × revenue per subscriber
 */

export type Base = {
  asOf: string; active: number; mrr: number;
  newPerMonth: number; volPerMonth: number; invPerMonth: number; avgActive: number; payFail: number;
  plans: { plan: string; subs: number; mrr: number }[];
};

type Levers = { price: number; recovery: number; retention: number; acquisition: number; elasticity: number };
const ZERO: Levers = { price: 0, recovery: 0, retention: 0, acquisition: 0, elasticity: 1.5 };
const PRESETS: { label: string; l: Partial<Levers> }[] = [
  { label: "Premium & Standard +10%", l: { price: 10 } },
  { label: "Recover half the failed payments", l: { recovery: 50 } },
  { label: "Ramadan campaign", l: { acquisition: 30, retention: 10 } },
];

const MONTHS = 12;

function simulate(b: Base, l: Levers) {
  const num = (x: number | string) => Number(x);
  const active = num(b.active), mrr = num(b.mrr), avg = num(b.avgActive);
  const cv = num(b.volPerMonth) / avg, ci = num(b.invPerMonth) / avg, n = num(b.newPerMonth);
  const arpu = mrr / active;
  const hit = b.plans.filter((p) => p.plan === "PREMIUM" || p.plan === "STANDARD");
  const shareMrr = hit.reduce((a, p) => a + num(p.mrr), 0) / Math.max(1, b.plans.reduce((a, p) => a + num(p.mrr), 0));
  const shareSubs = hit.reduce((a, p) => a + num(p.subs), 0) / Math.max(1, b.plans.reduce((a, p) => a + num(p.subs), 0));
  const p = l.price / 100;
  const arpu2 = arpu * (1 + p * shareMrr);
  const cv2 = Math.max(0, cv * (1 + l.elasticity * p * shareSubs)) * (1 - l.retention / 100);
  const ci2 = ci * (1 - l.recovery / 100);
  const n2 = n * (1 + l.acquisition / 100);
  let s0 = active, s1 = active;
  const rows = [{ m: 0, base: mrr, scen: mrr, subsBase: s0, subsScen: s1 }];
  for (let m = 1; m <= MONTHS; m++) {
    s0 = s0 * (1 - cv - ci) + n;
    s1 = s1 * (1 - cv2 - ci2) + n2;
    rows.push({ m, base: s0 * arpu, scen: s1 * arpu2, subsBase: s0, subsScen: s1 });
  }
  const rev = (k: "base" | "scen") => rows.slice(1).reduce((a, r) => a + r[k], 0);
  return { rows, arpu, arpu2, cv, cv2, ci, ci2, n, n2, shareMrr, shareSubs, revBase: rev("base"), revScen: rev("scen") };
}

const k = (v: number) => (Math.abs(v) >= 1e6 ? `${(v / 1e6).toFixed(2)}M` : Math.abs(v) >= 1e3 ? `${(v / 1e3).toFixed(1)}k` : Math.round(v).toString());
const sign = (v: number, f: (x: number) => string) => `${v >= 0 ? "+" : "−"}${f(Math.abs(v))}`;

export function WhatIf({ base }: { base: Base }) {
  const t = useT();
  const [l, setL] = useState<Levers>(ZERO);
  const sim = useMemo(() => simulate(base, l), [base, l]);
  const end = sim.rows[MONTHS];
  const set = (key: keyof Levers) => (e: React.ChangeEvent<HTMLInputElement>) => setL((x) => ({ ...x, [key]: Number(e.target.value) }));
  const changed = JSON.stringify(l) !== JSON.stringify(ZERO);
  const monthLabel = (m: number) => (m === 0 ? t("now") : t("M{n}", { n: m }));

  return (
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-[340px_minmax(0,1fr)]">
      {/* levers */}
      <div className="card rounded-[24px] p-5">
        <div className="flex items-center justify-between">
          <h3 className="text-[15px] font-semibold">{t("Levers")}</h3>
          <button type="button" onClick={() => setL(ZERO)} disabled={!changed}
            className="flex items-center gap-1 rounded-full px-2 py-1 text-[12px] text-ink-2 hover:bg-ink/5 disabled:opacity-40">
            <RotateCcw size={12} aria-hidden /> {t("Reset")}
          </button>
        </div>
        <div className="mt-3 flex flex-wrap gap-1.5">
          {PRESETS.map((p) => (
            <button key={p.label} type="button" onClick={() => setL({ ...ZERO, ...p.l })}
              className="glass-chip rounded-full bg-accent-soft/60 px-2.5 py-1 text-[12px] text-ink hover:bg-accent-soft">
              {t(p.label)}
            </button>
          ))}
        </div>
        <div className="mt-5 space-y-5">
          <Lever id="wi-price" label={t("Price of Premium & Standard")} value={l.price} min={-20} max={30} step={5} unit="%" onChange={set("price")}
            hint={t("{a}% of revenue, {b}% of subscribers", { a: (sim.shareMrr * 100).toFixed(0), b: (sim.shareSubs * 100).toFixed(0) })} />
          <Lever id="wi-rec" label={t("Failed payments recovered")} value={l.recovery} min={0} max={80} step={10} unit="%" onChange={set("recovery")}
            hint={t("{a}% of payment attempts fail today", { a: (Number(base.payFail) * 100).toFixed(1) })} />
          <Lever id="wi-ret" label={t("Retention campaign: fewer cancellations")} value={l.retention} min={0} max={40} step={5} unit="%" onChange={set("retention")}
            hint={t("{a}% of subscribers cancel each month", { a: (sim.cv * 100).toFixed(2) })} />
          <Lever id="wi-acq" label={t("New subscribers")} value={l.acquisition} min={-30} max={60} step={10} unit="%" onChange={set("acquisition")}
            hint={t("{a} new or returning per month today", { a: k(sim.n) })} />
          <Lever id="wi-el" label={t("Price sensitivity (assumption)")} value={l.elasticity} min={0} max={3} step={0.5} unit="×" onChange={set("elasticity")}
            hint={t("+10% price raises cancellations on those plans by {a}%", { a: (l.elasticity * 10).toFixed(0) })} />
        </div>
      </div>

      {/* outcome */}
      <div className="min-w-0 space-y-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <Out hero label={t("Recurring revenue in 12 months")} value={usd(end.scen)} d={end.scen - end.base} f={usd} />
          <Out label={t("Subscribers in 12 months")} value={k(end.subsScen)} d={end.subsScen - end.subsBase} f={k} />
          <Out label={t("Revenue over the 12 months")} value={usd(sim.revScen)} d={sim.revScen - sim.revBase} f={usd} />
        </div>

        <div className="card rounded-[24px] p-5">
          <h3 className="text-[15px] font-semibold">{t("Monthly recurring revenue, next 12 months")}</h3>
          <p className="mt-1 text-[12.5px] text-ink-2">{t("Baseline: the last 90 days carried forward. Scenario: the same with your levers.")}</p>
          <div className="mt-4 h-[260px]" dir="ltr">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={sim.rows} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
                <CartesianGrid stroke="rgba(11,43,38,0.07)" vertical={false} />
                <XAxis dataKey="m" tickFormatter={monthLabel} tick={{ fontSize: 11, fill: "var(--ink-3)" }} axisLine={false} tickLine={false} />
                <YAxis tickFormatter={(v) => usd(v)} width={64} tick={{ fontSize: 11, fill: "var(--ink-3)" }} axisLine={false} tickLine={false} domain={["auto", "auto"]} />
                <Tooltip labelFormatter={(m) => monthLabel(Number(m))} formatter={(v) => usd(Number(v))}
                  contentStyle={{ borderRadius: 14, border: "1px solid rgba(11,43,38,0.1)", fontSize: 12 }} />
                <Legend iconType="plainline" wrapperStyle={{ fontSize: 12 }} />
                <Line type="monotone" dataKey="base" name={t("Baseline")} stroke="#627a74" strokeWidth={2} strokeDasharray="5 4" dot={false} isAnimationActive={false} />
                <Line type="monotone" dataKey="scen" name={t("Scenario")} stroke="#0E9F6E" strokeWidth={2.5} dot={false} activeDot={{ r: 5 }} isAnimationActive={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="card rounded-[24px] p-5">
          <h3 className="text-[15px] font-semibold">{t("What the model assumes")}</h3>
          <ul className="mt-2 grid grid-cols-1 gap-x-6 gap-y-1.5 text-[12.5px] text-ink-2 sm:grid-cols-2">
            <li>{t("Revenue per subscriber: {a} → {b}", { a: `$${sim.arpu.toFixed(2)}`, b: `$${sim.arpu2.toFixed(2)}` })}</li>
            <li>{t("Monthly cancellations: {a}% → {b}%", { a: (sim.cv * 100).toFixed(2), b: (sim.cv2 * 100).toFixed(2) })}</li>
            <li>{t("Lost to failed payments: {a}% → {b}%", { a: (sim.ci * 100).toFixed(2), b: (sim.ci2 * 100).toFixed(2) })}</li>
            <li>{t("New subscribers per month: {a} → {b}", { a: k(sim.n), b: k(sim.n2) })}</li>
          </ul>
          <p className="mt-3 text-[11.5px] leading-snug text-ink-3">
            {t("A planning sketch, not a forecast: seasonality (Ramadan, Eid) and plan switching are left out. Starting point measured on {d}.", { d: base.asOf })}
          </p>
        </div>
      </div>
    </div>
  );
}

function Lever({ id, label, value, min, max, step, unit, hint, onChange }: {
  id: string; label: string; value: number; min: number; max: number; step: number; unit: string; hint: string; onChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
}) {
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <label htmlFor={id} className="text-[13px] font-medium">{label}</label>
        <span className={`text-[13.5px] font-semibold tabular ${value === 0 ? "text-ink-3" : "text-amber"}`} dir="ltr">
          {unit === "×" ? `${value.toFixed(1)}×` : `${value > 0 ? "+" : value < 0 ? "−" : ""}${Math.abs(value)}${unit}`}
        </span>
      </div>
      <input id={id} type="range" min={min} max={max} step={step} value={value} onChange={onChange} className="mt-1.5 w-full accent-[#16a34a]" />
      <p className="text-[11.5px] text-ink-3">{hint}</p>
    </div>
  );
}

function Out({ label, value, d, f, hero = false }: { label: string; value: string; d: number; f: (v: number) => string; hero?: boolean }) {
  const flat = Math.abs(d) < 0.5;
  return (
    <div className={`${hero ? "glass-vivid" : "card"} rounded-[24px] p-5`}>
      <div className={`text-[13px] ${hero ? "text-white/85" : "text-ink-2"}`}>{label}</div>
      <div className="mt-2 text-[26px] font-semibold leading-none tracking-[-0.02em] tabular">{value}</div>
      <div className={`mt-2 inline-flex rounded-full px-2 py-0.5 text-[12px] font-medium tabular ${
        hero ? "bg-white/20 text-white" : flat ? "bg-ink/5 text-ink-2" : d > 0 ? "bg-accent-soft text-good" : "bg-[#ffe4da] text-critical"}`} dir="ltr">
        {flat ? "±0" : sign(d, f)}
      </div>
    </div>
  );
}
