"use client";
import { useMemo, useState } from "react";
import type { RejectReason, Spelling } from "@/lib/warehouse";

const n = (v: number) => v.toLocaleString("en-US");
// which field of the raw row made the ETL reject it
const CULPRIT: Record<string, string> = {
  "duplicate row": "session_id", "negative watch time": "watch_seconds", "watch time over 12 hours": "watch_seconds",
};
const culprit = (reason: string) => CULPRIT[reason] ?? (reason.includes("content_id") ? "content_id" : "");

export function DataQuality({ spellings, rejects, read, names }: {
  spellings: Spelling[]; rejects: RejectReason[]; read: number; names: Record<string, string>;
}) {
  const [reason, setReason] = useState(rejects[0]?.reason ?? "");
  const groups = useMemo(() => {
    const m = new Map<string, Spelling[]>();
    for (const s of spellings) { const k = s.code ?? "??"; m.set(k, [...(m.get(k) ?? []), s]); }
    return [...m.entries()].map(([code, list]) => ({ code, list: list.sort((a, b) => b.n - a.n) }))
      .sort((a, b) => b.list.length - a.list.length || b.list[0].n - a.list[0].n);
  }, [spellings]);
  const totalRej = rejects.reduce((s, r) => s + r.n, 0);
  const maxRej = Math.max(1, ...rejects.map((r) => r.n));
  const sel = rejects.find((r) => r.reason === reason);
  const field = culprit(reason);

  return (
    <div className="grid gap-8 xl:grid-cols-2">
      <div className="min-w-0">
        <h3 className="text-[14px] font-medium">{spellings.length} ways to write {groups.filter((g) => g.code !== "??").length} countries</h3>
        <p className="mt-1 text-[12.5px] leading-relaxed text-ink-2">
          The CRM lets people type their country. The ETL maps each spelling (English, French, Arabic, codes, capitals) to one ISO code through{" "}
          <span className="font-mono">etl.country_alias</span>, so every customer lands in the right row of <span className="font-mono">dim_geography</span>.
        </p>
        <ul className="mt-3 space-y-2">
          {groups.filter((g) => g.list.length > 1).slice(0, 8).map((g) => (
            <li key={g.code} className="grid grid-cols-[88px_1fr] items-start gap-2 text-[12px]">
              <span className="pt-0.5 text-ink-2">{names[g.code] ?? g.code} <span className="font-mono text-ink-3">{g.code}</span></span>
              <span className="flex flex-wrap gap-1">
                {g.list.map((s) => (
                  <span key={s.raw} className="rounded-md border border-line bg-bg px-1.5 py-0.5" title={`${n(s.n)} customers`}>
                    <span dir="auto">{s.raw}</span> <span className="tabular text-ink-3">{n(s.n)}</span>
                  </span>
                ))}
              </span>
            </li>
          ))}
        </ul>
        <p className="mt-2 text-[11.5px] text-ink-3">Countries with a single clean spelling are not shown.</p>
      </div>

      <div className="min-w-0">
        <h3 className="text-[14px] font-medium">Rows the ETL refused</h3>
        <p className="mt-1 text-[12.5px] leading-relaxed text-ink-2">
          <b className="font-medium text-ink">{n(totalRej)}</b> of {n(read)} playback rows ({((totalRej / read) * 100).toFixed(2)}%) were kept out of{" "}
          <span className="font-mono">fact_viewing</span> and stored, untouched, in <span className="font-mono">etl.rejects</span> with the reason. Click a reason.
        </p>
        <ul className="mt-3 space-y-2">
          {rejects.map((r) => (
            <li key={r.reason}>
              <button onClick={() => setReason(r.reason)}
                className={`w-full rounded-md px-1.5 py-1 text-left text-[12.5px] ${reason === r.reason ? "bg-surface-2" : "hover:bg-surface-2/60"}`}>
                <span className="flex justify-between gap-2"><span>{r.reason}</span><b className="font-medium tabular">{n(r.n)}</b></span>
                <span className="mt-1 block h-[8px] rounded-r-[4px] bg-[var(--series-5)]" style={{ width: `${(r.n / maxRej) * 100}%` }} />
              </button>
            </li>
          ))}
        </ul>
        {sel && (
          <div className="mt-4">
            <div className="text-[11.5px] text-ink-3">First rejected row for “{sel.reason}”, as it arrived in <span className="font-mono">staging.{sel.source}</span></div>
            <pre className="mt-1.5 overflow-x-auto rounded-lg bg-bg p-3 font-mono text-[11.5px] leading-relaxed">
              {"{\n"}
              {Object.entries(sel.sample).map(([k, v], i, a) => (
                <span key={k} className={k === field ? "text-critical" : "text-ink-2"}>
                  {"  "}<span className={k === field ? "" : "text-ink-3"}>&quot;{k}&quot;</span>: {JSON.stringify(v)}{i < a.length - 1 ? "," : ""}{"\n"}
                </span>
              ))}
              {"}"}
            </pre>
          </div>
        )}
      </div>
    </div>
  );
}
