"use client";
import { T } from "@/components/i18n/Lang";
import { tr } from "@/lib/i18n/runtime";
import { useState } from "react";
import type { Measure, Rel } from "@/lib/warehouse";
import { useWidth } from "@/components/useWidth";

type Node = { id: string; x: number; y: number; label: string };

const FACTS: (Node & { type: string; grain: string; dims: string[]; roles?: string })[] = [
  { id: "fact_viewing", x: 500, y: 300, label: "fact_viewing", type: "Transaction", grain: "One playback session",
    dims: ["dim_date", "dim_hour", "dim_customer", "dim_content", "dim_device", "dim_geography", "dim_server", "dim_plan", "dim_error"] },
  { id: "fact_payment", x: 210, y: 430, label: "fact_payment", type: "Transaction", grain: "One payment attempt",
    dims: ["dim_date", "dim_customer", "dim_plan", "dim_geography", "dim_payment_method"] },
  { id: "fact_subscription_daily", x: 210, y: 170, label: "fact_subscription_daily", type: "Periodic snapshot", grain: "One day × plan × city",
    dims: ["dim_date", "dim_plan", "dim_geography"] },
  { id: "fact_server_health", x: 790, y: 170, label: "fact_server_health", type: "Periodic snapshot", grain: "One hour × CDN server",
    dims: ["dim_date", "dim_hour", "dim_server"] },
  { id: "fact_incident", x: 790, y: 430, label: "fact_incident", type: "Accumulating snapshot", grain: "One incident, from start to detection to fix",
    dims: ["dim_date", "dim_server", "dim_error"], roles: "dim_date plays three roles here: started, detected and resolved date." },
];

const DIMS: (Node & { hierarchy: string })[] = [
  { id: "dim_plan", x: 330, y: 60, label: "dim_plan", hierarchy: "Plan (Mobile, Basic, Standard, Premium) with price and tier" },
  { id: "dim_date", x: 500, y: 40, label: "dim_date", hierarchy: "Day → month → quarter → year, and day → Hijri month → Hijri year. Flags for Ramadan, Eid, weekend" },
  { id: "dim_hour", x: 670, y: 60, label: "dim_hour", hierarchy: "Hour → part of the day (Iftar, prime time, late night…)" },
  { id: "dim_geography", x: 70, y: 300, label: "dim_geography", hierarchy: "City → country → region (Maghreb, Nile Valley, Levant & Iraq, Arabian Peninsula, Horn & Islands)" },
  { id: "dim_server", x: 930, y: 300, label: "dim_server", hierarchy: "CDN server → city → country" },
  { id: "dim_payment_method", x: 90, y: 560, label: "dim_payment_method", hierarchy: "Method → family (card, wallet, carrier, voucher)" },
  { id: "dim_customer", x: 330, y: 560, label: "dim_customer", hierarchy: "SCD Type 2: a customer who moves city gets a new version with valid_from and valid_to" },
  { id: "dim_content", x: 500, y: 575, label: "dim_content", hierarchy: "Title → genre, type (movie or series), language family, Original or licensed, Ramadan series" },
  { id: "dim_device", x: 670, y: 560, label: "dim_device", hierarchy: "Device type → OS → app version" },
  { id: "dim_error", x: 910, y: 560, label: "dim_error", hierarchy: "Error code → category → severity (key 0 = no error)" },
];

const ADD: Record<string, { color: string; label: string }> = {
  additive: { color: "var(--series-3)", label: "Additive" },
  "semi-additive": { color: "var(--series-1)", label: "Semi-additive" },
  "non-additive": { color: "var(--series-5)", label: "Non-additive" },
};

const n = (v: number) => v.toLocaleString("en-US");
const mb = (b: number) => (b >= 1 << 20 ? `${(b / (1 << 20)).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} kB`);

export function Constellation({ rels, measures }: { rels: Rel[]; measures: Measure[] }) {
  const [sel, setSel] = useState<string>("fact_viewing");
  const [ref, width] = useWidth<HTMLDivElement>(900);
  const rel = Object.fromEntries(rels.filter((r) => r.schema === "dw").map((r) => [r.name, r]));
  const fact = FACTS.find((f) => f.id === sel);
  const dim = DIMS.find((d) => d.id === sel);
  const linked = new Set(fact ? fact.dims : FACTS.filter((f) => f.dims.includes(sel)).map((f) => f.id));
  const on = (id: string) => id === sel || linked.has(id);
  const compact = width < 680;

  return (
    <div className="grid gap-6 2xl:grid-cols-[1.6fr_1fr]">
      <div ref={ref} className="min-w-0">
        {compact ? (
          <div className="space-y-2">
            {FACTS.map((f) => (
              <div key={f.id} className={`rounded-lg border p-3 ${sel === f.id ? "border-[var(--series-1)] bg-surface-2" : "border-line"}`}>
                <button onClick={() => setSel(f.id)} className="w-full text-left">
                  <div className="font-mono text-[12.5px] text-ink">{tr(f.label)}</div>
                  <div className="text-[11.5px] text-ink-3">{tr(f.type)} · {tr("{n} rows", { n: n(rel[f.id]?.rows ?? 0) })}</div>
                </button>
                <div className="mt-2 flex flex-wrap gap-1">
                  {f.dims.map((d) => (
                    <button key={d} onClick={() => setSel(d)}
                      className={`rounded-full border px-2 py-0.5 font-mono text-[10.5px] ${sel === d ? "border-[var(--series-2)] text-ink" : "border-line text-ink-2"}`}>{d.replace("dim_", "")}</button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <svg viewBox="0 0 1000 610" className="w-full" role="img" aria-label="Constellation schema: five fact tables sharing ten dimensions">
            {FACTS.flatMap((f) => f.dims.map((d) => {
              const t = DIMS.find((x) => x.id === d)!;
              const hot = sel === f.id || sel === d;
              return (
                <line key={f.id + d} x1={f.x} y1={f.y} x2={t.x} y2={t.y}
                  stroke={hot ? "var(--series-1)" : "var(--ink-3)"} strokeOpacity={hot ? 0.9 : 0.18} strokeWidth={hot ? 1.6 : 1}
                  strokeDasharray={f.id === "fact_incident" && d === "dim_date" ? "5 4" : undefined} />
              );
            }))}
            {/* solid backings so lines never show through a dimmed node */}
            {DIMS.map((d) => <rect key={"bg" + d.id} x={d.x - 72} y={d.y - 16} width={144} height={32} rx={16} fill="var(--surface)" />)}
            {FACTS.map((f) => <rect key={"bg" + f.id} x={f.x - 105} y={f.y - 28} width={210} height={56} rx={10} fill="var(--surface)" />)}
            {DIMS.map((d) => (
              <g key={d.id} onClick={() => setSel(d.id)} className="cursor-pointer" opacity={on(d.id) ? 1 : 0.45}>
                <rect x={d.x - 72} y={d.y - 16} width={144} height={32} rx={16}
                  fill="var(--surface-2)" stroke={sel === d.id ? "var(--series-2)" : "var(--line)"} strokeWidth={sel === d.id ? 2 : 1} />
                <text x={d.x} y={d.y + 4.5} textAnchor="middle" fontSize={13} fill="var(--ink)" fontFamily="var(--font-jetbrains)">{d.label.replace("dim_", "")}</text>
              </g>
            ))}
            {FACTS.map((f) => (
              <g key={f.id} onClick={() => setSel(f.id)} className="cursor-pointer" opacity={on(f.id) ? 1 : 0.5}>
                <rect x={f.x - 105} y={f.y - 28} width={210} height={56} rx={10}
                  fill="var(--surface)" stroke={sel === f.id ? "var(--series-1)" : "var(--axis)"} strokeWidth={sel === f.id ? 2.5 : 1.5} />
                <text x={f.x} y={f.y - 4} textAnchor="middle" fontSize={13.5} fill="var(--ink)" fontWeight={500} fontFamily="var(--font-jetbrains)">{tr(f.label)}</text>
                <text x={f.x} y={f.y + 15} textAnchor="middle" fontSize={11.5} fill="var(--ink-3)">{tr(f.type)} · {tr("{n} rows", { n: n(rel[f.id]?.rows ?? 0) })}</text>
              </g>
            ))}
          </svg>
        )}
        <p className="mt-2 text-[12px] text-ink-3">
          {tr(compact ? "Tap a fact or a dimension." : "Click a fact or a dimension. Big boxes are facts, pills are dimensions; the dashed line is a role-playing date.")}
        </p>
      </div>

      <div className="min-w-0 rounded-xl bg-bg p-4">
        {fact && (
          <>
            <div className="font-mono text-[14px]">{tr(fact.label)}</div>
            <div className="mt-1 text-[12.5px] text-ink-2">{tr("{t} fact · grain: {g}", { t: tr(fact.type), g: tr(fact.grain) })}</div>
            <div className="mt-1 text-[12px] text-ink-3">{tr("{n} rows · {s} with indexes", { n: n(rel[fact.id]?.rows ?? 0), s: mb(rel[fact.id]?.bytes ?? 0) })}{fact.id === "fact_viewing" ? ` · ${tr("44 monthly partitions")}` : ""}</div>
            {fact.roles && <p className="mt-2 text-[12.5px] text-ink-2">{tr(fact.roles)}</p>}
            <h4 className="mt-4 text-[12px] text-ink-3"><T>Measures</T></h4>
            <ul className="mt-1.5 space-y-1.5">
              {measures.filter((m) => m.fact === fact.id).map((m) => (
                <li key={m.measure} className="flex items-start gap-2 text-[12.5px]">
                  <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full" style={{ background: ADD[m.additivity]?.color }} />
                  <div className="min-w-0">
                    <span className="font-mono text-ink">{m.measure}</span> <span className="text-ink-3">· {tr(ADD[m.additivity]?.label ?? m.additivity)}</span>
                    <div className="text-[11.5px] text-ink-3">{tr(m.description)}</div>
                  </div>
                </li>
              ))}
            </ul>
            <h4 className="mt-4 text-[12px] text-ink-3">{tr("Dimensions ({n})", { n: fact.dims.length })}</h4>
            <div className="mt-1.5 flex flex-wrap gap-1">
              {fact.dims.map((d) => (
                <button key={d} onClick={() => setSel(d)} className="rounded-full border border-line px-2 py-0.5 font-mono text-[11px] text-ink-2 hover:text-ink">{d}</button>
              ))}
            </div>
          </>
        )}
        {dim && (
          <>
            <div className="font-mono text-[14px]">{tr(dim.label)}</div>
            <div className="mt-1 text-[12px] text-ink-3">{tr("{n} rows", { n: n(rel[dim.id]?.rows ?? 0) })}</div>
            <p className="mt-3 text-[13px] leading-relaxed text-ink-2">{dim.hierarchy}</p>
            <h4 className="mt-4 text-[12px] text-ink-3"><T>Used by</T></h4>
            <div className="mt-1.5 flex flex-wrap gap-1">
              {[...linked].map((f) => (
                <button key={f} onClick={() => setSel(f)} className="rounded-full border border-line px-2 py-0.5 font-mono text-[11px] text-ink-2 hover:text-ink">{f}</button>
              ))}
            </div>
            {linked.size > 1 && (
              <p className="mt-3 text-[12.5px] text-ink-2">
                <T v={{ c: <b className="font-medium text-ink"><T>conformed dimension</T></b>, n: linked.size }}>{"A {c}: {n} facts share it, so their numbers can be compared and drilled across on the same rows."}</T>
              </p>
            )}
          </>
        )}
        <div className="mt-5 flex flex-wrap gap-x-3 gap-y-1 border-t border-line pt-3 text-[11px] text-ink-3">
          {Object.values(ADD).map((a) => <span key={tr(a.label)} className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full" style={{ background: a.color }} />{tr(a.label)}</span>)}
        </div>
      </div>
    </div>
  );
}
