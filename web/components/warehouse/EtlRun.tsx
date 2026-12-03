"use client";
import { tr } from "@/lib/i18n/runtime";
import { T } from "@/components/i18n/Lang";
import { useState } from "react";
import { CheckCircle2, CircleSlash } from "lucide-react";
import type { Run, Step } from "@/lib/warehouse";

const n = (v: number | null) => (v == null ? "–" : v.toLocaleString("en-US"));
const dur = (ms: number) => (ms >= 60000 ? `${Math.floor(ms / 60000)}m ${Math.round((ms % 60000) / 1000)}s` : ms >= 1000 ? `${(ms / 1000).toFixed(1)}s` : `${ms} ms`);

export function EtlRun({ runs, steps }: { runs: Run[]; steps: Step[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const total = Math.max(...steps.map((s) => s.startMs + s.ms), 1);
  const last = [...runs].reverse().find((r) => r.status === "SUCCESS");
  const h = hover != null ? steps[hover] : null;

  return (
    <div className="grid gap-6 xl:grid-cols-[1fr_260px]">
      <div className="min-w-0">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="text-[14px] font-medium">{tr("Run #{i} · {t} load · {d}", { i: last?.id ?? "", t: last?.type ?? "", d: dur((last?.seconds ?? 0) * 1000) })}</h3>
          <span className="text-[12px] text-ink-3"><T v={{ c: <span className="font-mono">CALL etl.run_full_load()</span> }}>{"Each bar is one step of {c}, placed on the run's clock"}</T></span>
        </div>
        <ul className="mt-3 space-y-[3px]" onMouseLeave={() => setHover(null)}>
          {steps.map((s, i) => (
            <li key={s.step} onMouseEnter={() => setHover(i)} onClick={() => setHover(i)}
              className={`grid cursor-default grid-cols-[minmax(110px,200px)_1fr] items-center gap-3 rounded px-1 py-[3px] ${hover === i ? "bg-surface-2" : ""}`}>
              <span className="truncate font-mono text-[11.5px] text-ink-2">{s.step}</span>
              <span className="relative h-[12px]">
                <span className="absolute inset-y-0 rounded-[3px]"
                  style={{ left: `${(s.startMs / total) * 100}%`, width: `max(3px, ${(s.ms / total) * 100}%)`, background: s.rejected ? "var(--series-5)" : "var(--series-2)" }} />
              </span>
            </li>
          ))}
        </ul>
        <div className="mt-1 grid grid-cols-[minmax(110px,200px)_1fr] gap-3 px-1 text-[10.5px] text-ink-3 tabular">
          <span />
          <span className="flex justify-between"><span>0s</span><span>{dur(total / 2)}</span><span>{dur(total)}</span></span>
        </div>
        <div className="mt-3 min-h-[44px] rounded-lg bg-bg px-3 py-2 text-[12.5px]">
          {h ? (
            <div className="flex flex-wrap gap-x-4 gap-y-1">
              <b className="font-mono font-medium">{h.step}</b>
              <span className="text-ink-2">read <b className="font-medium tabular text-ink">{n(h.read)}</b></span>
              <span className="text-ink-2">loaded <b className="font-medium tabular text-ink">{n(h.loaded)}</b></span>
              <span className="text-ink-2">rejected <b className={`font-medium tabular ${h.rejected ? "text-critical" : "text-ink"}`}>{n(h.rejected)}</b></span>
              <span className="text-ink-2">took <b className="font-medium tabular text-ink">{dur(h.ms)}</b></span>
            </div>
          ) : (
            <span className="text-ink-3"><T v={{ e: <span className="font-mono">etl.rejects</span> }}>{"Hover a step for its row counts. Pink steps rejected rows into {e}."}</T></span>
          )}
        </div>
      </div>
      <div>
        <h3 className="text-[14px] font-medium"><T>Load history</T></h3>
        <ul className="mt-2 space-y-2 text-[12.5px]">
          {[...runs].reverse().map((r) => (
            <li key={r.id} className="flex items-center gap-2">
              {r.status === "SUCCESS" ? <CheckCircle2 size={14} className="text-good" aria-hidden /> : <CircleSlash size={14} className="text-ink-3" aria-hidden />}
              <span className="font-mono">#{r.id}</span>
              <span className="text-ink-2">{r.type}</span>
              <span className={r.status === "SUCCESS" ? "text-good" : "text-ink-3"}>{tr(r.status === "SUCCESS" ? "success" : "stopped")}</span>
              <span className="ml-auto tabular text-ink-3">{r.seconds != null ? dur(r.seconds * 1000) : "–"}</span>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-[11.5px] leading-relaxed text-ink-3">
          <T v={{ r: <span className="font-mono">etl.load_run</span>, l: <span className="font-mono">etl.load_log</span> }}>{"Every run gets a row in {r} and one log row per step in {l}. Stopped runs were interrupted during development and never finished."}</T>
        </p>
      </div>
    </div>
  );
}
