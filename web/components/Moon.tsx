/** The moon as it looked on a given Hijri day: the Islamic calendar is lunar, so the date has a shape. */
export function Moon({ hijriDay, size = 28 }: { hijriDay: number; size?: number }) {
  const r = 10;
  const p = Math.min(Math.max(hijriDay / 29.53, 0), 1);
  const waxing = p <= 0.5;
  const lit = (1 - Math.cos(2 * Math.PI * p)) / 2; // fraction illuminated
  const rx = Math.abs(r * Math.cos(2 * Math.PI * p));
  // right half lit, terminator ellipse bulges right for a crescent and left for a gibbous moon
  const d = `M0,${-r} A${r},${r} 0 0 1 0,${r} A${rx.toFixed(2)},${r} 0 0 ${lit < 0.5 ? 0 : 1} 0,${-r} Z`;
  return (
    <svg width={size} height={size} viewBox="-12 -12 24 24" role="img" aria-label={`Moon on Hijri day ${hijriDay}`}>
      <circle r={r} fill="#CBD7D4" />
      <path d={d} fill="#D9A62A" transform={waxing ? undefined : "scale(-1,1)"} />
    </svg>
  );
}
