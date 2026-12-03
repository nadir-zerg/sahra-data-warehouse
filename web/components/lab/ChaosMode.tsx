"use client";
import { useCallback, useEffect, useState } from "react";
import { ArrowRight, Loader2, ShieldCheck, Shuffle, Zap } from "lucide-react";
import { useT } from "@/components/i18n/Lang";

/**
 * Chaos Mode: break a sample of real sessions on purpose and watch the ETL rules catch every bad row.
 * The work happens in one read-only query on the server (lib/chaos.ts): nothing is ever written.
 */

type Kind = "duplicate" | "negative" | "too_long" | "bad_number" | "bad_date" | "bad_content" | "bad_customer";
type Result = {
  read: number; loaded: number; rejected: number;
  reasons: { reason: string; n: number }[];
  hoursClean: number; hoursNaive: number; hoursTrue: number;
  samples: { session_id: string; watch_seconds: string; start_ts: string; content_id: string; customer_id: string; reason: string }[];
  amounts: { raw: string; parsed: number | null; verdict: string }[];
  ms: number;
};

const KINDS: { id: Kind; label: string; example: string }[] = [
  { id: "duplicate", label: "Sent twice", example: "the player retries" },
  { id: "negative", label: "Negative time", example: "-1260" },
  { id: "too_long", label: "Impossible length", example: "+48 hours" },
  { id: "bad_number", label: "Wrong number format", example: "\"12,5 min\"" },
  { id: "bad_date", label: "Impossible date", example: "31 February" },
  { id: "bad_content", label: "Unknown title", example: "content_id 9999…" },
  { id: "bad_customer", label: "Unknown customer", example: "customer_id 9…" },
];
const LEVELS = ["Calm", "Messy", "Chaotic", "Storm"];
const SIZES = [200, 1000, 5000];

const fmt = (n: number) => n.toLocaleString("en-US");
const pct = (a: number, b: number) => (b ? ((a / b - 1) * 100) : 0);

export function ChaosMode() {
  const t = useT();
  const [rows, setRows] = useState(1000);
  const [level, setLevel] = useState(1);
  const [kinds, setKinds] = useState<Kind[]>(KINDS.map((k) => k.id));
  const [seed, setSeed] = useState(7);
  const [res, setRes] = useState<Result | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const run = useCallback(async (s: number) => {
    setBusy(true);
    setErr(null);
    try {
      const r = await fetch("/api/chaos", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ rows, level, kinds, seed: s }) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error ?? "failed");
      setRes(j);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "failed");
    } finally {
      setBusy(false);
    }
  }, [rows, level, kinds]);

  // one run on arrival, so the section is never empty
  // eslint-disable-next-line react-hooks/set-state-in-effect -- fetches once on arrival
  useEffect(() => { run(seed); }, []);

  const toggle = (k: Kind) => setKinds((ks) => (ks.includes(k) ? ks.filter((x) => x !== k) : [...ks, k]));
  const max = Math.max(1, ...(res?.reasons.map((r) => r.n) ?? [1]));

  return (
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-[340px_minmax(0,1fr)]">
      {/* controls */}
      <div className="glass-dark rounded-[24px] p-5 text-white">
        <p className="text-[13px] text-side-ink-2">{t("Rows sampled from the warehouse")}</p>
        <div className="mt-2 flex gap-1 rounded-full bg-white/10 p-1" role="radiogroup" aria-label={t("Rows sampled from the warehouse")}>
          {SIZES.map((n) => (
            <button key={n} type="button" role="radio" aria-checked={rows === n} onClick={() => setRows(n)}
              className={`flex-1 rounded-full py-1.5 text-[13px] font-medium tabular transition-colors ${rows === n ? "bg-accent text-frame" : "text-white/80 hover:text-white"}`}>
              {fmt(n)}
            </button>
          ))}
        </div>

        <div className="mt-5 flex items-baseline justify-between">
          <label htmlFor="chaos-level" className="text-[13px] text-side-ink-2">{t("Chaos level")}</label>
          <span className="text-[14px] font-semibold text-[#ff9b7a]">{t(LEVELS[level])}</span>
        </div>
        <input id="chaos-level" type="range" min={0} max={3} step={1} value={level} onChange={(e) => setLevel(Number(e.target.value))}
          className="mt-2 w-full accent-[#ff6b3d]" />

        <p className="mt-5 text-[13px] text-side-ink-2">{t("Kinds of damage")}</p>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {KINDS.map((k) => {
            const on = kinds.includes(k.id);
            return (
              <button key={k.id} type="button" aria-pressed={on} onClick={() => toggle(k.id)} title={k.example}
                className={`rounded-full border px-2.5 py-1 text-[12px] transition-colors ${on ? "border-[#ff6b3d]/60 bg-[#ff6b3d]/20 text-white" : "border-white/15 text-white/55 hover:text-white/80"}`}>
                {t(k.label)}
              </button>
            );
          })}
        </div>

        <div className="mt-6 flex gap-2">
          <button type="button" disabled={busy || kinds.length === 0} onClick={() => run(seed)}
            className="lift flex flex-1 items-center justify-center gap-2 rounded-full bg-[#ff6b3d] px-4 py-2.5 text-[14px] font-semibold text-white shadow-[0_10px_24px_-8px_rgba(255,107,61,0.7)] disabled:opacity-50">
            {busy ? <Loader2 size={16} className="animate-spin" aria-hidden /> : <Zap size={16} aria-hidden />}
            {busy ? t("Breaking rows…") : t("Unleash chaos")}
          </button>
          <button type="button" disabled={busy} onClick={() => { const s = (seed * 31 + 17) % 1000; setSeed(s); run(s); }}
            title={t("New sample")} aria-label={t("New sample")}
            className="grid h-11 w-11 place-items-center rounded-full bg-white/10 text-white hover:bg-white/20 disabled:opacity-50">
            <Shuffle size={16} aria-hidden />
          </button>
        </div>
        <p className="mt-4 flex gap-2 text-[11.5px] leading-snug text-side-ink-2">
          <ShieldCheck size={14} className="mt-px shrink-0 text-accent" aria-hidden />
          {t("Read-only: nothing is written. The same rules as etl.load_fact_viewing run on a copy in memory.")}
        </p>
      </div>

      {/* results */}
      <div className="min-w-0 space-y-4" aria-live="polite">
        {err && <div className="card rounded-[20px] p-4 text-[13.5px] text-critical">{t(err)}</div>}
        {!res && !err && (
          <div className="card grid h-full min-h-[240px] place-items-center rounded-[24px] text-[13.5px] text-ink-2">
            <span className="flex items-center gap-2"><Loader2 size={16} className="animate-spin" aria-hidden />{t("Sampling sessions and breaking some of them…")}</span>
          </div>
        )}
        {res && (
          <div className={`space-y-4 transition-opacity ${busy ? "opacity-60" : ""}`}>
            {/* pipeline */}
            <div className="card rounded-[24px] p-5">
              <div className="grid grid-cols-[1fr_auto_1fr_auto_1fr] items-center gap-2 text-center">
                <Stage label={t("Rows received")} value={fmt(res.read)} />
                <ArrowRight size={16} className="text-ink-3 rtl:rotate-180" aria-hidden />
                <Stage label={t("Rejected")} value={fmt(res.rejected)} tone="hot" />
                <ArrowRight size={16} className="text-ink-3 rtl:rotate-180" aria-hidden />
                <Stage label={t("Loaded")} value={fmt(res.loaded)} tone="good" />
              </div>
              <p className="mt-3 text-center text-[12px] text-ink-3">
                {t("{n} ms · every rejected row keeps its reason in etl.rejects, so it can be fixed and reloaded", { n: res.ms })}
              </p>
            </div>

            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              {/* reasons */}
              <div className="card rounded-[24px] p-5">
                <h3 className="text-[15px] font-semibold">{t("Why rows were rejected")}</h3>
                {res.reasons.length === 0 ? (
                  <p className="mt-3 text-[13px] text-ink-2">{t("No damage, no rejects. Raise the chaos level.")}</p>
                ) : (
                  <ul className="mt-4 space-y-2.5">
                    {res.reasons.map((r) => (
                      <li key={r.reason}>
                        <div className="flex justify-between gap-3 text-[12.5px]">
                          <span className="text-ink-2">{t(r.reason)}</span>
                          <span className="font-medium tabular">{fmt(r.n)}</span>
                        </div>
                        <div className="mt-1 h-2 rounded-full bg-ink/5">
                          <div className="h-2 rounded-full bg-[#ef5b34]" style={{ width: `${(r.n / max) * 100}%` }} />
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {/* hours */}
              <div className="card rounded-[24px] p-5">
                <h3 className="text-[15px] font-semibold">{t("Hours watched in this sample")}</h3>
                <div className="mt-4 space-y-3">
                  <Hours label={t("Truth, before the damage")} v={res.hoursTrue} />
                  <Hours label={t("Careless load (no rules)")} v={res.hoursNaive} off={pct(res.hoursNaive, res.hoursTrue)} bad />
                  <Hours label={t("After the ETL rules")} v={res.hoursClean} off={pct(res.hoursClean, res.hoursTrue)} />
                </div>
                <p className="mt-3 text-[12px] leading-snug text-ink-3">
                  {t("Loading the rows as they come inflates the total. The rules keep it close to the truth; the gap left is the rejected rows waiting to be fixed.")}
                </p>
              </div>
            </div>

            {/* samples */}
            {res.samples.length > 0 && (
              <div className="card overflow-hidden rounded-[24px] p-0">
                <h3 className="px-5 pt-5 text-[15px] font-semibold">{t("One caught row per reason, as it arrived")}</h3>
                <div className="mt-3 overflow-x-auto">
                  <table className="w-full min-w-[620px] text-[12.5px]">
                    <thead className="text-start text-ink-3">
                      <tr className="border-b border-ink/10">
                        {["session_id", "customer_id", "content_id", "start_ts", "watch_seconds"].map((h) => (
                          <th key={h} className="px-3 py-2 text-start font-mono text-[11px] font-normal first:ps-5">{h}</th>
                        ))}
                        <th className="px-3 py-2 pe-5 text-start text-[11px] font-normal">{t("Verdict")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {res.samples.map((s) => (
                        <tr key={s.reason} className="border-b border-ink/5 last:border-0">
                          <td className="px-3 py-2 ps-5 font-mono text-ink-2">{s.session_id}</td>
                          <Cell v={s.customer_id} bad={s.reason === "unknown customer"} />
                          <Cell v={s.content_id} bad={s.reason === "unknown content_id"} />
                          <Cell v={s.start_ts} bad={s.reason === "unreadable timestamp"} />
                          <Cell v={s.watch_seconds} bad={/watch time/.test(s.reason)} />
                          <td className="px-3 py-2 pe-5"><span className="rounded-full bg-[#ffe4da] px-2 py-0.5 text-[11.5px] text-critical">{t(s.reason)}</span></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* billing amounts */}
            <div className="card rounded-[24px] p-5">
              <h3 className="text-[15px] font-semibold">{t("Billing amounts as the payment provider sends them")}</h3>
              <p className="mt-1 text-[12.5px] text-ink-2">{t("etl.try_numeric reads both decimal styles and turns what it cannot read into a reject, not a crash.")}</p>
              <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
                {res.amounts.map((a) => (
                  <div key={a.raw} className={`rounded-[16px] px-3 py-2 ${a.parsed === null ? "bg-[#ffe4da]/70" : "bg-accent-soft/70"}`}>
                    <div className="font-mono text-[12.5px]">“{a.raw}”</div>
                    <div className={`mt-0.5 text-[12px] ${a.parsed === null ? "text-critical" : "text-good"}`}>
                      {a.parsed === null ? t("rejected") : `→ ${Number(a.parsed).toFixed(2)}`}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function Stage({ label, value, tone }: { label: string; value: string; tone?: "hot" | "good" }) {
  return (
    <div className={`rounded-[18px] px-2 py-3 ${tone === "hot" ? "bg-[#ffe4da]/70" : tone === "good" ? "bg-accent-soft/70" : "bg-ink/5"}`}>
      <div className={`text-[24px] font-semibold leading-none tabular sm:text-[28px] ${tone === "hot" ? "text-critical" : tone === "good" ? "text-good" : ""}`}>{value}</div>
      <div className="mt-1.5 text-[12px] text-ink-2">{label}</div>
    </div>
  );
}

function Hours({ label, v, off, bad = false }: { label: string; v: number; off?: number; bad?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-b border-ink/5 pb-2 last:border-0">
      <span className="text-[13px] text-ink-2">{label}</span>
      <span className="flex items-baseline gap-2">
        {off !== undefined && (
          <span className={`text-[12px] tabular ${bad && Math.abs(off) > 1 ? "text-critical" : "text-ink-3"}`}>{off >= 0 ? "+" : "−"}{Math.abs(off).toFixed(1)}%</span>
        )}
        <span className="text-[17px] font-semibold tabular">{v.toLocaleString("en-US", { maximumFractionDigits: 1 })} h</span>
      </span>
    </div>
  );
}

function Cell({ v, bad }: { v: string; bad: boolean }) {
  return <td className={`px-3 py-2 font-mono ${bad ? "font-semibold text-critical" : "text-ink-2"}`}>{v}</td>;
}
