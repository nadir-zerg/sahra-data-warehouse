"use client";
import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, Loader2 } from "lucide-react";
import { T } from "@/components/i18n/Lang";
import type { Day, FactRow } from "@/lib/rows";

const n = (v: number) => v.toLocaleString("en-US");
const PAGE = 50;
const shortDate = (iso: string) => new Date(iso + "T00:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
const when = (ts: string | null) => (ts ? ts + " UTC" : "");

/** Pick a day, read its rows of dw.fact_viewing exactly as stored: keys and measures, with names beside the keys. */
export function FactBrowser({ days }: { days: Day[] }) {
  const [day, setDay] = useState(days[0]?.dateKey ?? 0);
  const [page, setPage] = useState(0);
  const [data, setData] = useState<{ total: number; rows: FactRow[] } | null>(null);
  const [error, setError] = useState(false);
  const [loading, setLoading] = useState(true);
  const sel = days.find((d) => d.dateKey === day);

  useEffect(() => {
    let live = true;
    setLoading(true);
    setError(false);
    fetch(`/api/rows?day=${day}&page=${page}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
      .then((j) => { if (live) setData(j); })
      .catch(() => { if (live) setError(true); })
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [day, page]);

  const total = data?.total ?? sel?.rows ?? 0;
  const pages = Math.max(1, Math.ceil(total / PAGE));

  return (
    <div className="min-w-0">
      {/* the days, newest first; days brought by the daily load are marked */}
      <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-2" role="tablist" aria-label="Days">
        {days.map((d) => {
          const on = d.dateKey === day;
          const isNew = d.runType === "INCREMENTAL";
          return (
            <button key={d.dateKey} role="tab" aria-selected={on} type="button"
              onClick={() => { setDay(d.dateKey); setPage(0); }}
              className={`shrink-0 rounded-2xl border px-3 py-2 text-left transition-colors ${
                on ? "border-transparent bg-side text-white" : "border-line bg-surface hover:border-accent hover:bg-accent-soft"}`}>
              <span className="flex items-center gap-1.5 text-[12.5px] font-medium">
                {shortDate(d.date)}
                {isNew && <span className={`rounded-full px-1.5 py-px text-[10px] font-semibold ${on ? "bg-accent text-side" : "bg-accent-soft text-good"}`}><T>new</T></span>}
              </span>
              <span className={`mt-0.5 block text-[11px] tabular ${on ? "text-white/75" : "text-ink-3"}`}>
                <T v={{ n: n(d.rows) }}>{"{n} rows"}</T>
              </span>
            </button>
          );
        })}
      </div>

      {sel && (
        <p className="mt-2 text-[12.5px] leading-relaxed text-ink-2">
          {sel.runType === "INCREMENTAL" ? (
            <T v={{ d: <b className="font-semibold text-ink">{sel.dayName} {sel.date}</b>, r: <span className="font-mono">#{sel.run}</span>, t: when(sel.loadedAt) }}>
              {"{d}: loaded by the daily incremental run {r}, finished {t}. Every row below arrived with that run."}
            </T>
          ) : (
            <T v={{ d: <b className="font-semibold text-ink">{sel.dayName} {sel.date}</b>, r: <span className="font-mono">#{sel.run}</span> }}>
              {"{d}: part of the initial full load (run {r})."}
            </T>
          )}{" "}
          <span className="text-ink-3"><T>date_key is the viewer&apos;s local date; started_at_utc is UTC.</T></span>
        </p>
      )}

      <div className="mt-3 overflow-x-auto rounded-2xl border border-line bg-surface">
        <table className="w-full min-w-[1280px] border-collapse text-[12px]">
          <thead className="bg-bg text-left text-[11px] text-ink-3">
            <tr>
              {["date_key", "hour_key", "session_id", "started_at_utc", "customer_key", "content_key", "device_key", "server_key",
                "plan_key", "error_key", "watch_minutes", "is_completed", "startup_ms", "rebuffer_s", "bitrate_kbps"].map((h) => (
                <th key={h} className="whitespace-nowrap border-b border-line px-3 py-2 font-mono font-medium">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody className={loading ? "opacity-50" : ""}>
            {error && (
              <tr><td colSpan={15} className="px-3 py-6 text-center text-ink-2"><T>The rows could not be read. Try again in a moment.</T></td></tr>
            )}
            {!error && data?.rows.map((r) => (
              <tr key={r.session_id} className="border-b border-line/70 last:border-0 hover:bg-accent-soft/40">
                <td className="px-3 py-1.5 font-mono tabular">{r.date_key}</td>
                <td className="px-3 py-1.5 font-mono tabular">{r.hour_key}</td>
                <td className="px-3 py-1.5 font-mono tabular text-ink-2">{r.session_id}</td>
                <td className="whitespace-nowrap px-3 py-1.5 font-mono tabular text-ink-2">{r.started_at_utc}</td>
                <Key k={r.customer_key} name={`#${r.customer_id} · ${r.city}, ${r.country}`} />
                <Key k={r.content_key} name={r.title + (r.episode_no ? ` · ep ${r.episode_no}` : "")} wide />
                <Key k={r.device_key} name={r.device} />
                <Key k={r.server_key} name={r.server_id} />
                <Key k={r.plan_key} name={r.plan} />
                <td className="whitespace-nowrap px-3 py-1.5">
                  <span className="font-mono tabular">{r.error_key}</span>
                  {r.error_key !== 0 && <span className="ml-1.5 rounded bg-[#ffe4da] px-1 py-px font-mono text-[10.5px] text-critical">{r.error_code}</span>}
                </td>
                <td className="px-3 py-1.5 text-right font-mono tabular">{r.watch_minutes.toFixed(2)}<span className="text-ink-3"> / {r.content_minutes}</span></td>
                <td className="px-3 py-1.5 font-mono">{r.is_completed ? <span className="text-good">true</span> : <span className="text-ink-3">false</span>}</td>
                <td className="px-3 py-1.5 text-right font-mono tabular">{r.startup_ms ?? "∅"}</td>
                <td className="px-3 py-1.5 text-right font-mono tabular">{r.rebuffer_seconds ?? "∅"}</td>
                <td className="px-3 py-1.5 text-right font-mono tabular">{r.avg_bitrate_kbps ?? "∅"}</td>
              </tr>
            ))}
            {!error && !data && (
              <tr><td colSpan={15} className="px-3 py-10 text-center text-ink-2">
                <Loader2 size={16} className="mr-2 inline animate-spin" aria-hidden /><T>Reading the rows…</T>
              </td></tr>
            )}
          </tbody>
        </table>
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-[12.5px] text-ink-2">
        <span className="tabular">
          <T v={{ a: n(Math.min(total, page * PAGE + 1)), b: n(Math.min(total, (page + 1) * PAGE)), t: n(total) }}>{"Rows {a}–{b} of {t}, ordered by local hour"}</T>
        </span>
        <div className="flex items-center gap-2">
          <button type="button" disabled={page === 0 || loading} onClick={() => setPage(page - 1)} aria-label="Previous page"
            className="grid h-8 w-8 place-items-center rounded-full border border-line bg-surface hover:border-accent disabled:opacity-40"><ChevronLeft size={15} aria-hidden /></button>
          <span className="tabular"><T v={{ p: page + 1, n: pages }}>{"Page {p} of {n}"}</T></span>
          <button type="button" disabled={page + 1 >= pages || loading} onClick={() => setPage(page + 1)} aria-label="Next page"
            className="grid h-8 w-8 place-items-center rounded-full border border-line bg-surface hover:border-accent disabled:opacity-40"><ChevronRight size={15} aria-hidden /></button>
        </div>
      </div>
    </div>
  );
}

/** A surrogate key as stored, with the dimension member it points to. */
function Key({ k, name, wide = false }: { k: number; name: string; wide?: boolean }) {
  return (
    <td className="px-3 py-1.5">
      <span className="font-mono tabular">{k}</span>
      <span className={`ml-1.5 inline-block truncate align-bottom text-ink-3 ${wide ? "max-w-[200px]" : "max-w-[150px]"}`} dir="auto" title={name}>{name}</span>
    </td>
  );
}
