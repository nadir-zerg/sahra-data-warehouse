"use client";
import { T } from "@/components/i18n/Lang";
import { tr } from "@/lib/i18n/runtime";
import { useMemo, useState } from "react";
import { Skull } from "lucide-react";
import { CartesianGrid, ResponsiveContainer, Scatter, ScatterChart, Tooltip, XAxis, YAxis, ZAxis } from "recharts";
import type { Title } from "@/lib/audience";
import { usd } from "@/components/finance/fmt";

const KINDS = [
  { key: "ramOrig", label: "Ramadan original", color: "var(--series-1)", test: (t: Title) => t.ram && t.orig },
  { key: "ramLic", label: "Ramadan, licensed", color: "var(--series-2)", test: (t: Title) => t.ram && !t.orig },
  { key: "orig", label: "Original, rest of year", color: "var(--series-3)", test: (t: Title) => !t.ram && t.orig },
  { key: "lic", label: "Licensed catalogue", color: "var(--ink-3)", test: (t: Title) => !t.ram && !t.orig },
] as const;
const kindOf = (t: Title) => KINDS.find((k) => k.test(t))!;
const FLOOR = 0.1; // hours; titles nobody watched sit on this line (a log scale has no zero)

type Pt = Title & { x: number; y: number; kind: string; color: string };

export function ContentValue({ titles }: { titles: Title[] }) {
  const [type, setType] = useState<"All" | "Movie" | "Series">("All");
  const [sel, setSel] = useState<string | null>(null);

  const pts = useMemo<Pt[]>(() => titles.filter((t) => t.cost > 0 && (type === "All" || t.type === type))
    .map((t) => { const k = kindOf(t); return { ...t, x: t.cost / 1000, y: Math.max(t.hours, FLOOR), kind: k.label, color: k.color }; }), [titles, type]);
  // draw the grey catalogue first so coloured kinds stay on top
  const layers = [...KINDS].reverse().map((k) => ({ ...k, data: pts.filter((p) => p.kind === k.label) }));

  const perKind = KINDS.map((k) => {
    const ts = titles.filter(k.test);
    const cost = ts.reduce((s, t) => s + t.cost, 0), hours = ts.reduce((s, t) => s + t.hours, 0);
    return { ...k, n: ts.length, cost, hours, cph: cost / Math.max(hours, 1) };
  });
  const maxCph = Math.max(...perKind.map((k) => k.cph));
  const zombies = titles.filter((t) => t.zombie).sort((a, b) => b.cost - a.cost);
  const zCost = zombies.reduce((s, t) => s + t.cost, 0);
  const zHours = zombies.reduce((s, t) => s + t.hours, 0);

  return (
    <div className="grid gap-8 xl:grid-cols-[1.35fr_1fr]">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex gap-1 rounded-lg bg-bg p-1" role="tablist" aria-label="Content type">
            {(["All", "Movie", "Series"] as const).map((k) => (
              <button key={k} role="tab" aria-selected={type === k} onClick={() => setType(k)}
                className={`rounded-md px-3 py-1.5 text-[13px] ${type === k ? "bg-surface-2 text-ink" : "text-ink-2 hover:text-ink"}`}>{tr(k === "All" ? "All titles" : k === "Movie" ? "Movies" : "Series")}</button>
            ))}
          </div>
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-ink-2">
            {KINDS.map((k) => <span key={k.key} className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full" style={{ background: k.color }} />{tr(k.label)}</span>)}
            <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full border-2 border-[var(--critical)]" /><T>Zombie</T></span>
          </div>
        </div>
        <div className="mt-3 h-[340px]">
          <ResponsiveContainer width="100%" height="100%">
            <ScatterChart margin={{ top: 8, right: 12, bottom: 18, left: 0 }}>
              <CartesianGrid />
              <XAxis dataKey="x" type="number" name={tr("Licence")} scale="log" domain={["dataMin", "dataMax"]} tickLine={false} axisLine={{ stroke: "var(--axis)" }}
                ticks={[3, 10, 30, 100, 300, 1000, 3000]}
                tickFormatter={(v: number) => (v >= 1000 ? `$${v / 1000}M` : `$${v}k`)}
                label={{ value: tr("Licence or production cost"), position: "insideBottom", offset: -12, fill: "var(--ink-3)", fontSize: 11 }} />
              <YAxis dataKey="y" type="number" scale="log" domain={[FLOOR, "auto"]} allowDataOverflow tickLine={false} axisLine={false} width={52}
                ticks={[0.1, 1, 10, 100, 1000, 10000]}
                tickFormatter={(v: number) => (v <= FLOOR ? "0 h" : v >= 1000 ? `${v / 1000}k h` : `${v} h`)} />
              <ZAxis range={[26, 26]} />
              <Tooltip cursor={false}
                content={({ active, payload }) => {
                  if (!active || !payload?.length) return null;
                  const t = payload[0].payload as Pt;
                  return (
                    <div className="max-w-[240px] rounded-xl border border-line bg-surface px-3 py-2 text-[12px] shadow-[0_8px_24px_rgba(31,54,50,0.14)]">
                      <div className="font-medium text-ink">{tr(t.title)}</div>
                      <div className="mb-1 text-ink-2">{tr(t.type === "Series" ? "Series (one title)" : t.type)} · {tr(t.genre)} · {tr(t.kind)}</div>
                      <div className="flex gap-3"><T>Cost</T> <b className="ml-auto font-medium tabular">{usd(t.cost)}</b></div>
                      <div className="flex gap-3"><T>Hours watched</T> <b className="ml-auto font-medium tabular">{Math.round(t.hours).toLocaleString("en-US")}</b></div>
                      <div className="flex gap-3"><T>Per hour watched</T> <b className="ml-auto font-medium tabular">{t.hours > 0 ? usd(t.cost / t.hours) : "never watched"}</b></div>
                      {t.zombie && <div className="mt-1 flex items-center gap-1.5 text-critical"><Skull size={12} aria-hidden /> <T>Zombie title</T></div>}
                    </div>
                  );
                }} />
              {layers.map((l) => (
                <Scatter key={l.key} data={l.data} isAnimationActive={false} onClick={(p) => setSel((p as unknown as Pt).id)}
                  shape={(p: { cx?: number; cy?: number; payload?: Pt }) => {
                    const t = p.payload!;
                    const on = sel === t.id;
                    return (
                      <circle cx={p.cx} cy={p.cy} r={t.zombie || on ? 4.5 : 3} fill={l.color}
                        fillOpacity={l.key === "lic" ? 0.45 : 0.85}
                        stroke={t.zombie ? "var(--critical)" : on ? "var(--ink)" : "var(--surface)"} strokeWidth={t.zombie || on ? 2 : 1} />
                    );
                  }} />
              ))}
            </ScatterChart>
          </ResponsiveContainer>
        </div>
        <p className="mt-1 text-[12px] text-ink-3"><T>Both axes on a log scale. Titles never watched sit on the 0 h line.</T></p>

        <h3 className="mt-6 text-[14px] font-medium"><T>What one hour of watching costs</T></h3>
        <p className="mt-1 text-[12.5px] text-ink-2"><T>Licence and production cost ÷ hours watched, per kind of title.</T></p>
        <ul className="mt-3 space-y-2.5">
          {perKind.map((k) => (
            <li key={k.key} className="text-[12.5px]">
              <div className="flex justify-between gap-2">
                <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full" style={{ background: k.color }} />{tr(k.label)} <span className="text-ink-3">· {tr("{n} titles", { n: k.n })}</span></span>
                <b className="font-medium tabular">{usd(k.cph)}</b>
              </div>
              <div className="mt-1 h-[8px] rounded-r-[4px]" style={{ width: `${(k.cph / maxCph) * 100}%`, background: k.color }} />
            </li>
          ))}
        </ul>
      </div>

      <div className="min-w-0">
        <h3 className="flex items-center gap-2 text-[14px] font-medium"><Skull size={15} className="text-critical" aria-hidden /> <T>Zombie titles</T></h3>
        <p className="mt-1 text-[12.5px] leading-relaxed text-ink-2">
          <T v={{ n: <b className="font-medium text-ink">{zombies.length}</b>, c: <b className="font-medium text-critical">{usd(zCost)}</b>, h: <b className="font-medium text-ink">{Math.round(zHours)}</b> }}>
            {"A licence of $100k or more that costs over $30k per hour watched. {n} titles cost {c} and were watched for {h} hours in total."}
          </T>
        </p>
        <div className="mt-3 max-h-[560px] overflow-y-auto pr-1">
          <table className="w-full text-[12.5px]">
            <thead className="sticky top-0 bg-surface text-left text-[11.5px] text-ink-3">
              <tr><th className="pb-2 font-normal"><T>Title</T></th><th className="pb-2 text-right font-normal"><T>Cost</T></th><th className="pb-2 text-right font-normal"><T>Hours</T></th></tr>
            </thead>
            <tbody className="tabular">
              {zombies.map((t) => (
                <tr key={t.id} onClick={() => setSel(t.id)} onMouseEnter={() => setSel(t.id)}
                  className={`cursor-pointer border-t border-line ${sel === t.id ? "bg-surface-2" : ""}`}>
                  <td className="py-1.5 pr-2">
                    <div className="truncate">{tr(t.title)}</div>
                    <div className="text-[11px] text-ink-3">{tr(t.type === "Series" ? "Series (one title)" : t.type)} · {tr(t.genre)}</div>
                  </td>
                  <td className="py-1.5 text-right">{usd(t.cost)}</td>
                  <td className={`py-1.5 text-right ${t.hours < 1 ? "text-critical" : "text-ink-2"}`}>{t.hours < 0.05 ? tr("never") : t.hours.toFixed(1)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
