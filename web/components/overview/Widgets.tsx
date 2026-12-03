import { arabWorldShapes, MAP_H, MAP_W } from "@/lib/geo";

/** Small server-rendered marks for the Overview: bars, a gauge, a ring and a choropleth. */

/** The last 8 weekly values as rounded bars; the last bar is the current week. */
export function MiniBars({ values, color, muted = "rgba(11,43,38,0.14)", w = 64, h = 36 }: { values: number[]; color: string; muted?: string; w?: number; h?: number }) {
  const v = values.filter(Number.isFinite).slice(-8);
  if (v.length < 2) return null;
  const min = Math.min(...v) * 0.92;
  const max = Math.max(...v);
  const bw = 5;
  const gap = (w - bw * v.length) / (v.length - 1);
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden className="shrink-0">
      {v.map((x, i) => {
        const bh = Math.max(4, ((x - min) / (max - min || 1)) * (h - 4) + 4);
        const on = i === v.length - 1 || i === v.length - 3 || i === v.length - 5;
        return <rect key={i} x={i * (bw + gap)} y={h - bh} width={bw} height={bh} rx={2.5} fill={on ? color : muted} />;
      })}
    </svg>
  );
}

/** A half-circle gauge: the arc is the value (0-1), the dark cap marks what is left. */
export function Gauge({ value, size = 200 }: { value: number; size?: number }) {
  const r = 80, cx = 100, cy = 96, sw = 26;
  const v = Math.min(Math.max(value, 0), 1);
  const pt = (t: number) => [cx - r * Math.cos(Math.PI * t), cy - r * Math.sin(Math.PI * t)];
  const arc = (a: number, b: number) => {
    const [x0, y0] = pt(a); const [x1, y1] = pt(b);
    return `M${x0.toFixed(2)},${y0.toFixed(2)} A${r},${r} 0 0 1 ${x1.toFixed(2)},${y1.toFixed(2)}`;
  };
  return (
    <svg width={size} height={size * 0.6} viewBox="0 0 200 120" role="img" aria-label={`${(v * 100).toFixed(0)}%`}>
      <defs>
        <linearGradient id="gauge-g" x1="0" x2="1">
          <stop offset="0" stopColor="#5ee08f" />
          <stop offset="1" stopColor="#16a34a" />
        </linearGradient>
      </defs>
      <path d={arc(0, 1)} fill="none" stroke="rgba(11,43,38,0.08)" strokeWidth={sw} />
      <path d={arc(0, Math.max(v - 0.012, 0.001))} fill="none" stroke="url(#gauge-g)" strokeWidth={sw} />
      <path d={arc(Math.min(v + 0.012, 0.999), 1)} fill="none" stroke="#0b3b34" strokeWidth={sw} />
    </svg>
  );
}

/** A thin progress ring with the value in its centre. */
export function Ring({ value, label, color, track = "rgba(255,255,255,0.14)", size = 64, text = "#fff" }: { value: number; label: string; color: string; track?: string; size?: number; text?: string }) {
  const r = 26, c = 2 * Math.PI * r;
  const v = Math.min(Math.max(value, 0.02), 1);
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" role="img" aria-label={label} className="shrink-0">
      <circle cx={32} cy={32} r={r} fill="none" stroke={track} strokeWidth={6} />
      <circle cx={32} cy={32} r={r} fill="none" stroke={color} strokeWidth={6} strokeLinecap="round"
        strokeDasharray={`${(v * c).toFixed(1)} ${c.toFixed(1)}`} transform="rotate(-90 32 32)" />
      <text x={32} y={36} textAnchor="middle" fontSize={12.5} fontWeight={600} fill={text}>{label}</text>
    </svg>
  );
}

/** Coral sequential ramp, light to dark. */
const RAMP = ["#ffe6da", "#ffc8ad", "#ffa27c", "#f6784a", "#d9552a", "#a93d17"];

/** Choropleth of a share per country over the Arab world (and France for the diaspora). */
export function ArabMap({ values, highlight, label }: { values: Record<string, number>; highlight?: string; label?: (code: string) => string }) {
  const shapes = arabWorldShapes();
  const max = Math.max(...Object.values(values), 1e-9);
  const fill = (code: string | null) => {
    if (!code || !(code in values)) return "#dbe7e1";
    const t = Math.sqrt(values[code] / max); // sqrt so mid-sized markets still read
    return RAMP[Math.min(RAMP.length - 1, Math.floor(t * RAMP.length))];
  };
  const h = shapes.find((s) => s.code === highlight);
  return (
    <svg viewBox={`0 0 ${MAP_W} ${MAP_H}`} className="h-auto max-h-[300px] w-full" role="img" aria-label="Map of revenue by country">
      {shapes.map((s, i) => (
        <path key={i} d={s.d} fill={fill(s.code)} stroke="rgba(255,255,255,0.9)" strokeWidth={0.8}>
          <title>{s.code && s.code in values ? `${s.name}: ${label ? label(s.code) : ""}` : s.name}</title>
        </path>
      ))}
      {h && (
        <g transform={`translate(${Math.min(h.cx, MAP_W - 150).toFixed(0)},${Math.max(h.cy - 64, 6).toFixed(0)})`}>
          <rect width={140} height={44} rx={10} fill="#0b3b34" />
          <text x={12} y={19} fontSize={13} fontWeight={600} fill="#fff">{h.name}</text>
          <text x={12} y={35} fontSize={11} fill="#b9d4cc">{label ? label(h.code!) : ""}</text>
        </g>
      )}
    </svg>
  );
}

export const MAP_RAMP = RAMP;
