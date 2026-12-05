"use client";
import { useEffect, useRef, useState } from "react";
import { ArrowUp, ChevronDown, ShieldCheck, Sparkles, TriangleAlert } from "lucide-react";
import type { AskResult } from "@/lib/ask";
import { AnswerChart, fmt } from "./AnswerChart";

type Msg = { id: number; q: string; res?: AskResult; error?: string };

const SUGGESTIONS = [
  "Which 5 countries watched the most hours last month?",
  "How did monthly revenue change over the last 12 months?",
  "Which genres have the best completion rate?",
  "Compare churn during Ramadan with the rest of the year",
  "ما هي أكثر 10 أعمال مشاهدة في رمضان؟",
  "كم عدد المشتركين النشطين في كل منطقة؟",
  "ما هي طريقة الدفع التي تفشل أكثر في المغرب العربي؟",
];

const STEPS = ["Reading the semantic layer…", "Writing the SQL…", "Running it on the warehouse…"];

export function AskChat() {
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState(0);
  const endRef = useRef<HTMLDivElement>(null);
  const nextId = useRef(1);

  useEffect(() => {
    if (!busy) return;
    const t = setInterval(() => setStep((s) => Math.min(s + 1, STEPS.length - 1)), 1600);
    return () => clearInterval(t);
  }, [busy]);
  useEffect(() => {
    if (msgs.length) endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [msgs, busy]);

  async function send(q: string) {
    q = q.trim();
    if (!q || busy) return;
    const id = nextId.current++;
    const history = msgs.filter((m) => m.res).map((m) => ({ q: m.q, sql: m.res!.sql, answer: m.res!.answer }));
    setMsgs((m) => [...m, { id, q }]);
    setText("");
    setStep(0);
    setBusy(true);
    try {
      // the table first; the one-line explanation follows in its own request
      const r = await fetch("/api/ask", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ question: q, history, explain: false }) });
      const j = await r.json();
      setMsgs((m) => m.map((x) => (x.id === id ? (r.ok ? { ...x, res: j } : { ...x, error: j.error ?? "Something went wrong." }) : x)));
      if (r.ok && j.kind === "answer" && !j.answer) explainLater(id, q, j);
    } catch {
      setMsgs((m) => m.map((x) => (x.id === id ? { ...x, error: "Could not reach the server." } : x)));
    } finally {
      setBusy(false);
    }
  }

  async function explainLater(id: number, q: string, res: AskResult) {
    const set = (answer: string, ms: number, model?: string) =>
      setMsgs((m) => m.map((x) => (x.id === id && x.res ? { ...x, res: { ...x.res, answer, timings: { ...x.res.timings, answerMs: ms },
        model: model && model !== "none" && model !== x.res.model ? `${x.res.model} + ${model}` : x.res.model } } : x)));
    try {
      const r = await fetch("/api/ask/explain", { method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ question: q, rows: (res.rows ?? []).slice(0, 30), cut: (res.rowCount ?? 0) >= 500 }) });
      const j = await r.json();
      set(r.ok ? j.answer : `${res.rowCount ?? 0} rows from the warehouse.`, j.ms ?? 0, j.model);
    } catch {
      set(`${res.rowCount ?? 0} rows from the warehouse.`, 0);
    }
  }

  return (
    <div className="flex min-h-[60vh] flex-col">
      {msgs.length === 0 && (
        <div className="rise">
          <p className="mb-3 text-[13px] text-ink-2">Try one of these, in English or Arabic:</p>
          <div className="flex flex-wrap gap-2">
            {SUGGESTIONS.map((s) => (
              <button key={s} dir="auto" onClick={() => send(s)}
                className="rounded-full border border-line bg-surface px-3.5 py-2 text-left text-[13.5px] text-ink-2 transition-colors hover:bg-surface-2 hover:text-ink">
                {s}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="space-y-6">
        {msgs.map((m) => (
          <div key={m.id} className="space-y-3">
            <div className="flex justify-end">
              <p dir="auto" className="max-w-[85%] rounded-2xl rounded-br-md bg-surface-2 px-4 py-2.5 text-[15px]">{m.q}</p>
            </div>
            {m.res && <Answer res={m.res} />}
            {m.error && (
              <p className="card flex items-center gap-2 px-4 py-3 text-[14px] text-critical">
                <TriangleAlert size={16} /> {m.error}
              </p>
            )}
            {!m.res && !m.error && busy && (
              <p className="flex items-center gap-2 px-1 text-[14px] text-ink-2" aria-live="polite">
                <span className="h-2 w-2 animate-pulse rounded-full bg-amber" /> {STEPS[step]}
              </p>
            )}
          </div>
        ))}
        <div ref={endRef} />
      </div>

      <form onSubmit={(e) => { e.preventDefault(); send(text); }}
        className="sticky bottom-20 mt-8 flex items-end gap-2 rounded-2xl border border-line bg-surface p-2 shadow-[0_8px_30px_rgba(31,54,50,0.12)] lg:bottom-6">
        <textarea
          dir="auto" rows={1} value={text} maxLength={500} placeholder="Ask about subscribers, revenue, viewing, servers…  اسأل بالعربية أيضاً"
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(text); } }}
          className="max-h-40 min-h-[44px] flex-1 resize-none bg-transparent px-3 py-2.5 text-[15px] outline-none placeholder:text-ink-3"
        />
        <button type="submit" disabled={busy || !text.trim()} aria-label="Ask"
          className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-accent text-ink transition-opacity disabled:opacity-30">
          <ArrowUp size={19} strokeWidth={2.25} />
        </button>
      </form>
    </div>
  );
}

function Answer({ res }: { res: AskResult }) {
  const [open, setOpen] = useState(false);
  // a short result is the answer itself: show its table straight away, under the sentence
  const [table, setTable] = useState((res.rowCount ?? 0) > 1 && (res.rowCount ?? 0) <= 15);
  const guard = res.attempts.filter((a) => a.by === "guard");
  const total = res.timings.planMs + res.timings.sqlMs + res.timings.answerMs;
  return (
    <div className="card rise space-y-4 p-4 sm:p-5">
      <div className="flex items-center gap-2 text-[11.5px] text-ink-3">
        <Sparkles size={13} className="text-amber" /> AI-generated · {res.model} · {(total / 1000).toFixed(1)} s
      </div>
      {res.title && <h3 dir="auto" className="text-[15px] font-medium">{res.title}</h3>}
      {res.answer ? (
        <p dir="auto" className="text-[15.5px] leading-relaxed">{res.answer}</p>
      ) : (
        <p className="flex items-center gap-2 text-[14px] text-ink-3" aria-live="polite">
          <span className="h-2 w-2 animate-pulse rounded-full bg-amber" /> Explaining the result…
        </p>
      )}

      {res.rows && res.columns && (
        <>
          <AnswerChart spec={res.chart} columns={res.columns} rows={res.rows} />
          {guard.map((a, i) => (
            <div key={i} className="flex gap-2.5 rounded-xl border border-transparent bg-accent-soft px-3.5 py-2.5 text-[13px] text-ink-2">
              <ShieldCheck size={16} className="mt-0.5 shrink-0 text-amber" />
              <span><span className="text-ink">Additivity guard stopped a first query.</span> {a.problem} The assistant rewrote it.</span>
            </div>
          ))}
          <div className="flex flex-wrap gap-2 border-t border-line pt-3">
            <Toggle open={open} onClick={() => setOpen(!open)}>How I got this</Toggle>
            <Toggle open={table} onClick={() => setTable(!table)}>Data ({res.rowCount} rows)</Toggle>
          </div>
          {open && (
            <div className="space-y-2">
              <pre className="overflow-x-auto whitespace-pre-wrap break-words rounded-xl bg-surface-2 p-3.5 font-mono text-[12px] leading-relaxed text-ink-2">{res.sql}</pre>
              <p className="text-[12px] text-ink-3">
                Plan {res.timings.planMs} ms · SQL {res.timings.sqlMs} ms (read-only transaction, 8 s limit) · answer {res.timings.answerMs} ms
                {res.attempts.length > 0 && ` · ${res.attempts.length} rejected attempt${res.attempts.length > 1 ? "s" : ""}`}
              </p>
              {res.attempts.filter((a) => a.by === "database").map((a, i) => (
                <p key={i} className="text-[12px] text-ink-3">Database rejected an attempt: {a.problem}</p>
              ))}
            </div>
          )}
          {table && (
            <div className="overflow-x-auto rounded-xl border border-line">
              <table className="tabular w-full text-[12.5px]">
                <thead>
                  <tr className="border-b border-line text-left text-ink-3">
                    {res.columns.map((c) => <th key={c} className="whitespace-nowrap px-3 py-2 font-normal">{c}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {res.rows.slice(0, 50).map((r, i) => (
                    <tr key={i} className="border-b border-line last:border-0">
                      {res.columns!.map((c) => <td key={c} dir="auto" className="whitespace-nowrap px-3 py-1.5">{fmt(r[c])}</td>)}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
      <p className="text-[11.5px] text-ink-3">Answers come only from the warehouse. Check the SQL before acting on a number.</p>
    </div>
  );
}

function Toggle({ open, onClick, children }: { open: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button onClick={onClick} aria-expanded={open}
      className="flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[12.5px] text-ink-2 hover:bg-surface-2 hover:text-ink">
      {children} <ChevronDown size={14} className={`transition-transform ${open ? "rotate-180" : ""}`} />
    </button>
  );
}
