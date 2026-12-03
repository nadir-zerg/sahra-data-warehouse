"use client";
import { T } from "@/components/i18n/Lang";
import { loc, tr } from "@/lib/i18n/runtime";
import { useEffect, useMemo, useState } from "react";
import { Bar, BarChart, CartesianGrid, ReferenceArea, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Database } from "lucide-react";
import { SEV } from "./severity";
import type { Incident, TimelinePoint } from "@/lib/ops";
import { useWidth } from "@/components/useWidth";

type Sev = keyof typeof SEV;

const ms = (s: string) => Date.parse(s + (s.length === 16 ? ":00Z" : "Z"));
const local = (iso: string | null, off: number) => {
  if (!iso) return "–";
  const d = new Date(ms(iso) + off * 3600_000);
  return d.toISOString().slice(11, 16);
};
const day = (iso: string) =>
  new Date(ms(iso)).toLocaleDateString(loc(), { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const dur = (m: number | null) => (m == null ? "–" : m >= 60 ? tr("{h} h {m}", { h: Math.floor(m / 60), m: String(m % 60).padStart(2, "0") }) : tr("{n} min", { n: m }));

export function IncidentExplorer({ incidents, initial }: { incidents: Incident[]; initial: string }) {
  const [sel, setSel] = useState(initial);
  const [hover, setHover] = useState<{ i: Incident; x: number; y: number } | null>(null);
  const [ref, width] = useWidth<HTMLDivElement>();
  const inc = incidents.find((i) => i.id === sel)!;

  // strip geometry: time on x, one lane per severity
  const t0 = ms(incidents[0].startedAt.slice(0, 7) + "-01T00:00");
  const t1 = ms(incidents[incidents.length - 1].startedAt) + 20 * 86400_000;
  const padL = 92, padR = 16, laneH = 44, top = 8;
  const x = (iso: string) => padL + ((ms(iso) - t0) / (t1 - t0)) * Math.max(10, width - padL - padR);
  const lanes: Sev[] = ["SEV1", "SEV2", "SEV3"];
  const r = (c: number) => Math.min(16, 4 + Math.sqrt(c) * 0.6);
  const years = useMemo(() => {
    const out: string[] = [];
    for (let y = new Date(t0).getUTCFullYear() + 1; y <= new Date(t1).getUTCFullYear(); y++) out.push(`${y}-01-01T00:00`);
    return out;
  }, [t0, t1]);

  return (
    <div>
      <div ref={ref} className="relative w-full">
        <svg width={width} height={top + laneH * 3 + 22} role="img" aria-label="Incidents over time by severity">
          {lanes.map((l, k) => (
            <g key={l}>
              <line x1={padL} x2={width - padR} y1={top + laneH * k + laneH / 2} y2={top + laneH * k + laneH / 2} stroke="var(--grid)" />
              <text x={0} y={top + laneH * k + laneH / 2 + 4} fill="var(--ink-2)" fontSize={11.5}>{tr(SEV[l].label)}</text>
            </g>
          ))}
          {years.map((y) => (
            <g key={y}>
              <line x1={x(y)} x2={x(y)} y1={top} y2={top + laneH * 3} stroke="var(--grid)" />
              <text x={x(y) + 4} y={top + laneH * 3 + 16} fill="var(--ink-3)" fontSize={11}>{y.slice(0, 4)}</text>
            </g>
          ))}
          {incidents.map((i) => {
            const k = lanes.indexOf(i.severity as Sev);
            const cx = x(i.startedAt);
            const cy = top + laneH * k + laneH / 2;
            const on = i.id === sel;
            return (
              <g key={i.id} className="cursor-pointer" onClick={() => setSel(i.id)}
                onMouseEnter={() => setHover({ i, x: cx, y: cy })} onMouseLeave={() => setHover(null)}>
                <circle cx={cx} cy={cy} r={Math.max(r(i.customers) + 6, 10)} fill="transparent" />
                <circle cx={cx} cy={cy} r={r(i.customers)} fill={SEV[i.severity as Sev].color} fillOpacity={on ? 1 : 0.8}
                  stroke={on ? "var(--ink)" : "var(--surface)"} strokeWidth={on ? 2 : 1.5} />
              </g>
            );
          })}
        </svg>
        {hover && (
          <div className="pointer-events-none absolute z-10 w-max max-w-[260px] rounded-xl border border-line bg-surface px-3 py-2 text-[12px] shadow-[0_8px_24px_rgba(31,54,50,0.14)]"
            style={{ left: Math.min(hover.x + 12, width - 240), top: hover.y + 14 }}>
            <div className="font-medium">{hover.i.id} · {hover.i.server}</div>
            <div className="text-ink-2">{day(hover.i.startedAt)} · {hover.i.category} · {hover.i.errorCode}</div>
            <div className="text-ink-2">{hover.i.customers.toLocaleString("en-US")} customers · fixed in {dur(hover.i.mttr)}</div>
          </div>
        )}
      </div>
      <p className="mt-1 text-[12px] text-ink-3"><T>Dot size: customers affected. Click a dot to open the incident.</T></p>

      <IncidentDetail inc={inc} />
    </div>
  );
}

function IncidentDetail({ inc }: { inc: Incident }) {
  const sev = SEV[inc.severity as Sev];
  const Icon = sev.icon;
  const mttd = inc.mttd ?? 0;
  const mttr = inc.mttr ?? mttd;
  const off = inc.utcOffset;
  return (
    <div className="mt-5 grid gap-5 border-t border-line pt-5 lg:grid-cols-[minmax(0,360px)_1fr]">
      <div>
        <div className="flex items-center gap-2 text-[12px]">
          <span className="flex items-center gap-1 font-medium" style={{ color: sev.ink }}><Icon size={14} /> {tr(sev.label)}</span>
          <span className="text-ink-3">· {inc.category} · {inc.errorCode}</span>
        </div>
        <h3 className="mt-2 text-[18px] font-medium leading-snug">{inc.id} · {inc.server} ({inc.city})</h3>
        <p className="mt-1 text-[13px] text-ink-2">{inc.description}. {inc.rootCause ? tr("Root cause: {c}.", { c: inc.rootCause }) : ""}</p>

        {/* the accumulating snapshot, drawn as its milestones */}
        <div className="mt-5">
          <div className="mb-2 flex justify-between text-[11.5px] text-ink-3">
            <span><T>Started</T> {local(inc.startedAt, off)}</span><span><T>Detected</T> {local(inc.detectedAt, off)}</span><span><T>Resolved</T> {local(inc.resolvedAt, off)}</span>
          </div>
          <div className="flex h-3 overflow-hidden rounded-full bg-bg">
            <div style={{ width: `${(mttd / Math.max(1, mttr)) * 100}%`, background: "var(--serious)" }} title={tr("Time to detect")} />
            <div className="ml-[2px] flex-1" style={{ background: "var(--series-4)" }} title={tr("Time to repair")} />
          </div>
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[12px]">
            <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-[var(--serious)]" /> <T v={{ d: <b className="font-medium tabular">{dur(inc.mttd)}</b> }}>{"Unnoticed for {d} (MTTD)"}</T></span>
            <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-[var(--series-4)]" /> <T v={{ d: <b className="font-medium tabular">{dur(inc.mttr)}</b> }}>{"Back to normal after {d} (MTTR)"}</T></span>
          </div>
          <p className="mt-1 text-[11.5px] text-ink-3">{day(inc.startedAt)} · {tr("local time in {c}", { c: inc.city })} <span dir="ltr">(UTC{off >= 0 ? "+" : ""}{off})</span></p>
        </div>

        <dl className="mt-5 grid grid-cols-3 gap-3 border-t border-line pt-4">
          <Fact label="Customers hit" value={inc.customers.toLocaleString("en-US")} />
          <Fact label="Sessions hit" value={inc.sessions.toLocaleString("en-US")} />
          <Fact label="MRR at risk" value={`$${Math.round(inc.risk).toLocaleString("en-US")}`} />
        </dl>
      </div>
      <DrillThrough inc={inc} />
    </div>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-[11.5px] text-ink-3">{tr(label)}</dt>
      <dd className="text-[18px] font-medium tabular">{value}</dd>
    </div>
  );
}

type Row = { t: string; ok: number; failed: number };

function DrillThrough({ inc }: { inc: Incident }) {
  const [data, setData] = useState<{ rows: Row[]; ms: number; id: string } | null>(null);
  const loading = data?.id !== inc.id;

  useEffect(() => {
    let alive = true;
    fetch(`/api/incidents/${inc.id}/timeline`)
      .then((r) => r.json())
      .then((j: { points: TimelinePoint[]; ms: number }) => {
        if (!alive) return;
        // fill the empty 10-minute buckets so the time axis is continuous
        const by = new Map(j.points.map((p) => [p.t, p]));
        const from = ms(inc.startedAt) - 3 * 3600_000;
        const to = ms(inc.resolvedAt ?? inc.startedAt) + 3 * 3600_000;
        const rows: Row[] = [];
        for (let t = Math.floor(from / 600_000) * 600_000; t <= to; t += 600_000) {
          const key = new Date(t).toISOString().slice(0, 16);
          const p = by.get(key);
          rows.push({ t: key, ok: p ? p.sessions - p.errors : 0, failed: p ? p.errors : 0 });
        }
        setData({ rows, ms: j.ms, id: inc.id });
      });
    return () => { alive = false; };
  }, [inc.id, inc.startedAt, inc.resolvedAt]);

  const bucket = (iso: string | null) => (iso ? new Date(Math.floor(ms(iso) / 600_000) * 600_000).toISOString().slice(0, 16) : null);
  const s = bucket(inc.startedAt), d = bucket(inc.detectedAt), r = bucket(inc.resolvedAt);
  const total = data?.rows.reduce((a, b) => a + b.ok + b.failed, 0) ?? 0;

  return (
    <div className="min-w-0">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h4 className="text-[14px] font-medium"><T>Drill-through to the fact table</T></h4>
        <span className="flex items-center gap-1.5 font-mono text-[11px] text-ink-3">
          <Database size={12} /> fact_viewing · {tr("server {s}", { s: inc.server })} · {tr("10-min buckets")}{data && !loading ? ` · ${data.ms} ms` : ""}
        </span>
      </div>
      <p className="mt-1 text-[12.5px] text-ink-2"><T>Every viewing session served by this server, 3 hours either side, read from the partitioned fact table.</T></p>
      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-ink-2">
        <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-[3px] bg-[var(--series-2)]" /> <T>Sessions that played</T></span>
        <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-[3px] bg-[var(--critical)]" /> <T>Sessions that failed</T></span>
        <span className="flex items-center gap-1.5"><span className="h-2.5 w-3 rounded-[2px] bg-[rgba(241,138,89,0.25)]" /> <T>Unnoticed</T></span>
        <span className="flex items-center gap-1.5"><span className="h-2.5 w-3 rounded-[2px] bg-[rgba(51,140,237,0.22)]" /> <T>Repair</T></span>
      </div>
      <div className="relative mt-2 h-[230px]">
        {loading && <div className="absolute inset-0 grid place-items-center text-[13px] text-ink-3"><T>Reading the fact table…</T></div>}
        {!loading && total === 0 && <div className="absolute inset-0 grid place-items-center text-[13px] text-ink-3"><T>No sessions on this server in that window.</T></div>}
        {!loading && data && total > 0 && (
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data.rows} margin={{ top: 16, right: 4, bottom: 0, left: -12 }} barCategoryGap={1}>
              <CartesianGrid vertical={false} />
              {s && d && <ReferenceArea x1={s} x2={d} fill="rgba(241,138,89,0.12)" />}
              {d && r && <ReferenceArea x1={d} x2={r} fill="rgba(51,140,237,0.10)" />}
              {s && <ReferenceLine x={s} stroke="var(--serious)" />}
              <XAxis dataKey="t" tickLine={false} axisLine={{ stroke: "var(--axis)" }} minTickGap={40}
                tickFormatter={(t: string) => local(t, inc.utcOffset)} />
              <YAxis allowDecimals={false} tickLine={false} axisLine={false} width={40} />
              <Tooltip cursor={{ fill: "rgba(31,54,50,0.05)" }}
                content={({ active, payload }) => {
                  if (!active || !payload?.length) return null;
                  const p = payload[0].payload as Row;
                  return (
                    <div className="rounded-xl border border-line bg-surface px-3 py-2 text-[12px] shadow-[0_8px_24px_rgba(31,54,50,0.14)]">
                      <div className="text-ink-2">{local(p.t, inc.utcOffset)} {tr("local · 10 minutes")}</div>
                      <div>{tr("{n} sessions", { n: p.ok + p.failed })} · <span className="text-critical">{tr("{n} failed", { n: p.failed })}</span></div>
                    </div>
                  );
                }} />
              <Bar dataKey="ok" stackId="a" fill="var(--series-2)" isAnimationActive={false} />
              <Bar dataKey="failed" stackId="a" fill="var(--critical)" radius={[3, 3, 0, 0]} isAnimationActive={false} />
            </BarChart>
          </ResponsiveContainer>
        )}
      </div>
    </div>
  );
}
