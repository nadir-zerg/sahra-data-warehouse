"use client";
import { T } from "@/components/i18n/Lang";
import { useMemo, useState } from "react";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { CountryInfo, FxMonth, PricePoint } from "@/lib/finance";
import { mLabel, mLong, usd } from "./fmt";

export function FxExplorer({ months, prices, countries }: { months: FxMonth[]; prices: PricePoint[]; countries: CountryInfo[] }) {
  const [code, setCode] = useState("EG");
  const monthList = useMemo(() => [...new Set(months.map((r) => r.m))].sort(), [months]);
  const last12 = monthList.slice(-12);
  const name = Object.fromEntries(countries.map((c) => [c.code, c]));

  // FX impact over the last 12 months, every country
  const impact = useMemo(() => {
    return countries
      .map((c) => {
        const rows = months.filter((r) => r.code === c.code && last12.includes(r.m));
        const reported = rows.reduce((s, r) => s + r.reported, 0);
        const constant = rows.reduce((s, r) => s + r.constant, 0);
        return { code: c.code, name: c.name, currency: c.currency, reported, constant, diff: reported - constant };
      })
      .filter((r) => r.constant > 0)
      .sort((a, b) => a.diff - b.diff);
  }, [countries, months, last12]);
  const maxAbs = Math.max(1, ...impact.map((r) => Math.abs(r.diff)));
  const total = impact.reduce((s, r) => s + r.diff, 0);

  const series = months.filter((r) => r.code === code);
  const sel = impact.find((r) => r.code === code);
  const book = prices.filter((p) => p.code === code);

  return (
    <div className="grid gap-6 xl:grid-cols-[1.25fr_1fr]">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <label className="flex items-center gap-2 text-[13px] text-ink-2">
            <T>Country</T>
            <select value={code} onChange={(e) => setCode(e.target.value)}
              className="rounded-md border border-line bg-bg px-2 py-1.5 text-[13px] text-ink">
              {countries.map((c) => <option key={c.code} value={c.code}>{c.name} ({c.currency})</option>)}
            </select>
          </label>
          <div className="flex gap-4 text-[12px] text-ink-2">
            <span className="flex items-center gap-1.5"><span className="h-[2px] w-4 rounded bg-[var(--series-1)]" /> <T>Reported (USD)</T></span>
            <span className="flex items-center gap-1.5"><span className="h-[2px] w-4 rounded bg-[var(--ink-3)]" /> <T>At Jan 2024 rates</T></span>
          </div>
        </div>
        {sel && (
          <p className="mt-3 text-[13.5px] leading-relaxed text-ink-2">
            <T v={{ c: name[code]?.name ?? code, r: <b className="font-medium text-ink">{usd(sel.reported)}</b>, k: <b className="font-medium text-ink">{usd(sel.constant)}</b> }}>
              {"Last 12 months in {c}: {r} reported, {k} at constant currency."}
            </T>{" "}
            {Math.abs(sel.diff) < sel.constant * 0.01
              ? <T v={{ c: name[code]?.currency ?? "" }}>{"The {c} barely moved against the dollar."}</T>
              : <T v={{ d: <b className={`font-medium ${sel.diff < 0 ? "text-critical" : "text-good"}`}>{usd(Math.abs(sel.diff))}</b> }}>
                  {sel.diff < 0 ? "The exchange rate cost {d}." : "The exchange rate added {d}."}
                </T>}
          </p>
        )}
        <div className="mt-3 h-[260px]">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={series} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
              <CartesianGrid vertical={false} />
              <XAxis dataKey="m" tickFormatter={mLabel} tickLine={false} axisLine={{ stroke: "var(--axis)" }} minTickGap={36} />
              <YAxis tickLine={false} axisLine={false} width={56} tickFormatter={(v: number) => (v >= 1000 ? `$${+(v / 1000).toFixed(1)}k` : `$${v}`)} />
              <Tooltip cursor={{ stroke: "var(--ink-3)" }}
                content={({ active, payload }) => {
                  if (!active || !payload?.length) return null;
                  const r = payload[0].payload as FxMonth;
                  return (
                    <div className="rounded-xl border border-line bg-surface px-3 py-2 text-[12px] shadow-[0_8px_24px_rgba(31,54,50,0.14)]">
                      <div className="text-ink-2">{mLong(r.m)} · 1 USD = {Number(r.fx).toFixed(2)} {name[code]?.currency}</div>
                      <div className="flex gap-3"><T>Reported</T> <b className="ml-auto font-medium tabular">{usd(r.reported)}</b></div>
                      <div className="flex gap-3 text-ink-2"><T>At Jan 2024 rates</T> <b className="ml-auto font-medium tabular text-ink">{usd(r.constant)}</b></div>
                    </div>
                  );
                }} />
              <Line dataKey="constant" stroke="var(--ink-3)" strokeWidth={2} dot={false} isAnimationActive={false} />
              <Line dataKey="reported" stroke="var(--series-1)" strokeWidth={2} dot={false} isAnimationActive={false}
                activeDot={{ r: 4, fill: "var(--series-1)", stroke: "var(--surface)", strokeWidth: 2 }} />
            </LineChart>
          </ResponsiveContainer>
        </div>

        <h3 className="mt-6 text-[14px] font-medium"><T>Price book</T> · {name[code]?.name}</h3>
        <p className="mt-1 text-[12.5px] text-ink-2"><T>Each price is valid from one date to another, like a type 2 slowly changing dimension.</T></p>
        <div className="mt-2 overflow-x-auto">
          <table className="w-full text-[13px]">
            <thead className="text-left text-[11.5px] text-ink-3">
              <tr><th className="pb-2 font-normal"><T>Plan</T></th><th className="pb-2 font-normal"><T>Valid from</T></th><th className="pb-2 font-normal"><T>Valid to</T></th><th className="pb-2 text-right font-normal"><T>Price</T></th></tr>
            </thead>
            <tbody className="tabular">
              {book.map((p) => (
                <tr key={p.plan + p.from} className="border-t border-line">
                  <td className="py-1.5">{p.plan.charAt(0) + p.plan.slice(1).toLowerCase()}</td>
                  <td className="py-1.5 text-ink-2">{p.from}</td>
                  <td className="py-1.5 text-ink-2">{p.to.startsWith("9999") ? <span className="text-good"><T>current</T></span> : p.to}</td>
                  <td className="py-1.5 text-right">{Number(p.price).toFixed(2)} {p.currency}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div>
        <h3 className="text-[14px] font-medium"><T>Currency effect, last 12 months</T></h3>
        <p className="mt-1 text-[12.5px] text-ink-2">
          <T v={{ a: <b className="font-medium text-ink">{usd(Math.abs(total))}</b> }}>{total < 0 ? "Reported minus constant-currency revenue. In total the exchange rates cost {a}. Click a country." : "Reported minus constant-currency revenue. In total the exchange rates added {a}. Click a country."}</T>
        </p>
        <ul className="mt-3 space-y-1">
          {impact.filter((r) => Math.abs(r.diff) >= 50).map((r) => {
            const w = (Math.abs(r.diff) / maxAbs) * 50;
            const neg = r.diff < 0;
            return (
              <li key={r.code}>
                <button onClick={() => setCode(r.code)}
                  className={`grid w-full grid-cols-[minmax(80px,120px)_1fr_64px] items-center gap-2 rounded-md px-1.5 py-1 text-left text-[12.5px] ${r.code === code ? "bg-surface-2" : "hover:bg-surface-2/60"}`}>
                  <span className="truncate">{r.name}</span>
                  <span className="relative h-[10px]">
                    <span className="absolute inset-y-0 left-1/2 w-px bg-[var(--axis)]" />
                    <span className="absolute inset-y-0 rounded-[3px]"
                      style={{ width: `${Math.max(w, 0.4)}%`, left: neg ? `${50 - w}%` : "50%", background: neg ? "var(--critical)" : "var(--good)" }} />
                  </span>
                  <span className={`text-right tabular ${neg ? "text-critical" : "text-good"}`}>
                    {`${neg ? "−" : "+"}${usd(Math.abs(r.diff))}`}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
        <p className="mt-3 text-[12px] leading-relaxed text-ink-3">
          <T v={{ n: impact.filter((r) => Math.abs(r.diff) < 50).length }}>{"No effect (under $50) in {n} markets whose currency held steady against the dollar:"}</T>{" "}
          {impact.filter((r) => Math.abs(r.diff) < 50).map((r) => (
            <button key={r.code} onClick={() => setCode(r.code)} className="mr-1.5 underline-offset-2 hover:text-amber hover:underline">{r.name}</button>
          ))}
        </p>
      </div>
    </div>
  );
}
