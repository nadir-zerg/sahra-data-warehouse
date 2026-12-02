import { getIncidentTimeline } from "@/lib/ops";

/** GET /api/incidents/:id/timeline · 10-minute buckets read straight from the fact table (drill-through). */
export async function GET(_req: Request, ctx: RouteContext<"/api/incidents/[id]/timeline">) {
  const { id } = await ctx.params;
  if (!/^INC-[0-9-]+$/.test(id)) return Response.json({ error: "bad incident id" }, { status: 400 });
  const t0 = performance.now();
  const data = await getIncidentTimeline(id);
  if (!data) return Response.json({ error: "not found" }, { status: 404 });
  return Response.json({ ...data, ms: Math.round(performance.now() - t0) });
}
