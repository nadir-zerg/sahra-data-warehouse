/** Tiny server-rendered sparkline: one 1.5px line, last point marked. Shape only, no axis. */
export function Sparkline({ values, color = "var(--series-1)", ring = "var(--surface)", w = 120, h = 32 }: { values: number[]; color?: string; ring?: string; w?: number; h?: number }) {
  const v = values.filter((x) => Number.isFinite(x));
  if (v.length < 2) return null;
  const min = Math.min(...v);
  const max = Math.max(...v);
  const span = max - min || 1;
  const pad = 3;
  const pts = v.map((y, i) => [pad + (i / (v.length - 1)) * (w - 2 * pad), pad + (1 - (y - min) / span) * (h - 2 * pad)]);
  const d = pts.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`).join("");
  const [lx, ly] = pts[pts.length - 1];
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden="true" className="overflow-visible">
      <path d={d} fill="none" stroke={color} strokeWidth={1.5} strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={lx} cy={ly} r={2.5} fill={color} stroke={ring} strokeWidth={1.5} />
    </svg>
  );
}
