"use client";
import { T } from "@/components/i18n/Lang";
import { tr } from "@/lib/i18n/runtime";
import { useState } from "react";
import { Area, AreaChart, CartesianGrid, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { PlanMonth } from "@/lib/finance";
import { mLabel, mLong, usd } from "./fmt";

// stack order bottom → top follows the tier; colours keep validated adjacent pairs next to each other
const PLANS = [
  { key: "PREMIUM", label: "Premium", color: "var(--series-1)" },
  { key: "STANDARD", label: "Standard", color: "var(--series-2)" },
  { key: "BASIC", label: "Basic", color: "var(--series-3)" },
  { key: "MOBILE", label: "Mobile", color: "var(--series-4)" },
] as const;

export function MrrByPlan({ data }: { data: PlanMonth[] }) {
  const [mode, setMode] = useState<"mrr" | "subs">("mrr");
  const rows = mode === "mrr" ? data : data.map((d) => ({ m: d.m, ...Object.fromEntries(PLANS.map((p) => [p.key, d.subs[p.key] ?? 0])) }));
  const last = rows[rows.length - 1] as Record<string, number | string>;
  const fmt = (v: number) => (mode === "mrr" ? usd(v) : Math.round(v).toLocaleString("en-US"));
  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <div className="flex gap-1 rounded-lg bg-bg p-1" role="tablist" aria-label="Measure">
          {(["mrr", "subs"] as const).map((k) => (
            <button key={k} role="tab" aria-selected={mode === k} onClick={() => setMode(k)}
              className={`rounded-md px-3 py-1.5 text-[13px] ${mode === k ? "bg-surface-2 text-ink" : "text-ink-2 hover:text-ink"}`}>
              {tr(k === "mrr" ? "MRR (USD)" : "Subscribers")}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-ink-2">
          {[...PLANS].reverse().map((p) => (
            <span key={p.key} className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-[3px]" style={{ background: p.color }} /> {tr(p.label)}
              <span className="tabular text-ink-3">{fmt(Number(last[p.key]))}</span>
            </span>
          ))}
        </div>
      </div>
      <div className="h-[300px]">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={rows} margin={{ top: 18, right: 8, bottom: 0, left: 0 }}>
            <CartesianGrid vertical={false} />
            <XAxis dataKey="m" tickFormatter={mLabel} tickLine={false} axisLine={{ stroke: "var(--axis)" }} minTickGap={36} />
            <YAxis tickLine={false} axisLine={false} width={56} tickFormatter={(v: number) => (mode === "mrr" ? `$${Math.round(v / 1000)}k` : `${Math.round(v / 1000)}k`)} />
            <ReferenceLine x="2025-06" stroke="var(--ink-3)" label={{ value: tr("Mobile plan launched"), position: "insideTopLeft", fill: "var(--ink-2)", fontSize: 11, offset: -14 }} />
            <Tooltip cursor={{ stroke: "var(--ink-3)" }}
              content={({ active, payload }) => {
                if (!active || !payload?.length) return null;
                const r = payload[0].payload as Record<string, number | string>;
                const total = PLANS.reduce((s, p) => s + Number(r[p.key] ?? 0), 0);
                return (
                  <div className="rounded-xl border border-line bg-surface px-3 py-2 text-[12px] shadow-[0_8px_24px_rgba(31,54,50,0.14)]">
                    <div className="mb-1 text-ink-2">{tr("End of {m}", { m: mLong(String(r.m)) })}</div>
                    {[...PLANS].reverse().map((p) => (
                      <div key={p.key} className="flex items-center gap-2">
                        <span className="h-2 w-2 rounded-full" style={{ background: p.color }} /> {tr(p.label)}
                        <b className="ml-auto pl-4 font-medium tabular">{fmt(Number(r[p.key] ?? 0))}</b>
                      </div>
                    ))}
                    <div className="mt-1 flex border-t border-line pt-1 text-ink-2"><T>Total</T><b className="ml-auto pl-4 font-medium tabular text-ink">{fmt(total)}</b></div>
                  </div>
                );
              }} />
            {PLANS.map((p) => (
              <Area key={p.key} type="monotone" dataKey={p.key} stackId="1" stroke={p.color} strokeWidth={1.5}
                fill={p.color} fillOpacity={0.35} isAnimationActive={false} />
            ))}
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
