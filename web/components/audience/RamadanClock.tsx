"use client";
import { T } from "@/components/i18n/Lang";
import { tr } from "@/lib/i18n/runtime";
import { useMemo, useState } from "react";
import { Moon, Sun } from "lucide-react";
import type { ClockRow, Country, DayCount, WeekRow } from "@/lib/audience";
import { useWidth } from "@/components/useWidth";
import { RAMPS, rampColor } from "@/components/map/metrics";

const DOW = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const hh = (h: number) => `${String(h).padStart(2, "0")}:00`;
// round SVG coordinates so server and browser trig agree (avoids hydration mismatches)
const cos = (a: number) => Math.round(Math.cos(a) * 1e6) / 1e6;
const sin = (a: number) => Math.round(Math.sin(a) * 1e6) / 1e6;
const r2 = (v: number) => Math.round(v * 100) / 100;
const fmtN = (v: number) => (v >= 100 ? Math.round(v).toLocaleString("en-US") : v.toFixed(1));

/** Closed Catmull-Rom curve through the points, as an SVG path. */
function closedCurve(pts: [number, number][]) {
  const n = pts.length;
  let d = `M${pts[0][0]},${pts[0][1]}`;
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n], p1 = pts[i], p2 = pts[(i + 1) % n], p3 = pts[(i + 2) % n];
    const c1 = [r2(p1[0] + (p2[0] - p0[0]) / 6), r2(p1[1] + (p2[1] - p0[1]) / 6)];
    const c2 = [r2(p2[0] - (p3[0] - p1[0]) / 6), r2(p2[1] - (p3[1] - p1[1]) / 6)];
    d += ` C${c1[0]},${c1[1]} ${c2[0]},${c2[1]} ${p2[0]},${p2[1]}`;
  }
  return d + "Z";
}

export function RamadanClock({ hours, week, countries, days }: { hours: ClockRow[]; week: WeekRow[]; countries: Country[]; days: DayCount[] }) {
  const [code, setCode] = useState("ALL");
  const [hover, setHover] = useState<number | null>(null);
  const [ref, width] = useWidth<HTMLDivElement>(400);

  const nDays = useMemo(() => {
    const t = { r: 0, n: 0 };
    for (const d of days) { if (d.r) t.r += d.n; else t.n += d.n; }
    return t;
  }, [days]);

  // sessions per day, by local hour
  const profile = useMemo(() => {
    const ram = Array(24).fill(0), norm = Array(24).fill(0);
    for (const r of hours) {
      if (code !== "ALL" && r.code !== code) continue;
      if (r.r) ram[r.h] += r.s; else norm[r.h] += r.s;
    }
    return { ram: ram.map((v) => v / nDays.r), norm: norm.map((v) => v / nDays.n) };
  }, [hours, code, nDays]);

  const max = Math.max(...profile.ram, ...profile.norm, 1e-9);
  const S = Math.min(width, 380);
  const c = S / 2, R = S / 2 - 30, r0 = R * 0.16;
  const ang = (h: number) => (h / 24) * Math.PI * 2 - Math.PI / 2;
  const pos = (h: number, v: number): [number, number] => {
    const r = r0 + (R - r0) * (v / max);
    return [r2(c + r * cos(ang(h))), r2(c + r * sin(ang(h)))];
  };
  const curve = (vals: number[]) => closedCurve(vals.map((v, h) => pos(h + 0.5, v)));
  const wedge = (h: number) => {
    const a1 = ang(h), a2 = ang(h + 1);
    return `M${c},${c} L${r2(c + R * cos(a1))},${r2(c + R * sin(a1))} A${R},${R} 0 0 1 ${r2(c + R * cos(a2))},${r2(c + R * sin(a2))} Z`;
  };

  // the three moments of a Ramadan day, measured on the data
  const sum = (a: number[], hs: number[]) => hs.reduce((s, h) => s + a[h], 0);
  const iftar = { r: sum(profile.ram, [18, 19]), n: sum(profile.norm, [18, 19]) };
  const peakH = profile.ram.indexOf(Math.max(...profile.ram));
  const suhoor = { r: sum(profile.ram, [2, 3]), n: sum(profile.norm, [2, 3]) };
  const totR = profile.ram.reduce((a, b) => a + b, 0), totN = profile.norm.reduce((a, b) => a + b, 0);
  const moments = [
    { n: 1, h: 18.5, title: tr("Iftar, 18:00–20:00"), text: tr("Families break the fast together: viewing drops to {p}% of a normal evening.", { p: Math.round((iftar.r / iftar.n) * 100) }) },
    { n: 2, h: peakH + 0.5, title: tr("After Taraweeh, {h}", { h: hh(peakH) }), text: tr("The peak hour of the year: {n} sessions a day, the Ramadan series' prime time.", { n: fmtN(profile.ram[peakH]) }) },
    { n: 3, h: 2.5, title: tr("Suhoor, 02:00–04:00"), text: tr("People wake to eat before dawn and watch: {x}× a normal night.", { x: (suhoor.r / suhoor.n).toFixed(1) }) },
  ];

  return (
    <div className="grid gap-8 xl:grid-cols-[minmax(0,400px)_1fr]">
      <div ref={ref} className="min-w-0">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <label className="flex items-center gap-2 text-[13px] text-ink-2">
            <T>Country</T>
            <select value={code} onChange={(e) => setCode(e.target.value)} className="rounded-md border border-line bg-bg px-2 py-1.5 text-[13px] text-ink">
              <option value="ALL"><T>All 22 countries</T></option>
              {countries.map((x) => <option key={x.code} value={x.code}>{x.name}</option>)}
            </select>
          </label>
          <div className="flex gap-4 text-[12px] text-ink-2">
            <span className="flex items-center gap-1.5"><span className="h-[2px] w-4 rounded bg-[var(--series-1)]" /> <T>Ramadan day</T></span>
            <span className="flex items-center gap-1.5"><span className="h-[2px] w-4 rounded bg-[var(--ink-3)]" /> <T>Normal day</T></span>
          </div>
        </div>

        <svg width={S} height={S} className="mx-auto mt-3 block" role="img"
          aria-label="Sessions per day by local hour, Ramadan against normal days" onMouseLeave={() => setHover(null)}>
          {[0.25, 0.5, 0.75, 1].map((f) => (
            <circle key={f} cx={c} cy={c} r={r0 + (R - r0) * f} fill="none" stroke="var(--line)" />
          ))}
          {Array.from({ length: 8 }, (_, i) => i * 3).map((h) => {
            const [x1, y1] = [r2(c + r0 * cos(ang(h))), r2(c + r0 * sin(ang(h)))];
            const [x2, y2] = [r2(c + R * cos(ang(h))), r2(c + R * sin(ang(h)))];
            const [tx, ty] = [r2(c + (R + 16) * cos(ang(h))), r2(c + (R + 16) * sin(ang(h)))];
            return (
              <g key={h}>
                <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="var(--line)" />
                <text x={tx} y={ty} textAnchor="middle" dominantBaseline="middle" fontSize={11} fill="var(--ink-3)" fontFamily="var(--font-jetbrains)">{String(h).padStart(2, "0")}</text>
              </g>
            );
          })}
          <text x={c + 4} y={c - R - 2 + 14} fontSize={10} fill="var(--ink-3)">{tr("{n}/day", { n: fmtN(max) })}</text>
          {hover !== null && <path d={wedge(hover)} fill="var(--ink)" fillOpacity={0.05} />}
          <path d={curve(profile.norm)} fill="var(--ink-3)" fillOpacity={0.1} stroke="var(--ink-3)" strokeWidth={2} />
          <path d={curve(profile.ram)} fill="var(--series-1)" fillOpacity={0.16} stroke="var(--series-1)" strokeWidth={2} />
          {moments.map((m) => {
            const h = Math.floor(m.h);
            const v = m.n === 2 ? profile.ram[h] : Math.max(profile.ram[h], profile.norm[h]);
            const [x, y] = pos(m.h, v);
            const off = 13;
            const [lx, ly] = [r2(x + off * cos(ang(m.h))), r2(y + off * sin(ang(m.h)))];
            return (
              <g key={m.n}>
                <circle cx={lx} cy={ly} r={8} fill="var(--surface-2)" stroke="var(--series-1)" strokeWidth={1.5} />
                <text x={lx} y={ly + 0.5} textAnchor="middle" dominantBaseline="middle" fontSize={10} fontWeight={600} fill="var(--ink)">{m.n}</text>
              </g>
            );
          })}
          <g transform={`translate(${c},${c})`}>
            <Moon x={-7} y={-7} width={14} height={14} color="var(--ink-3)" />
          </g>
          {Array.from({ length: 24 }, (_, h) => (
            <path key={h} d={wedge(h)} fill="transparent" onMouseEnter={() => setHover(h)} onClick={() => setHover(h)} />
          ))}
        </svg>

        <div className="mt-2 min-h-[40px] rounded-lg bg-bg px-3 py-2 text-[12.5px]">
          {hover === null ? (
            <span className="text-ink-3"><T>Hover or tap an hour. Midnight is at the top; the clock turns clockwise.</T></span>
          ) : (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <b className="font-medium tabular">{hh(hover)}–{hh((hover + 1) % 24)}</b>
              <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-[var(--series-1)]" /><T>Ramadan</T> <b className="font-medium tabular">{fmtN(profile.ram[hover])}</b></span>
              <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-[var(--ink-3)]" /><T>Normal</T> <b className="font-medium tabular">{fmtN(profile.norm[hover])}</b></span>
              <span className="text-ink-3"><T>sessions a day</T></span>
            </div>
          )}
        </div>
      </div>

      <div className="min-w-0">
        <p className="text-[13.5px] leading-relaxed text-ink-2">
          <T v={{ m: code === "ALL" ? tr("Sahra's 22 markets") : countries.find((x) => x.code === code)?.name ?? code, x: <b className="font-medium text-ink">{(totR / totN).toFixed(1)}×</b> }}>
            {"A Ramadan day in {m} has {x} the sessions of a normal day, and they come at different hours."}
          </T>
        </p>
        <ol className="mt-4 space-y-3">
          {moments.map((m) => (
            <li key={m.n} className="flex gap-3">
              <span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full border-[1.5px] border-[var(--series-1)] bg-surface-2 text-[10px] font-semibold">{m.n}</span>
              <div>
                <div className="text-[13.5px] font-medium">{tr(m.title)}</div>
                <div className="text-[12.5px] leading-relaxed text-ink-2">{tr(m.text)}</div>
              </div>
            </li>
          ))}
        </ol>
        <WeekHeat week={week} days={days} />
      </div>
    </div>
  );
}

function WeekHeat({ week, days }: { week: WeekRow[]; days: DayCount[] }) {
  const [ramadan, setRamadan] = useState(false);
  const [ref, width] = useWidth<HTMLDivElement>(500);
  const [tip, setTip] = useState<{ dow: number; h: number; v: number; x: number; y: number } | null>(null);

  const grid = useMemo(() => {
    const n = new Map(days.map((d) => [`${d.r}|${d.dow}`, d.n]));
    const m = new Map<string, number>();
    for (const r of week) m.set(`${r.r}|${r.dow}|${r.h}`, r.s / (n.get(`${r.r}|${r.dow}`) || 1));
    return m;
  }, [week, days]);
  // each view on its own scale: a Ramadan night is ~3× any normal hour and would wash the normal week out
  const max = Math.max(...[...grid.entries()].filter(([k]) => k.startsWith(`${ramadan}|`)).map(([, v]) => v));

  const labelW = 34;
  const cw = (width - labelW) / 24;
  const ch = Math.max(16, Math.min(26, cw * 0.9));
  const val = (dow: number, h: number) => grid.get(`${ramadan}|${dow}|${h}`) ?? 0;

  return (
    <div className="mt-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-[14px] font-medium"><T>Week by hour, all countries</T></h3>
        <div className="flex gap-1 rounded-lg bg-bg p-1" role="tablist" aria-label="Kind of day">
          {[false, true].map((r) => (
            <button key={String(r)} role="tab" aria-selected={ramadan === r} onClick={() => setRamadan(r)}
              className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-[13px] ${ramadan === r ? "bg-surface-2 text-ink" : "text-ink-2 hover:text-ink"}`}>
              {r ? <Moon size={13} aria-hidden /> : <Sun size={13} aria-hidden />}{tr(r ? "Ramadan" : "Normal")}
            </button>
          ))}
        </div>
      </div>
      <div ref={ref} className="relative mt-3" onMouseLeave={() => setTip(null)}>
        <svg width={width} height={ch * 7 + 18} role="img" aria-label="Sessions per day by weekday and local hour">
          {DOW.map((d, i) => (
            <g key={d}>
              <text x={0} y={i * ch + ch / 2 + 4} fontSize={11} fill={i === 4 || i === 5 ? "var(--ink)" : "var(--ink-2)"}>{tr(d)}</text>
              {Array.from({ length: 24 }, (_, h) => {
                const v = val(i + 1, h);
                const [r, g, b] = rampColor(RAMPS.amber, v / max);
                return (
                  <rect key={h} x={labelW + h * cw} y={i * ch} width={Math.max(1, cw - 1.5)} height={ch - 1.5} rx={2}
                    fill={`rgb(${r},${g},${b})`}
                    onMouseEnter={() => setTip({ dow: i, h, v, x: labelW + h * cw + cw / 2, y: i * ch })} />
                );
              })}
            </g>
          ))}
          {[0, 6, 12, 18].map((h) => (
            <text key={h} x={labelW + h * cw} y={ch * 7 + 13} fontSize={10} fill="var(--ink-3)" fontFamily="var(--font-jetbrains)">{String(h).padStart(2, "0")}</text>
          ))}
        </svg>
        {tip && (
          <div className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-full whitespace-nowrap rounded-xl border border-line bg-surface px-3 py-2 text-[12px] shadow-[0_8px_24px_rgba(31,54,50,0.14)]"
            style={{ left: Math.min(Math.max(tip.x, 80), width - 80), top: tip.y - 6 }}>
            <div className="text-ink-2">{tr(DOW[tip.dow])} {hh(tip.h)} · {tr(ramadan ? "Ramadan" : "normal")}</div>
            <T v={{ n: <b className="font-medium tabular">{fmtN(tip.v)}</b> }}>{"{n} sessions a day"}</T>
          </div>
        )}
      </div>
      <div className="mt-2 flex items-center gap-2 text-[11px] text-ink-3">
        <span><T>Fewer</T></span>
        <span className="h-2 w-28 rounded-full" style={{ background: `linear-gradient(90deg, ${RAMPS.amber.join(",")})` }} />
        <span>{tr("More ({n} a day)", { n: fmtN(max) })}</span>
        <span className="ml-auto hidden sm:inline"><T>Fri and Sat are the weekend in most markets</T></span>
      </div>
    </div>
  );
}
