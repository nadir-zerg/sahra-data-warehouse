"use client";
import { loc, tr } from "@/lib/i18n/runtime";
import { useMemo, useState } from "react";
import { Area, AreaChart, CartesianGrid, ReferenceArea, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { TrendPoint } from "@/lib/kpi";

const MEASURES = [
  { key: "active", label: "Active subscribers", fmt: (v: number) => v.toLocaleString("en-US"), note: "Daily stock" },
  { key: "mrr", label: "MRR", fmt: (v: number) => `$${(v / 1000).toFixed(1)}k`, note: "Daily stock, USD" },
  { key: "watch", label: "Hours watched", fmt: (v: number) => Math.round(v).toLocaleString("en-US"), note: "Per day, 7-day average" },
  { key: "revenue", label: "Revenue collected", fmt: (v: number) => `$${(v / 1000).toFixed(1)}k`, note: "Trailing 30 days, USD" },
] as const;
const RANGES = [
  { key: "all", label: "All", days: 99999 },
  { key: "1y", label: "12M", days: 365 },
  { key: "90d", label: "90D", days: 90 },
] as const;

type MKey = (typeof MEASURES)[number]["key"];

const fmtDay = (d: string) =>
  new Date(d + "T00:00:00Z").toLocaleDateString(loc(), { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

export function TrendChart({ points, ramadan }: { points: TrendPoint[]; ramadan: { from: string; to: string; label: string }[] }) {
  const [m, setM] = useState<MKey>("active");
  const [r, setR] = useState<(typeof RANGES)[number]["key"]>("all");
  const measure = MEASURES.find((x) => x.key === m)!;
  const data = useMemo(() => points.slice(-RANGES.find((x) => x.key === r)!.days), [points, r]);
  const first = data[0]?.d ?? "";
  const bands = ramadan.filter((b) => b.to >= first);

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="flex flex-wrap gap-1 rounded-lg bg-bg p-1" role="tablist" aria-label="Measure">
          {MEASURES.map((x) => (
            <button
              key={x.key}
              role="tab"
              aria-selected={m === x.key}
              onClick={() => setM(x.key)}
              className={`rounded-md px-3 py-1.5 text-[13px] transition-colors ${m === x.key ? "bg-surface-2 text-ink" : "text-ink-2 hover:text-ink"}`}
            >
              {tr(x.label)}
            </button>
          ))}
        </div>
        <div className="ml-auto flex gap-1 rounded-lg bg-bg p-1" role="tablist" aria-label="Time range">
          {RANGES.map((x) => (
            <button
              key={x.key}
              role="tab"
              aria-selected={r === x.key}
              onClick={() => setR(x.key)}
              className={`rounded-md px-2.5 py-1.5 font-mono text-[12px] transition-colors ${r === x.key ? "bg-surface-2 text-ink" : "text-ink-2 hover:text-ink"}`}
            >
              {tr(x.label)}
            </button>
          ))}
        </div>
      </div>
      <p className="mb-2 text-[12px] text-ink-3">
        {tr(measure.note)} · <span className="inline-block h-2.5 w-3 translate-y-[1px] rounded-[2px] bg-accent-soft align-baseline" /> Ramadan
      </p>
      <div className="h-[300px] sm:h-[340px]">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={data} margin={{ top: 18, right: 8, bottom: 0, left: 0 }}>
            <defs>
              <linearGradient id="trendFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--series-1)" stopOpacity={0.22} />
                <stop offset="100%" stopColor="var(--series-1)" stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid vertical={false} strokeWidth={1} />
            {bands.map((b) => (
              <ReferenceArea
                key={b.from}
                x1={b.from < first ? first : b.from}
                x2={b.to}
                fill="#FFEFC2" fillOpacity={0.7}
                stroke="none"
                ifOverflow="hidden"
                label={{ value: b.label.replace("Ramadan", tr("Ramadan")), position: "insideTop", fill: "var(--ink-2)", fontSize: 11, offset: -14 }}
              />
            ))}
            <XAxis
              dataKey="d"
              tickLine={false}
              axisLine={{ stroke: "var(--axis)" }}
              minTickGap={48}
              tickFormatter={(d: string) =>
                new Date(d + "T00:00:00Z").toLocaleDateString(loc(), { month: "short", year: "2-digit", timeZone: "UTC" })
              }
            />
            <YAxis
              width={56}
              tickLine={false}
              axisLine={false}
              tickFormatter={(v: number) => (v >= 1000 ? `${measure.key === "mrr" || measure.key === "revenue" ? "$" : ""}${Math.round(v / 1000)}k` : String(v))}
              className="tabular"
            />
            <Tooltip
              cursor={{ stroke: "var(--ink-3)", strokeWidth: 1 }}
              content={({ active, payload }) => {
                if (!active || !payload?.length) return null;
                const p = payload[0].payload as TrendPoint;
                const inRamadan = ramadan.some((b) => p.d >= b.from && p.d <= b.to);
                return (
                  <div className="rounded-xl border border-line bg-surface px-3 py-2 text-[12px] shadow-[0_8px_24px_rgba(31,54,50,0.14)]">
                    <div className="text-ink-2">
                      {fmtDay(p.d)}
                      {inRamadan && <span className="ml-1.5 text-amber">· Ramadan</span>}
                    </div>
                    <div className="mt-0.5 flex items-center gap-2 text-ink">
                      <span className="h-2 w-2 rounded-full bg-[var(--series-1)]" />
                      {tr(measure.label)}: <b className="tabular font-medium">{measure.fmt(p[measure.key])}</b>
                    </div>
                  </div>
                );
              }}
            />
            <Area
              type="monotone"
              dataKey={measure.key}
              stroke="var(--series-1)"
              strokeWidth={2}
              fill="url(#trendFill)"
              dot={false}
              activeDot={{ r: 4, fill: "var(--series-1)", stroke: "var(--surface)", strokeWidth: 2 }}
              isAnimationActive={false}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
