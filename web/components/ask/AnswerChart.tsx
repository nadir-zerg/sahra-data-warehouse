"use client";
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { ChartSpec } from "@/lib/ask";

const SERIES = ["var(--series-1)", "var(--series-2)", "var(--series-3)"];

const num = (v: unknown) => (typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" && !isNaN(Number(v)) ? Number(v) : null);
export const fmt = (v: unknown) => {
  const n = num(v);
  if (n === null) return v === null || v === undefined ? "–" : String(v);
  return Math.abs(n) >= 1000 ? Math.round(n).toLocaleString("en-US") : n.toLocaleString("en-US", { maximumFractionDigits: 2 });
};
const short = (n: number) =>
  Math.abs(n) >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : Math.abs(n) >= 1e3 ? `${(n / 1e3).toFixed(0)}k` : n.toLocaleString("en-US", { maximumFractionDigits: 1 });
const label = (c: string) => c.replace(/_/g, " ");

/** Draws the model's chart suggestion, after checking it against the real result columns. */
export function AnswerChart({ spec, columns, rows }: { spec?: ChartSpec; columns: string[]; rows: Record<string, unknown>[] }) {
  if (!rows.length) return null;
  const numeric = columns.filter((c) => rows.every((r) => r[c] === null || num(r[c]) !== null));
  const y = (spec?.y ?? []).filter((c) => numeric.includes(c)).slice(0, 3);
  const x = spec?.x && columns.includes(spec.x) ? spec.x : columns.find((c) => !numeric.includes(c)) ?? columns[0];
  const type = spec?.type ?? "table";

  if (type === "number" || (rows.length === 1 && numeric.length >= 1)) {
    const cols = (y.length ? y : numeric).slice(0, 3);
    return (
      <div className="flex flex-wrap gap-x-10 gap-y-3">
        {cols.map((c) => (
          <div key={c}>
            <p className="text-[12px] text-ink-3">{label(c)}</p>
            <p className="tabular mt-1 text-[32px] font-light leading-none">{fmt(rows[0][c])}</p>
          </div>
        ))}
      </div>
    );
  }
  if ((type !== "line" && type !== "bar") || !y.length || rows.length < 2) return null;

  const data = rows.slice(0, 200).map((r) => ({ ...r, ...Object.fromEntries(y.map((c) => [c, num(r[c])])), [x]: String(r[x] ?? "") }));
  const common = {
    data,
    margin: { top: 8, right: 8, bottom: 0, left: 0 },
  };
  const axes = (
    <>
      <CartesianGrid vertical={false} strokeDasharray="0" />
      <XAxis dataKey={x} tickLine={false} axisLine={{ stroke: "var(--axis)" }} minTickGap={18} interval="preserveStartEnd"
        tickFormatter={(v: string) => (v.length > 14 ? v.slice(0, 13) + "…" : v)} />
      <YAxis width={48} tickLine={false} axisLine={false} tickFormatter={(v: number) => short(v)} />
      <Tooltip
        cursor={{ fill: "rgba(244,241,234,0.04)", stroke: "var(--axis)" }}
        contentStyle={{ background: "var(--surface-2)", border: "1px solid var(--line)", borderRadius: 10, fontSize: 12 }}
        labelStyle={{ color: "var(--ink)" }}
        formatter={(v, name) => [fmt(v), label(String(name))]}
      />
    </>
  );
  return (
    <div>
      {y.length > 1 && (
        <div className="mb-2 flex flex-wrap gap-4 text-[12px] text-ink-2">
          {y.map((c, i) => (
            <span key={c} className="flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full" style={{ background: SERIES[i] }} />
              {label(c)}
            </span>
          ))}
        </div>
      )}
      <div className="h-[240px] sm:h-[280px]">
        <ResponsiveContainer width="100%" height="100%">
          {type === "line" ? (
            <LineChart {...common}>
              {axes}
              {y.map((c, i) => (
                <Line key={c} dataKey={c} stroke={SERIES[i]} strokeWidth={2} dot={data.length <= 24 ? { r: 3, strokeWidth: 0, fill: SERIES[i] } : false} isAnimationActive={false} />
              ))}
            </LineChart>
          ) : (
            <BarChart {...common} barCategoryGap="22%">
              {axes}
              {y.map((c, i) => (
                <Bar key={c} dataKey={c} fill={SERIES[i]} radius={[4, 4, 0, 0]} isAnimationActive={false} />
              ))}
            </BarChart>
          )}
        </ResponsiveContainer>
      </div>
    </div>
  );
}
