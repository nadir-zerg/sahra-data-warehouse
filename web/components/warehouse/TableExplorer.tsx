"use client";
import { useEffect, useRef, useState } from "react";
import { ChevronFirst, ChevronLast, ChevronLeft, ChevronRight, Download, Loader2 } from "lucide-react";
import { T, useT } from "@/components/i18n/Lang";
import type { Kind, Page } from "@/lib/tables";

export type ExplorerTable = { name: string; kind: Kind; about: string; rows: number; bytes: number; byDay: boolean; order: string;
  columns: { name: string; type: string }[]; months: string[] };

const PAGE = 100;
const n = (v: number) => v.toLocaleString("en-US");
const size = (b: number) => (b >= 1 << 20 ? `${(b / (1 << 20)).toFixed(0)} MB` : `${Math.max(1, Math.round(b / 1024))} kB`);
const GROUPS: { kind: Kind; label: string }[] = [
  { kind: "fact", label: "Facts" },
  { kind: "dimension", label: "Dimensions" },
  { kind: "catalog", label: "Catalogue" },
  { kind: "mart", label: "Marts (materialized views)" },
];

/** Pick any table and read it from its first row to its last: every column, exactly as stored. */
export function TableExplorer({ tables }: { tables: ExplorerTable[] }) {
  const t = useT();
  const [name, setName] = useState(tables[0].name);
  const [req, setReq] = useState<{ from?: number; date?: string }>({ from: 0 });
  const [data, setData] = useState<Page | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [row, setRow] = useState("");
  const [date, setDate] = useState("");
  const tb = tables.find((x) => x.name === name)!;
  const [month, setMonth] = useState(tb.months[0] ?? "");
  const top = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let live = true;
    setLoading(true);
    setError(false);
    const qs = req.date ? `date=${req.date}` : `from=${req.from ?? 0}`;
    fetch(`/api/tables?t=${encodeURIComponent(name)}&${qs}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
      .then((j: Page) => { if (live) setData(j); })
      .catch(() => { if (live) setError(true); })
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [name, req]);

  const shown = data && data.table === name ? data : null;
  const total = shown?.total ?? tb.rows;
  const from = shown?.from ?? 0;
  const lastFrom = Math.max(0, Math.ceil(total / PAGE) - 1) * PAGE;
  // pages stay aligned on 100 (rows 1-100, 101-200 ...), except after a jump to a row or a date
  const go = (f: number) => setReq({ from: Math.max(0, Math.min(f, lastFrom)) });
  const pick = (x: ExplorerTable) => { setName(x.name); setReq({ from: 0 }); setMonth(x.months[0] ?? ""); setRow(""); setDate(""); };
  const btn = "grid h-8 w-8 place-items-center rounded-full border border-line bg-surface hover:border-accent disabled:opacity-40";

  return (
    <div className="min-w-0" ref={top}>
      {/* every table of the warehouse, grouped by role */}
      <div className="grid gap-3 lg:grid-cols-2">
        {GROUPS.map((g) => (
          <div key={g.kind}>
            <div className="mb-1.5 text-[12px] text-ink-3"><T>{g.label}</T></div>
            <div className="flex flex-wrap gap-1.5">
              {tables.filter((x) => x.kind === g.kind).map((x) => {
                const on = x.name === name;
                return (
                  <button key={x.name} type="button" onClick={() => pick(x)} aria-pressed={on}
                    className={`rounded-full border px-3 py-1.5 text-left text-[12px] transition-colors ${
                      on ? "border-transparent bg-side text-white" : "border-line bg-surface hover:border-accent hover:bg-accent-soft"}`}>
                    <span className="font-mono">{x.name.split(".")[1]}</span>
                    <span className={`ml-1.5 tabular ${on ? "text-white/70" : "text-ink-3"}`}>{n(x.rows)}</span>
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>

      {/* the chosen table */}
      <div className="mt-5 flex flex-wrap items-end justify-between gap-3 border-t border-line pt-4">
        <div className="min-w-0">
          <div className="font-mono text-[17px] font-semibold text-ink">{tb.name}</div>
          <div className="mt-0.5 text-[12.5px] text-ink-2">
            <T>{tb.about}</T> ·{" "}
            <T v={{ r: <b className="font-semibold text-ink tabular">{n(tb.rows)}</b>, c: tb.columns.length, s: size(tb.bytes) }}>{"{r} rows · {c} columns · {s} on disk"}</T>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-[12.5px]">
          {tb.byDay ? (
            <>
              <label className="sr-only" htmlFor="csv-month"><T>Month to download</T></label>
              <select id="csv-month" value={month} onChange={(e) => setMonth(e.target.value)}
                className="h-8 rounded-full border border-line bg-surface px-3 font-mono tabular">
                {tb.months.map((m) => <option key={m} value={m}>{m}</option>)}
              </select>
              <a href={`/api/tables/csv?t=${encodeURIComponent(tb.name)}&month=${month}`} download
                className="inline-flex h-8 items-center gap-1.5 rounded-full bg-side px-3 font-medium text-white hover:bg-side-2">
                <Download size={14} className="text-accent" aria-hidden /><T>Download the month (CSV)</T>
              </a>
            </>
          ) : (
            <a href={`/api/tables/csv?t=${encodeURIComponent(tb.name)}`} download
              className="inline-flex h-8 items-center gap-1.5 rounded-full bg-side px-3 font-medium text-white hover:bg-side-2">
              <Download size={14} className="text-accent" aria-hidden /><T>Download the whole table (CSV)</T>
            </a>
          )}
        </div>
      </div>

      {/* navigation: by row number, and by date for the facts read day by day */}
      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-[12.5px] text-ink-2">
        <form className="flex items-center gap-2" onSubmit={(e) => { e.preventDefault(); const r = Number(row.replace(/[^\d]/g, "")); if (r > 0) setReq({ from: Math.min(r, total) - 1 }); }}>
          <label htmlFor="go-row"><T>Go to row</T></label>
          <input id="go-row" inputMode="numeric" value={row} onChange={(e) => setRow(e.target.value)} placeholder={`1 – ${n(total)}`}
            className="h-8 w-36 rounded-full border border-line bg-surface px-3 font-mono tabular" />
          <button type="submit" className="h-8 rounded-full border border-line bg-surface px-3 hover:border-accent"><T>Go</T></button>
        </form>
        {tb.byDay && (
          <form className="flex items-center gap-2" onSubmit={(e) => { e.preventDefault(); if (date) setReq({ date }); }}>
            <label htmlFor="go-date"><T>Go to date</T></label>
            <input id="go-date" type="date" value={date} onChange={(e) => setDate(e.target.value)}
              className="h-8 rounded-full border border-line bg-surface px-3 font-mono tabular" />
            <button type="submit" className="h-8 rounded-full border border-line bg-surface px-3 hover:border-accent"><T>Go</T></button>
          </form>
        )}
        {tb.byDay && shown?.date && (
          <span className="text-ink-3">
            <T v={{ d: <span className="font-mono text-ink-2">{shown.date}</span>, o: <span className="font-mono">{tb.order}</span> }}>{"This page starts on {d}. Rows are read day by day (date_key), then ordered by {o}."}</T>
          </span>
        )}
      </div>

      <div className="mt-3 max-h-[640px] overflow-auto rounded-2xl border border-line bg-surface">
        <table className="w-max min-w-full border-collapse text-[12px]">
          <thead className="sticky top-0 z-10 bg-bg text-left text-[11px] text-ink-3">
            <tr>
              <th className="sticky left-0 z-20 border-b border-r border-line bg-bg px-3 py-2 text-right font-medium">#</th>
              {tb.columns.map((c) => (
                <th key={c.name} className="whitespace-nowrap border-b border-line px-3 py-1.5 align-bottom font-medium">
                  <span className="block font-mono text-ink">{c.name}</span>
                  <span className="block font-mono text-[10px] font-normal">{c.type}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody className={loading ? "opacity-50" : ""}>
            {error && (
              <tr><td colSpan={tb.columns.length + 1} className="px-3 py-6 text-center text-ink-2"><T>The rows could not be read. Try again in a moment.</T></td></tr>
            )}
            {!error && shown?.rows.map((r, i) => (
              <tr key={from + i} className="border-b border-line/70 last:border-0 hover:bg-accent-soft/40">
                <td className="sticky left-0 border-r border-line bg-surface px-3 py-1.5 text-right font-mono tabular text-ink-3">{n(from + i + 1)}</td>
                {r.map((v, j) => (
                  <td key={j} dir="auto" title={v ?? "NULL"}
                    className={`max-w-[260px] truncate whitespace-nowrap px-3 py-1.5 font-mono tabular ${v === null ? "text-ink-3/70" : ""}`}>
                    {v ?? "NULL"}
                  </td>
                ))}
              </tr>
            ))}
            {!error && !shown && (
              <tr><td colSpan={tb.columns.length + 1} className="px-3 py-10 text-center text-ink-2">
                <Loader2 size={16} className="mr-2 inline animate-spin" aria-hidden /><T>Reading the rows…</T>
              </td></tr>
            )}
          </tbody>
        </table>
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-[12.5px] text-ink-2">
        <span className="tabular">
          <T v={{ a: n(Math.min(total, from + 1)), b: n(Math.min(total, from + (shown?.rows.length ?? PAGE))), t: <b className="font-semibold text-ink">{n(total)}</b> }}>{"Rows {a}–{b} of {t}"}</T>
        </span>
        <div className="flex items-center gap-2">
          <button type="button" className={btn} disabled={from === 0 || loading} onClick={() => go(0)} aria-label={t("First page")}><ChevronFirst size={15} aria-hidden /></button>
          <button type="button" className={btn} disabled={from === 0 || loading} onClick={() => go(from - PAGE)} aria-label={t("Previous page")}><ChevronLeft size={15} aria-hidden /></button>
          <span className="tabular"><T v={{ p: n(Math.floor(from / PAGE) + 1), n: n(Math.max(1, Math.ceil(total / PAGE))) }}>{"Page {p} of {n}"}</T></span>
          <button type="button" className={btn} disabled={from + PAGE >= total || loading} onClick={() => go(from + PAGE)} aria-label={t("Next page")}><ChevronRight size={15} aria-hidden /></button>
          <button type="button" className={btn} disabled={from + PAGE >= total || loading} onClick={() => go(lastFrom)} aria-label={t("Last page")}><ChevronLast size={15} aria-hidden /></button>
        </div>
      </div>
    </div>
  );
}
