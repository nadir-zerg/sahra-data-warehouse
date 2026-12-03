"use client";
import { useRef, useState } from "react";
import { Check, Code2, Copy, X } from "lucide-react";
import { CONCEPTS, type SqlDoc } from "./concepts";

/** Small "SQL" button pinned to the bottom-right of a card. Opens the exact query behind the card. */
export function SqlButton({ doc, tone = "light" }: { doc: SqlDoc; tone?: "light" | "dark" }) {
  const ref = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button
        type="button"
        onClick={() => ref.current?.showModal()}
        aria-label={`Show the SQL behind “${doc.title}”`}
        title="Show the SQL"
        className={`sql-btn absolute bottom-3 right-3 flex h-7 items-center gap-1 rounded-full border px-2.5 font-mono text-[10.5px] font-medium transition-colors ${
          tone === "dark"
            ? "border-white/25 text-side-ink-2 hover:bg-white/10 hover:text-side-ink"
            : "border-line bg-surface text-ink-3 hover:border-accent hover:bg-accent-soft hover:text-ink"
        }`}
      >
        <Code2 size={13} strokeWidth={2} aria-hidden /> SQL
      </button>
      <dialog
        ref={ref}
        onClick={(e) => { if (e.target === ref.current) ref.current?.close(); }}
        className="sql-dialog m-auto max-h-[88dvh] w-[min(760px,calc(100vw-24px))] overflow-hidden rounded-[20px] border border-line bg-surface p-0 text-ink shadow-[0_24px_60px_rgba(31,54,50,0.25)]"
      >
        <div className="flex max-h-[88dvh] flex-col">
          <header className="flex items-start gap-3 border-b border-line px-5 py-4">
            <div className="min-w-0 flex-1">
              <p className="text-[11.5px] text-ink-3">The SQL behind this card · PostgreSQL</p>
              <h2 className="mt-0.5 text-[16px] font-semibold leading-snug">{doc.title}</h2>
            </div>
            <button type="button" onClick={() => ref.current?.close()} aria-label="Close"
              className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-ink-2 hover:bg-surface-2 hover:text-ink">
              <X size={17} />
            </button>
          </header>
          <div className="space-y-4 overflow-y-auto px-5 py-4">
            {doc.concepts && doc.concepts.length > 0 && (
              <ul className="space-y-1.5">
                {doc.concepts.map((c) => (
                  <li key={c} className="flex gap-2 text-[12.5px] leading-snug">
                    <span className="h-fit shrink-0 rounded-full bg-accent-soft px-2 py-0.5 text-[11.5px] font-medium text-ink">{CONCEPTS[c].label}</span>
                    <span className="pt-0.5 text-ink-2">{CONCEPTS[c].text}</span>
                  </li>
                ))}
              </ul>
            )}
            {doc.queries.map((q, i) => <Query key={i} label={q.label} sql={q.sql} />)}
            {doc.note && <p className="text-[12.5px] leading-relaxed text-ink-2"><span className="font-medium text-ink">Then: </span>{doc.note}</p>}
          </div>
        </div>
      </dialog>
    </>
  );
}

function Query({ label, sql }: { label?: string; sql: string }) {
  const [copied, setCopied] = useState(false);
  const text = dedent(sql);
  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <span className="text-[12px] font-medium text-ink-2">{label ?? "Query"}</span>
        <button type="button"
          onClick={() => { navigator.clipboard?.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 1400); }}
          className="flex items-center gap-1 rounded-lg px-2 py-1 text-[11.5px] text-ink-3 hover:bg-surface-2 hover:text-ink">
          {copied ? <Check size={13} /> : <Copy size={13} />} {copied ? "Copied" : "Copy"}
        </button>
      </div>
      <pre className="overflow-x-auto rounded-xl bg-surface-2 p-3.5 font-mono text-[12px] leading-[1.6] text-ink"><code>{highlight(text)}</code></pre>
    </div>
  );
}

function dedent(s: string) {
  const lines = s.replace(/^\n+|\s+$/g, "").split("\n");
  const pad = Math.min(...lines.filter((l) => l.trim()).map((l) => l.match(/^ */)![0].length));
  return lines.map((l) => l.slice(pad)).join("\n");
}

const KW = new Set(("select from where group by order having limit offset join left right inner outer full cross on using as and or not in is null " +
  "with case when then else end distinct union all exists between like filter over partition rows range desc asc nulls last first " +
  "rollup cube grouping sets lateral explain analyze buffers format json interval date timestamp true false within").split(" "));

function highlight(sql: string) {
  const out: React.ReactNode[] = [];
  const re = /(--[^\n]*)|('(?:[^']|'')*')|(\b[A-Za-z_][A-Za-z0-9_]*\b)|(\$\d+)/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let k = 0;
  while ((m = re.exec(sql))) {
    if (m.index > last) out.push(sql.slice(last, m.index));
    if (m[1]) out.push(<span key={k++} className="italic text-ink-3">{m[1]}</span>);
    else if (m[2]) out.push(<span key={k++} className="text-[#0a6359]">{m[2]}</span>);
    else if (m[4]) out.push(<span key={k++} className="text-[#6d5bf5]">{m[4]}</span>);
    else if (KW.has(m[3].toLowerCase())) out.push(<span key={k++} className="font-medium text-[#0b7a43]">{m[3]}</span>);
    else if (/^(dw|mart|etl|staging)$/.test(m[3])) out.push(<span key={k++} className="text-[#0a6359]">{m[3]}</span>);
    else out.push(m[3]);
    last = re.lastIndex;
  }
  out.push(sql.slice(last));
  return out;
}
