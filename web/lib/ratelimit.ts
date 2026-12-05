import "server-only";

/** A light per-instance limit so a public link cannot burn the AI quota. */
const hits = new Map<string, number[]>();

export function limited(req: Request, bucket: string, max: number, windowMs = 10 * 60_000) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  const k = `${bucket}:${ip}`;
  const now = Date.now();
  const recent = (hits.get(k) ?? []).filter((t) => now - t < windowMs);
  recent.push(now);
  hits.set(k, recent);
  return recent.length > max;
}
