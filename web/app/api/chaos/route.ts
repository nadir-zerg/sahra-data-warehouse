import { CHAOS_KINDS, runChaos, type ChaosKind } from "@/lib/chaos";

/** POST /api/chaos · runs Chaos Mode (read-only) and returns what the ETL rules caught. */
export const maxDuration = 30;

const hits = new Map<string, number[]>();
function limited(ip: string) {
  const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < 60_000);
  recent.push(now);
  hits.set(ip, recent);
  return recent.length > 12;
}

export async function POST(req: Request) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  if (limited(ip)) return Response.json({ error: "Too many runs. Wait a minute." }, { status: 429 });
  const body = (await req.json().catch(() => ({}))) as { rows?: unknown; level?: unknown; kinds?: unknown; seed?: unknown };
  const rows = [200, 1000, 5000].includes(Number(body.rows)) ? Number(body.rows) : 1000;
  const level = Math.min(3, Math.max(0, Number(body.level) || 1));
  const kinds = Array.isArray(body.kinds) ? body.kinds.filter((k): k is ChaosKind => CHAOS_KINDS.includes(k as ChaosKind)) : CHAOS_KINDS;
  const seed = Math.floor(Math.abs(Number(body.seed) || 0)) % 1000;
  try {
    return Response.json(await runChaos(rows, level, kinds, seed));
  } catch (e) {
    console.error("[sahra] chaos failed:", e);
    return Response.json({ error: "The chaos run failed. Try again." }, { status: 500 });
  }
}
