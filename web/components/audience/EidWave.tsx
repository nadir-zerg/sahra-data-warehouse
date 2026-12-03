"use client";
import { T } from "@/components/i18n/Lang";
import { tr } from "@/lib/i18n/runtime";
import { useMemo, useState } from "react";
import { CartesianGrid, Line, LineChart, ReferenceArea, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { EidDay } from "@/lib/audience";

const MEASURES = [
  { key: "churn", label: "Cancellations", unit: "cancellations" },
  { key: "newSubs", label: "New subscribers", unit: "new subscribers" },
  { key: "hours", label: "Hours watched", unit: "hours watched" },
] as const;
type MKey = (typeof MEASURES)[number]["key"];
const COLORS = ["var(--series-3)", "var(--series-2)", "var(--series-1)"];

const offLabel = (o: number) => (o === 0 ? tr("Eid") : o > 0 ? `+${o}` : `${o}`);

export function EidWave({ days }: { days: EidDay[] }) {
  const [m, setM] = useState<MKey>("churn");
  const years = useMemo(() => [...new Set(days.map((d) => d.yr))].sort(), [days]);
  const rows = useMemo(() => {
    const by = new Map<number, Record<string, number | string | boolean | null>>();
    for (const y of years) {
      const ds = days.filter((d) => d.yr === y).sort((a, b) => a.off - b.off);
      ds.forEach((d, i) => {
        // centred 7-day average: renewals (and so cancellations) bunch on billing days, so single days are lumpy
        const win = ds.slice(Math.max(0, i - 3), i + 4);
        const e = by.get(d.off) ?? { off: d.off };
        e[`v${y}`] = win.length === 7 ? win.reduce((s, x) => s + x[m], 0) / 7 : null;
        e[`r${y}`] = d[m];
        e[`d${y}`] = d.d;
        e[`h${y}`] = d.hijri;
        by.set(d.off, e);
      });
    }
    return [...by.values()].sort((a, b) => Number(a.off) - Number(b.off));
  }, [days, m, years]);
  // the Ramadan band: offsets where every year with data was in Ramadan
  const ramStart = Math.max(...years.map((y) => Math.min(...days.filter((d) => d.yr === y && d.ramadan).map((d) => d.off))));
  const unit = MEASURES.find((x) => x.key === m)!.unit;
  const fmt = (v: number) => (m === "hours" ? Math.round(v).toLocaleString("en-US") : String(Math.round(v)));

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <div className="flex gap-1 rounded-lg bg-bg p-1" role="tablist" aria-label="Measure">
          {MEASURES.map((x) => (
            <button key={x.key} role="tab" aria-selected={m === x.key} onClick={() => setM(x.key)}
              className={`rounded-md px-3 py-1.5 text-[13px] ${m === x.key ? "bg-surface-2 text-ink" : "text-ink-2 hover:text-ink"}`}>{tr(x.label)}</button>
          ))}
        </div>
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-ink-2">
          {years.map((y, i) => (
            <span key={y} className="flex items-center gap-1.5"><span className="h-[2px] w-4 rounded" style={{ background: COLORS[i % 3] }} /> <T>Eid</T> {y}</span>
          ))}
        </div>
      </div>
      <div className="h-[300px]">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={rows} margin={{ top: 20, right: 8, bottom: 0, left: 0 }}>
            <CartesianGrid vertical={false} />
            <ReferenceArea x1={ramStart} x2={-1} fill="var(--series-1)" fillOpacity={0.07}
              label={{ value: tr("Ramadan"), position: "insideTop", fill: "var(--ink-2)", fontSize: 11 }} />
            <ReferenceLine x={0} stroke="var(--ink-3)" label={{ value: tr("Eid al-Fitr"), position: "top", fill: "var(--ink-2)", fontSize: 11 }} />
            <XAxis dataKey="off" type="number" domain={["dataMin", "dataMax"]} ticks={[-30, -20, -10, 0, 10, 20, 30, 40]}
              tickFormatter={(v: number) => (v === 0 ? tr("Eid") : tr("{n}d", { n: `${v > 0 ? "+" : ""}${v}` }))} tickLine={false} axisLine={{ stroke: "var(--axis)" }} />
            <YAxis tickLine={false} axisLine={false} width={48}
              tickFormatter={(v: number) => (v >= 1000 ? `${+(v / 1000).toFixed(1)}k` : String(v))} />
            <Tooltip cursor={{ stroke: "var(--ink-3)" }}
              content={({ active, payload }) => {
                if (!active || !payload?.length) return null;
                const r = payload[0].payload as Record<string, number | string>;
                return (
                  <div className="rounded-xl border border-line bg-surface px-3 py-2 text-[12px] shadow-[0_8px_24px_rgba(31,54,50,0.14)]">
                    <div className="mb-1 text-ink-2">{tr("Day {d} · {u}, 7-day average", { d: offLabel(Number(r.off)), u: tr(unit) })}</div>
                    {years.map((y, i) => r[`v${y}`] != null && (
                      <div key={y} className="flex items-center gap-2">
                        <span className="h-2 w-2 rounded-full" style={{ background: COLORS[i % 3] }} />
                        <span className="tabular text-ink-2">{String(r[`d${y}`])}</span>
                        <span className="text-ink-3">{String(r[`h${y}`])}</span>
                        <b className="ml-auto pl-4 font-medium tabular">{fmt(Number(r[`v${y}`]))}</b>
                        <span className="w-14 text-right tabular text-ink-3">day {fmt(Number(r[`r${y}`]))}</span>
                      </div>
                    ))}
                  </div>
                );
              }} />
            {years.map((y, i) => (
              <Line key={y} dataKey={`v${y}`} stroke={COLORS[i % 3]} strokeWidth={2} dot={false} isAnimationActive={false}
                activeDot={{ r: 4, fill: COLORS[i % 3], stroke: "var(--surface)", strokeWidth: 2 }} />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>
      <p className="mt-2 text-[12px] text-ink-3"><T>{"7-day centred average. Renewals fall on billing days, so a single day's count is lumpy; hover to see it."}</T></p>
    </div>
  );
}
