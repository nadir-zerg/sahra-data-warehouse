"use client";
import { T } from "@/components/i18n/Lang";
import { tr } from "@/lib/i18n/runtime";
import { useState } from "react";
import { Loader2, Play, Zap } from "lucide-react";
import type { XrayResult } from "@/lib/warehouse";

type Q = { key: string; question: string };
type Res = { question: string; lesson: string; a: XrayResult; b: XrayResult };

const ms = (v: number) => (v >= 100 ? `${Math.round(v)} ms` : `${v.toFixed(v < 10 ? 2 : 1)} ms`);

export function XRay({ questions }: { questions: Q[] }) {
  const [key, setKey] = useState(questions[0].key);
  const [res, setRes] = useState<Res | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function run(k: string) {
    setKey(k); setBusy(true); setErr(null);
    try {
      const r = await fetch(`/api/xray/${k}`);
      const j = await r.json();
      if (!r.ok) throw new Error(j.error ?? "failed");
      setRes(j);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "failed");
    } finally {
      setBusy(false);
    }
  }

  const max = res ? Math.max(res.a.ms, res.b.ms) : 1;
  return (
    <div>
      <div className="flex flex-wrap gap-2">
        {questions.map((q) => (
          <button key={q.key} onClick={() => run(q.key)} disabled={busy}
            className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-[13px] disabled:opacity-60 ${key === q.key && res ? "border-[var(--series-1)] bg-surface-2 text-ink" : "border-line text-ink-2 hover:text-ink"}`}>
            {busy && key === q.key ? <Loader2 size={14} className="animate-spin" aria-hidden /> : <Play size={13} aria-hidden />}
            {tr(q.question)}
          </button>
        ))}
      </div>
      {err && <p className="mt-3 text-[12.5px] text-critical"><T>Query failed:</T> {err}</p>}
      {!res && !busy && !err && (
        <p className="mt-4 text-[13px] text-ink-3"><T v={{ e: <span className="font-mono">EXPLAIN ANALYZE</span> }}>{"Pick a question. The server runs it twice under {e} against the live warehouse and shows what PostgreSQL actually did."}</T></p>
      )}
      {busy && !res && <p className="mt-4 flex items-center gap-2 text-[13px] text-ink-2"><Loader2 size={14} className="animate-spin" aria-hidden /> <T>Running both plans on the warehouse…</T></p>}
      {res && (
        <div className={`mt-5 ${busy ? "opacity-60" : ""}`}>
          <p className="flex items-start gap-2 text-[14px] leading-relaxed">
            <Zap size={16} className="mt-1 shrink-0 text-amber" aria-hidden />
            <span><b className="font-medium text-amber">{tr("{n}× faster.", { n: Math.round(res.b.ms / Math.max(res.a.ms, 0.01)).toLocaleString("en-US") })}</b> <span className="text-ink-2">{tr(res.lesson)}</span></span>
          </p>
          <div className="mt-4 grid gap-4 lg:grid-cols-2">
            {[res.a, res.b].map((r, i) => (
              <div key={tr(r.label)} className="min-w-0 rounded-xl bg-bg p-4">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-[13px] font-medium">{tr(r.label)}</span>
                  <b className="text-[20px] font-medium tabular">{ms(r.ms)}</b>
                </div>
                <div className="mt-2 h-[8px] rounded-r-[4px]" style={{ width: `${Math.max(0.6, (r.ms / max) * 100)}%`, background: i === 0 ? "var(--series-3)" : "var(--series-5)" }} />
                <pre className="mt-3 whitespace-pre-wrap break-words font-mono text-[11px] leading-relaxed text-ink-2">{r.sql}</pre>
                <dl className="mt-3 grid grid-cols-3 gap-2 text-[11.5px]">
                  <div><dt className="text-ink-3"><T>Rows out</T></dt><dd className="tabular">{r.rows.toLocaleString("en-US")}</dd></div>
                  <div><dt className="text-ink-3">8 kB pages</dt><dd className="tabular">{r.buffers.toLocaleString("en-US")}</dd></div>
                  <div><dt className="text-ink-3"><T>Partitions</T></dt><dd className="tabular">{r.partitions ? `${r.partitions} of 44` : "none"}</dd></div>
                </dl>
                <details className="mt-3">
                  <summary className="cursor-pointer text-[11.5px] text-ink-3 hover:text-ink">Plan ({r.nodes.length} nodes)</summary>
                  <ul className="mt-2 max-h-[220px] space-y-0.5 overflow-y-auto font-mono text-[11px]">
                    {r.nodes.filter((nd, j, all) => !(nd.rel?.startsWith("fact_viewing_") && all.slice(0, j).filter((x) => x.rel?.startsWith("fact_viewing_")).length >= 2)).map((nd, j) => (
                      <li key={j} className="flex gap-2" style={{ paddingLeft: nd.depth * 12 }}>
                        <span className="text-ink">{nd.type}</span>
                        {nd.rel && <span className="text-ink-3">{nd.rel}</span>}
                        <span className="ml-auto shrink-0 tabular text-ink-3">{tr("{n} rows", { n: nd.rows.toLocaleString("en-US") })}</span>
                      </li>
                    ))}
                    {r.partitions > 2 && <li className="text-ink-3" style={{ paddingLeft: 24 }}>… and {r.partitions - 2} more partition scans</li>}
                  </ul>
                </details>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
