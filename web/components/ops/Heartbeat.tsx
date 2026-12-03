"use client";
import { T } from "@/components/i18n/Lang";
import { loc, tr } from "@/lib/i18n/runtime";
import { useMemo, useState } from "react";
import type { HeatCell, ServerRow } from "@/lib/ops";
import { useWidth } from "@/components/useWidth";
import { RAMPS, rampColor } from "@/components/map/metrics";

const CAP = 0.02; // 2% of requests failing = top of the scale (a normal day is ~0.1–0.5%)

const color = (c?: HeatCell) => {
  if (!c) return "var(--bg)";
  if (c.down > 0) return "var(--critical)";
  const [r, g, b] = rampColor(RAMPS.coral, Math.min(c.errorRate, CAP) / CAP);
  return `rgb(${r},${g},${b})`;
};

export function Heartbeat({ servers, cells, dates }: { servers: ServerRow[]; cells: HeatCell[]; dates: string[] }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<{ c: HeatCell; s: ServerRow; x: number; y: number } | null>(null);
  const by = useMemo(() => new Map(cells.map((c) => [`${c.server}|${c.d}`, c])), [cells]);

  const labelW = width < 520 ? 74 : 120;
  const days = width < 520 ? dates.slice(-45) : dates;
  const cw = Math.max(3, (width - labelW) / days.length);
  const ch = 14;
  const gap = cw > 5 ? 1 : 0;
  const { rows, y } = layoutRows(servers, ch);
  const height = y + 22;
  const months = days.filter((d, i) => (i === 0 || d.endsWith("-01")) && i < days.length - 4);

  return (
    <div ref={ref} className="relative">
      <svg width={width} height={height} role="img" aria-label="Daily 5xx error rate per CDN server">
        {rows.map(({ s, y: ry, newRegion }) => (
          <g key={s.server}>
            {newRegion && width >= 520 && (
              <text x={0} y={ry - 3} fill="var(--ink-3)" fontSize={10}>{s.region}</text>
            )}
            <text x={0} y={ry + ch - 3} fill="var(--ink-2)" fontSize={11} fontFamily="var(--font-jetbrains)">{s.server}</text>
            {days.map((d, i) => {
              const c = by.get(`${s.server}|${d}`);
              return (
                <rect key={d} x={labelW + i * cw} y={ry} width={cw - gap} height={ch} rx={1.5} fill={color(c)}
                  onMouseEnter={() => c && setHover({ c, s, x: labelW + i * cw, y: ry })} onMouseLeave={() => setHover(null)} />
              );
            })}
          </g>
        ))}
        {months.map((d) => {
          const i = days.indexOf(d);
          return (
            <text key={d} x={labelW + i * cw} y={height - 6} fill="var(--ink-3)" fontSize={11}>
              {new Date(d + "T00:00:00Z").toLocaleDateString(loc(), { month: "short", timeZone: "UTC" })}
            </text>
          );
        })}
      </svg>
      {hover && (
        <div className="pointer-events-none absolute z-10 w-max rounded-xl border border-line bg-surface px-3 py-2 text-[12px] shadow-[0_8px_24px_rgba(31,54,50,0.14)]"
          style={{ left: Math.min(hover.x + 10, width - 220), top: hover.y + 20 }}>
          <div className="font-medium">{hover.s.server} · {hover.s.city}</div>
          <div className="text-ink-2">{new Date(hover.c.d + "T00:00:00Z").toLocaleDateString(loc(), { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })}</div>
          <div>{tr("5xx rate")} <b className="font-medium tabular">{(hover.c.errorRate * 100).toFixed(2)}%</b>{hover.c.down > 0 && <span className="text-critical"> · {tr("down {n} min", { n: hover.c.down })}</span>}{hover.c.incidents > 0 && <span className="text-warning"> · {tr(hover.c.incidents > 1 ? "{n} incidents" : "{n} incident", { n: hover.c.incidents })}</span>}</div>
        </div>
      )}
      <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-2 text-[11.5px] text-ink-2">
        <span className="flex items-center gap-2">
          0%
          <span className="h-2 w-28 rounded-full" style={{ background: `linear-gradient(90deg, ${RAMPS.coral.join(",")})` }} />
          <T>≥ 2% of requests failing</T>
        </span>
        <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-[2px] bg-[var(--critical)]" /> <T>Server down that day</T></span>
        {width < 520 && <span className="text-ink-3"><T>Last 45 days on small screens</T></span>}
      </div>
    </div>
  );
}

/** Row positions, with a gap and a label before each region. */
function layoutRows(servers: ServerRow[], ch: number) {
  const rows: { s: ServerRow; y: number; newRegion: boolean }[] = [];
  let y = 0;
  for (let i = 0; i < servers.length; i++) {
    const newRegion = i === 0 || servers[i].region !== servers[i - 1].region;
    if (newRegion) y += i === 0 ? 12 : 18;
    rows.push({ s: servers[i], y, newRegion });
    y += ch + 2;
  }
  return { rows, y };
}
