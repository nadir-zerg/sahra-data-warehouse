"use client";
import { T } from "@/components/i18n/Lang";
import { loc, tr } from "@/lib/i18n/runtime";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FlyToInterpolator, type MapViewState } from "@deck.gl/core";
import type { FeatureCollection, Geometry } from "geojson";
import { Pause, Play, X, Building2, Server, RotateCcw } from "lucide-react";
import type { MapCity, MapCountry, MapCountryMonth, MapServer, MapServerMonth } from "@/lib/queries";
import { METRICS, RAMPS, rampColor, type MetricKey } from "./metrics";
import { serverStatus, type CountryProps, type Hover } from "./DeckMap";
import { SqlButton } from "../SqlButton";
import type { SqlDoc } from "../concepts";

const DeckMap = dynamic(() => import("./DeckMap"), {
  ssr: false,
  loading: () => <div className="absolute inset-0 grid place-items-center text-[13px] text-ink-3"><T>Loading the 3D map…</T></div>,
});

const MAX_H = 650_000; // metres for the tallest country in the whole period

/** Frame Mauritania to Oman and Syria to Somalia in whatever space the container has (plain Mercator math). */
function homeView(width: number, height: number): MapViewState {
  const mobile = width < 768;
  const pad = mobile ? { t: 140, b: 175, l: 8, r: 8 } : { t: 130, b: 165, l: 20, r: window.innerWidth >= 1280 ? 330 : 20 };
  const [w0, s0, e0, n0] = [-17.5, -2, 60, 37.5];
  const my = (lat: number) => (1 - Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) / Math.PI) / 2; // 0..1
  const worldW = (e0 - w0) / 360;
  const worldH = my(s0) - my(n0);
  const availW = Math.max(120, width - pad.l - pad.r);
  const availH = Math.max(120, height - pad.t - pad.b);
  const scale = Math.min(availW / worldW, availH / worldH);       // pixels per world unit
  const zoom = Math.log2(scale / 512);
  // centre of the padded box, then shifted so the bounds sit inside it
  const cx = (w0 + e0) / 2 - ((pad.r - pad.l) / 2 / scale) * 360;
  const cyWorld = (my(n0) + my(s0)) / 2 + (pad.b - pad.t) / 2 / scale;
  const cy = (Math.atan(Math.sinh(Math.PI * (1 - 2 * cyWorld))) * 180) / Math.PI;
  return { longitude: cx, latitude: cy + (mobile ? 0 : 1.5), zoom: zoom + (mobile ? -0.05 : -0.2), pitch: mobile ? 38 : 45, bearing: -8 };
}

type Tour = { id: string; label: string; metric: MetricKey; month: string; country: string | null; view?: Partial<MapViewState>; play?: boolean; caption: string };
const TOURS: Tour[] = [
  { id: "growth", label: "Three years of growth", metric: "active", month: "2024-01", country: null, play: true,
    caption: "Subscribers per country, month by month. Saudi Arabia leads from the start; Egypt and Algeria close the gap, and every Ramadan adds a step." },
  { id: "ramadan", label: "Ramadan 2025", metric: "watch", month: "2025-03", country: null,
    caption: "March 2025: the whole region lights up. Ramadan is the year's peak in every market." },
  { id: "cairo", label: "Cairo outage", metric: "errorRate", month: "2025-03", country: "EG",
    view: { longitude: 32, latitude: 25, zoom: 0.45, pitch: 42, bearing: -20 },
    caption: "27 March 2025: EG-CAI-01 fails during a season finale. Egypt's error rate jumps for the month." },
  { id: "algeria", label: "Algeria billing", metric: "failRate", month: "2025-10", country: "DZ",
    view: { longitude: 4, latitude: 27, zoom: 0.45, pitch: 42, bearing: 8 },
    caption: "From August 2025 mobile-carrier billing breaks in Algeria: up to 44% of carrier payments fail and the country's failure rate triples. Nobody cancels; they just drop out." },
  { id: "egp", label: "Egyptian pound", metric: "arpu", month: "2024-04", country: "EG",
    view: { longitude: 32, latitude: 25, zoom: 0.45, pitch: 42, bearing: -10 },
    caption: "March 2024 devaluation: the same Egyptian price is worth far fewer dollars." },
];

const monthLabel = (m: string) =>
  new Date(m + "-01T00:00:00Z").toLocaleDateString(loc(), { month: "short", year: "numeric", timeZone: "UTC" });

export function MapExplorer({
  countries, months: rows, cities, servers: serverList, serverMonths, doc,
}: { countries: MapCountry[]; months: MapCountryMonth[]; cities: MapCity[]; servers: MapServer[]; serverMonths: MapServerMonth[]; doc: SqlDoc }) {
  const [geo, setGeo] = useState<FeatureCollection<Geometry, CountryProps> | null>(null);
  const [metricKey, setMetricKey] = useState<MetricKey>("active");
  const monthList = useMemo(() => [...new Set(rows.map((r) => r.m))].sort(), [rows]);
  const [mi, setMi] = useState(monthList.length - 1);
  const [playing, setPlaying] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [hover, setHover] = useState<Hover>(null);
  const [showCities, setShowCities] = useState(true);
  const [showServers, setShowServers] = useState(true);
  const [caption, setCaption] = useState<string | null>(null);
  const [view, setView] = useState<MapViewState | null>(null);
  const isMobile = useRef(false);
  const box = useRef<HTMLDivElement>(null);
  const homeRef = useRef<MapViewState>({ longitude: 22, latitude: 22, zoom: 2.5, pitch: 45, bearing: -8 });

  useEffect(() => {
    fetch("/geo/region.json").then((r) => r.json()).then(setGeo);
    const el = box.current!;
    isMobile.current = el.clientWidth < 768;
    homeRef.current = homeView(el.clientWidth, el.clientHeight);
    setView(homeRef.current);
  }, []);

  // playback
  useEffect(() => {
    if (!playing) return;
    const t = setInterval(() => {
      setMi((i) => {
        if (i >= monthList.length - 1) { setPlaying(false); return i; }
        return i + 1;
      });
    }, 380);
    return () => clearInterval(t);
  }, [playing, monthList.length]);

  const metric = METRICS.find((m) => m.key === metricKey)!;
  const month = monthList[mi];
  // server health follows the timeline: the same dots turn red in the month of an outage
  const servers = useMemo(() => {
    const sm = new Map(serverMonths.filter((r) => r.m === month).map((r) => [r.id, r]));
    return serverList.map((s) => {
      const r = sm.get(s.id);
      return { ...s, errorRate: r?.errorRate ?? 0, incidents: r?.incidents ?? 0, downMinutes: r?.downMinutes ?? 0 };
    });
  }, [serverList, serverMonths, month]);
  const byKey = useMemo(() => {
    const m = new Map<string, MapCountryMonth>();
    for (const r of rows) m.set(`${r.m}|${r.code}`, r);
    return m;
  }, [rows]);
  const maxVal = useMemo(() => Math.max(1e-9, ...rows.map(metric.value)), [rows, metric]);
  const val = useCallback((code: string, m = month) => { const r = byKey.get(`${m}|${code}`); return r ? metric.value(r) : 0; }, [byKey, metric, month]);
  const t = useCallback((v: number) => Math.sqrt(v / maxVal), [maxVal]);
  const height = useCallback((code: string) => 15000 + t(val(code)) * MAX_H, [t, val]);
  const fill = useCallback((code: string) => rampColor(RAMPS[metric.ramp], t(val(code))), [metric, t, val]);
  const name = useMemo(() => Object.fromEntries(countries.map((c) => [c.code, c])), [countries]);

  const fly = (v: Partial<MapViewState>) =>
    setView({ ...(view ?? homeRef.current), ...v, transitionDuration: 1400, transitionInterpolator: new FlyToInterpolator({ speed: 1.4 }) } as MapViewState);
  const home = () => fly(homeRef.current);

  const runTour = (tour: Tour) => {
    setPlaying(false);
    setMetricKey(tour.metric);
    setMi(Math.max(0, monthList.indexOf(tour.month)));
    setSelected(tour.country);
    setCaption(tour.caption);
    if (tour.view && !isMobile.current) fly({ ...tour.view, zoom: homeRef.current.zoom + (tour.view.zoom ?? 0) });
    else home();
    if (tour.play) setTimeout(() => setPlaying(true), 600);
  };

  // ranking for the current month (top 5) feeds the side panel when nothing is selected
  const ranking = useMemo(
    () => countries.map((c) => ({ code: c.code, v: val(c.code) })).sort((a, b) => b.v - a.v),
    [countries, val],
  );

  return (
    <div ref={box} className="fixed start-0 end-0 bottom-0 top-[64px] overflow-hidden rounded-t-[28px] lg:bottom-3 lg:start-64 lg:end-3 lg:top-3 lg:rounded-[32px]">
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_30%_20%,#dff7e9_0%,transparent_55%),radial-gradient(ellipse_at_85%_15%,#ffe3d6_0%,transparent_50%),radial-gradient(ellipse_at_50%_45%,#f7fbf9_0%,#e4efe9_80%)]" />
      {geo && view && (
        <DeckMap
          geo={geo} viewState={view} onViewState={setView} height={height} fill={fill} selected={selected}
          cities={cities} servers={servers} showCities={showCities} showServers={showServers}
          onHover={setHover} onSelect={(c) => { setSelected(c); setCaption(null); }}
        />
      )}

      {/* header + metric switch */}
      <div className="pointer-events-none absolute inset-x-0 top-0 p-4 sm:p-6">
        <div className="pointer-events-auto max-w-[640px]">
          <h1 className="text-[22px] font-semibold leading-tight sm:text-[26px]"><T>The Arab world, by night</T></h1>
          <p className="mt-1 text-[13px] text-ink-2">{tr("22 markets. Height and colour show {m} in {d}. Drag to rotate, scroll to zoom.", { m: tr(metric.label).toLowerCase(), d: monthLabel(month) })}</p>
          <div className="mt-3 flex flex-wrap gap-1 rounded-xl border border-line bg-surface/90 p-1 shadow-[var(--shadow)] backdrop-blur" role="tablist" aria-label="Measure">
            {METRICS.map((m) => (
              <button key={m.key} role="tab" aria-selected={m.key === metricKey} onClick={() => setMetricKey(m.key)}
                className={`rounded-lg px-2.5 py-1.5 text-[12.5px] transition-colors ${m.key === metricKey ? "bg-side text-side-ink" : "text-ink-2 hover:bg-surface-2 hover:text-ink"}`}>
                <span className="sm:hidden">{tr(m.short)}</span><span className="hidden sm:inline">{tr(m.label)}</span>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* side panel */}
      <aside className={`absolute right-4 top-4 hidden w-[300px] xl:right-6 xl:top-6 ${selected ? "lg:block" : "xl:block"}`}>
        {selected ? (
          <CountryPanel code={selected} country={name[selected]} metric={metric} month={month} monthList={monthList} mi={mi}
            rows={rows} cities={cities.filter((c) => c.code === selected)} servers={servers.filter((s) => s.code === selected)}
            onClose={() => setSelected(null)} />
        ) : (
          <div className="card p-4">
            <div className="text-[12px] text-ink-3">{monthLabel(month)} · ranking</div>
            <div className="mt-0.5 text-[15px] font-medium">{tr(metric.label)}</div>
            <ol className="mt-3 space-y-1.5">
              {ranking.slice(0, 8).map((r, i) => (
                <li key={r.code}>
                  <button onClick={() => setSelected(r.code)} className="flex w-full items-center gap-2 text-left text-[13px] hover:text-amber">
                    <span className="w-4 text-ink-3 tabular">{i + 1}</span>
                    <span className="flex-1 truncate">{name[r.code]?.name}</span>
                    <span className="tabular text-ink-2">{metric.fmt(r.v)}</span>
                  </button>
                </li>
              ))}
            </ol>
            <p className="mt-3 border-t border-line pt-2 text-[11.5px] text-ink-3">{tr(metric.additivity)}. Click a country for details.</p>
          </div>
        )}
      </aside>

      {/* hover tooltip */}
      {hover && (
        <div className="pointer-events-none absolute z-10 rounded-xl border border-line bg-surface/95 px-3 py-2 text-[12px] shadow-[0_8px_24px_rgba(31,54,50,0.14)]"
          style={{ left: hover.x + 14, top: hover.y + 14 }}>
          {hover.kind === "country" && (
            <>
              <div className="font-medium text-ink">{name[hover.code]?.name}</div>
              <div className="text-ink-2">{tr(metric.label)}: <b className="font-medium text-ink tabular">{metric.fmt(val(hover.code))}</b></div>
              <div className="text-ink-3">{monthLabel(month)}</div>
            </>
          )}
          {hover.kind === "city" && (
            <>
              <div className="flex items-center gap-1.5 font-medium text-ink"><Building2 size={13} /> {hover.city.city}</div>
              <div className="text-ink-2">{hover.city.watch.toLocaleString("en-US")} hours watched · {hover.city.viewers.toLocaleString("en-US")} viewers</div>
              <div className="text-ink-3"><T>City level of the geography ROLLUP, latest year</T></div>
            </>
          )}
          {hover.kind === "server" && (
            <>
              <div className="flex items-center gap-1.5 font-medium text-ink"><Server size={13} /> {hover.server.id} · {hover.server.city}</div>
              <div className="text-ink-2">{hover.server.provider} · {hover.server.capacity} Gbps</div>
              <div className="text-ink-2">{tr("5xx rate in {m}:", { m: monthLabel(month) })} <b className="font-medium text-ink tabular">{(hover.server.errorRate * 100).toFixed(2)}%</b> · {tr(serverStatus(hover.server).label)}</div>
              <div className="text-ink-3">{monthLabel(month)}: {hover.server.incidents} incidents · {hover.server.downMinutes.toLocaleString("en-US")} min down</div>
            </>
          )}
        </div>
      )}

      {/* bottom: tours, timeline, legend */}
      <div className="absolute inset-x-0 bottom-0 p-3 pb-[84px] sm:p-6 sm:pb-[88px] lg:pb-6">
        {caption && (
          <div className="mx-auto mb-3 flex max-w-[720px] items-start gap-3 rounded-xl border border-transparent bg-accent-soft/95 px-4 py-3 text-[13.5px] leading-relaxed backdrop-blur">
            <span className="flex-1">{caption}</span>
            <button onClick={() => setCaption(null)} aria-label="Close" className="text-ink-3 hover:text-ink"><X size={16} /></button>
          </div>
        )}
        <div className="card mx-auto max-w-[980px] p-3 sm:p-4">
          <div className="mb-3 flex gap-1.5 overflow-x-auto pb-1 [scrollbar-width:none]">
            <span className="shrink-0 self-center pr-1 text-[12px] text-ink-3"><T>Stories:</T></span>
            {TOURS.map((tour) => (
              <button key={tour.id} onClick={() => runTour(tour)}
                className="shrink-0 rounded-full border border-line px-3 py-1 text-[12.5px] text-ink-2 transition-colors hover:border-accent hover:text-ink">
                {tr(tour.label)}
              </button>
            ))}
            <button onClick={() => { home(); setSelected(null); setCaption(null); }} className="ml-auto flex shrink-0 items-center gap-1 rounded-full px-2 text-[12.5px] text-ink-3 hover:text-ink">
              <RotateCcw size={13} /> {tr("Reset view")}
            </button>
          </div>
          <div className="flex items-center gap-3">
            <button onClick={() => { if (mi >= monthList.length - 1) setMi(0); setPlaying((p) => !p); }}
              aria-label={playing ? "Pause" : "Play"}
              className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-accent text-ink transition-transform active:scale-95">
              {playing ? <Pause size={16} fill="currentColor" /> : <Play size={16} fill="currentColor" className="translate-x-[1px]" />}
            </button>
            <div className="w-[76px] shrink-0 font-mono text-[13px] tabular">{monthLabel(month)}</div>
            <input type="range" min={0} max={monthList.length - 1} value={mi} aria-label="Month"
              onChange={(e) => { setPlaying(false); setMi(Number(e.target.value)); }}
              className="h-1 w-full cursor-pointer accent-[#16A34A]" />
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-[11.5px] text-ink-2">
            <span className="flex items-center gap-2">
              <span className="text-ink-3">{metric.fmt(0)}</span>
              <span className="h-2 w-28 rounded-full" style={{ background: `linear-gradient(90deg, ${RAMPS[metric.ramp].join(",")})` }} />
              <span className="text-ink-3">{metric.fmt(maxVal)}</span>
              <span className="text-ink-3">· {tr("√ scale, same for every month")}</span>
            </span>
            <label className="flex cursor-pointer items-center gap-1.5">
              <input type="checkbox" checked={showCities} onChange={(e) => setShowCities(e.target.checked)} className="accent-[#16A34A]" />
              <span className="inline-block h-3 w-1 rounded-sm bg-ink" /> {tr("Cities (hours watched)")}
            </label>
            <label className="flex cursor-pointer items-center gap-1.5">
              <input type="checkbox" checked={showServers} onChange={(e) => setShowServers(e.target.checked)} className="accent-[#16A34A]" />
              {tr("CDN servers:")}
              <Dot c="#1D7F3A" /> {tr("Healthy")} <Dot c="#E3A008" /> {tr("Degraded")} <Dot c="#C23A3A" /> {tr("Critical")}
            </label>
          </div>
          <SqlButton doc={doc} />
        </div>
      </div>

      {/* mobile country sheet */}
      {selected && (
        <div className="absolute inset-x-3 top-[150px] lg:hidden">
          <CountryPanel code={selected} country={name[selected]} metric={metric} month={month} monthList={monthList} mi={mi}
            rows={rows} cities={cities.filter((c) => c.code === selected)} servers={servers.filter((s) => s.code === selected)}
            onClose={() => setSelected(null)} compact />
        </div>
      )}
    </div>
  );
}

function Dot({ c }: { c: string }) {
  return <span className="inline-block h-2.5 w-2.5 rounded-full border-2 border-surface" style={{ background: c }} />;
}

function CountryPanel({
  code, country, metric, month, monthList, mi, rows, cities, servers, onClose, compact,
}: {
  code: string; country?: MapCountry; metric: (typeof METRICS)[number]; month: string; monthList: string[]; mi: number;
  rows: MapCountryMonth[]; cities: MapCity[]; servers: MapServer[]; onClose: () => void; compact?: boolean;
}) {
  const series = monthList.map((m) => { const r = rows.find((x) => x.m === m && x.code === code); return r ? metric.value(r) : 0; });
  const cur = rows.find((x) => x.m === month && x.code === code);
  const w = 268, h = 56;
  const max = Math.max(1e-9, ...series);
  const pts = series.map((v, i) => [(i / (series.length - 1)) * w, h - 4 - (v / max) * (h - 8)]);
  const path = pts.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`).join("");
  const stroke = metric.ramp === "amber" ? "var(--series-1)" : "var(--series-4)";
  return (
    <div className="card p-4">
      <div className="flex items-start justify-between">
        <div>
          <div className="text-[12px] text-ink-3">{country?.region} · {country?.currency}</div>
          <div className="text-[18px] font-medium">{country?.name}</div>
        </div>
        <button onClick={onClose} aria-label="Close" className="text-ink-3 hover:text-ink"><X size={18} /></button>
      </div>
      <div className="mt-3 text-[12px] text-ink-2">{tr(metric.label)} · {monthLabel(month)}</div>
      <div className="text-[26px] font-medium leading-tight tabular">{cur ? metric.fmt(metric.value(cur)) : "–"}</div>
      <svg width="100%" viewBox={`0 0 ${w} ${h}`} className="mt-2 overflow-visible" aria-label={`${tr(metric.label)} over time`}>
        <line x1={0} x2={w} y1={h - 4} y2={h - 4} stroke="var(--grid)" />
        <path d={path} fill="none" stroke={stroke} strokeWidth={1.75} strokeLinejoin="round" />
        <circle cx={pts[mi][0]} cy={pts[mi][1]} r={3.5} fill={stroke} stroke="var(--surface)" strokeWidth={2} />
      </svg>
      <div className="flex justify-between text-[10.5px] text-ink-3"><span>{monthLabel(monthList[0])}</span><span>{monthLabel(monthList[monthList.length - 1])}</span></div>
      {cur && !compact && (
        <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2 border-t border-line pt-3 text-[12px]">
          {METRICS.filter((m) => m.key !== metric.key).map((m) => (
            <div key={m.key}><dt className="text-ink-3">{tr(m.short)}</dt><dd className="tabular text-ink">{m.fmt(m.value(cur))}</dd></div>
          ))}
        </dl>
      )}
      {!compact && cities.length > 0 && (
        <div className="mt-3 border-t border-line pt-3 text-[12px]">
          <div className="mb-1.5 text-ink-3"><T>Top cities by hours watched</T></div>
          {cities.sort((a, b) => b.watch - a.watch).slice(0, 3).map((c) => (
            <div key={c.city} className="flex justify-between"><span>{c.city}</span><span className="tabular text-ink-2">{c.watch.toLocaleString("en-US")} h</span></div>
          ))}
        </div>
      )}
      {!compact && servers.length > 0 && (
        <div className="mt-3 border-t border-line pt-3 text-[12px]">
          <div className="mb-1.5 text-ink-3">CDN servers · {monthLabel(month)}</div>
          {servers.map((s) => {
            const st = serverStatus(s);
            return (
              <div key={s.id} className="flex items-center justify-between gap-2">
                <span className="font-mono text-[11.5px]">{s.id}</span>
                <span className="flex items-center gap-1.5 text-ink-2"><Dot c={`rgb(${st.color.join(",")})`} /> {tr(st.label)} · {(s.errorRate * 100).toFixed(2)}%</span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
