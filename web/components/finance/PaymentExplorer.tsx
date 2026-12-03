"use client";
import { T } from "@/components/i18n/Lang";
import { tr } from "@/lib/i18n/runtime";
import { useMemo, useState } from "react";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { CountryInfo, PayMonth, ReasonRow } from "@/lib/finance";
import { mLabel, mLong, usd } from "./fmt";

const METHODS = [
  { key: "CARD", label: "Card", color: "var(--series-1)" },
  { key: "WALLET", label: "Wallet", color: "var(--series-2)" },
  { key: "CARRIER", label: "Mobile carrier", color: "var(--series-3)" },
  { key: "VOUCHER", label: "Voucher", color: "var(--series-4)" },
] as const;
const REASON: Record<string, string> = {
  carrier_timeout: "Carrier timeout", card_expired: "Card expired", do_not_honor: "Bank declined (do not honor)",
  insufficient_balance: "Insufficient wallet balance", insufficient_credit: "Insufficient phone credit",
  insufficient_funds: "Insufficient funds", invalid_code: "Invalid voucher code",
};

export function PaymentExplorer({ months, reasons, countries }: { months: PayMonth[]; reasons: ReasonRow[]; countries: CountryInfo[] }) {
  const [code, setCode] = useState("DZ");
  const name = Object.fromEntries(countries.map((c) => [c.code, c.name]));

  const series = useMemo(() => {
    const by = new Map<string, Record<string, number | string | null>>();
    for (const r of months.filter((x) => x.code === code)) {
      const e = by.get(r.m) ?? { m: r.m };
      // fewer than 20 attempts: too few to show a rate
      e[r.method] = r.attempts >= 20 ? r.rate : null;
      e[r.method + "_n"] = r.attempts;
      e[r.method + "_r"] = r.reason;
      by.set(r.m, e);
    }
    return [...by.values()].sort((a, b) => String(a.m).localeCompare(String(b.m)));
  }, [months, code]);
  const used = METHODS.filter((m) => series.some((r) => r[m.key] != null));

  // worst country × method pairs in the last 3 months (with enough attempts to matter)
  const lastMonths = [...new Set(months.map((r) => r.m))].sort().slice(-3);
  const worst = useMemo(() => {
    const agg = new Map<string, { code: string; method: string; attempts: number; failed: number }>();
    for (const r of months.filter((x) => lastMonths.includes(x.m))) {
      const k = r.code + r.method;
      const e = agg.get(k) ?? { code: r.code, method: r.method, attempts: 0, failed: 0 };
      e.attempts += r.attempts; e.failed += r.failed;
      agg.set(k, e);
    }
    return [...agg.values()].filter((e) => e.attempts >= 100).map((e) => ({ ...e, rate: e.failed / e.attempts }))
      .sort((a, b) => b.rate - a.rate).slice(0, 6);
  }, [months, lastMonths]);

  const byReason = useMemo(() => {
    const m = new Map<string, { usd: number; failed: number }>();
    for (const r of reasons) { const e = m.get(r.reason) ?? { usd: 0, failed: 0 }; e.usd += r.usd; e.failed += r.failed; m.set(r.reason, e); }
    return [...m.entries()].map(([reason, v]) => ({ reason, ...v })).sort((a, b) => b.usd - a.usd);
  }, [reasons]);
  const maxR = Math.max(1, ...byReason.map((r) => r.usd));
  const totalR = byReason.reduce((s, r) => s + r.usd, 0);

  return (
    <div className="grid gap-6 xl:grid-cols-[1.25fr_1fr]">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <label className="flex items-center gap-2 text-[13px] text-ink-2">
            <T>Country</T>
            <select value={code} onChange={(e) => setCode(e.target.value)} className="rounded-md border border-line bg-bg px-2 py-1.5 text-[13px] text-ink">
              {countries.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
            </select>
          </label>
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-ink-2">
            {used.map((m) => <span key={m.key} className="flex items-center gap-1.5"><span className="h-[2px] w-4 rounded" style={{ background: m.color }} /> {tr(m.label)}</span>)}
          </div>
        </div>
        <p className="mt-2 text-[12.5px] text-ink-2"><T v={{ c: name[code] }}>{"Share of payment attempts that failed, per month and payment method, in {c}."}</T></p>
        <div className="mt-3 h-[280px]">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={series} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
              <CartesianGrid vertical={false} />
              <XAxis dataKey="m" tickFormatter={mLabel} tickLine={false} axisLine={{ stroke: "var(--axis)" }} minTickGap={36} />
              <YAxis tickLine={false} axisLine={false} width={44} tickFormatter={(v: number) => `${Math.round(v * 100)}%`} />
              <Tooltip cursor={{ stroke: "var(--ink-3)" }}
                content={({ active, payload }) => {
                  if (!active || !payload?.length) return null;
                  const r = payload[0].payload as Record<string, number | string | null>;
                  return (
                    <div className="rounded-xl border border-line bg-surface px-3 py-2 text-[12px] shadow-[0_8px_24px_rgba(31,54,50,0.14)]">
                      <div className="mb-1 text-ink-2">{mLong(String(r.m))} · {name[code]}</div>
                      {used.map((m) => (
                        <div key={m.key} className="flex items-center gap-2">
                          <span className="h-2 w-2 rounded-full" style={{ background: m.color }} /> {tr(m.label)}
                          <b className="ml-auto pl-4 font-medium tabular">{r[m.key] == null ? "–" : `${(Number(r[m.key]) * 100).toFixed(1)}%`}</b>
                          <span className="w-16 text-right tabular text-ink-3">{tr("{n} tries", { n: Number(r[m.key + "_n"] ?? 0) })}</span>
                        </div>
                      ))}
                    </div>
                  );
                }} />
              {used.map((m) => (
                <Line key={m.key} dataKey={m.key} stroke={m.color} strokeWidth={2} dot={false} connectNulls={false} isAnimationActive={false}
                  activeDot={{ r: 4, fill: m.color, stroke: "var(--surface)", strokeWidth: 2 }} />
              ))}
            </LineChart>
          </ResponsiveContainer>
        </div>

        <h3 className="mt-6 text-[14px] font-medium"><T>Worst country and method, last 3 months</T></h3>
        <ul className="mt-2 space-y-1.5 text-[13px]">
          {worst.map((w) => (
            <li key={w.code + w.method}>
              <button onClick={() => setCode(w.code)} className="flex w-full items-center gap-3 text-left hover:text-amber">
                <span className="w-24 truncate sm:w-32">{name[w.code]}</span>
                <span className="w-24 truncate text-ink-2 sm:w-28">{tr(METHODS.find((m) => m.key === w.method)?.label ?? w.method)}</span>
                <span className={`whitespace-nowrap tabular ${w.rate >= 0.15 ? "text-critical" : "text-ink"}`}>{(w.rate * 100).toFixed(1)}%<span className="hidden sm:inline"> {tr("failed")}</span></span>
                <span className="ml-auto whitespace-nowrap tabular text-ink-3">{tr("{n} tries", { n: w.attempts.toLocaleString("en-US") })}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>

      <div>
        <h3 className="text-[14px] font-medium"><T>Why payments fail, last 12 months</T></h3>
        <p className="mt-1 text-[12.5px] text-ink-2">
          <T v={{ a: <b className="font-medium text-ink">{usd(totalR)}</b> }}>{"Value of failed attempts, all countries: {a}. Some are retried and recovered; the rest become involuntary churn."}</T>
        </p>
        <ul className="mt-4 space-y-3">
          {byReason.map((r) => (
            <li key={r.reason} className="text-[12.5px]">
              <div className="flex justify-between gap-2">
                <span>{tr(REASON[r.reason] ?? r.reason)}</span>
                <span className="tabular text-ink-2"><span className="text-ink">{usd(r.usd)}</span> · {r.failed.toLocaleString("en-US")}</span>
              </div>
              <div className="mt-1 h-[8px] rounded-r-[4px]" style={{ width: `${(r.usd / maxR) * 100}%`, background: r.reason === "carrier_timeout" ? "var(--series-3)" : "var(--ink-3)" }} />
            </li>
          ))}
        </ul>
        <p className="mt-3 text-[11.5px] text-ink-3"><T>Carrier timeouts are highlighted in the mobile-carrier colour.</T></p>
      </div>
    </div>
  );
}
