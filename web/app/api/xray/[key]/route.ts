import { runXray, XRAY, type XrayKey } from "@/lib/warehouse";

/** GET /api/xray/:key · runs one fixed question two ways under EXPLAIN ANALYZE and returns both plans. */
export async function GET(_req: Request, ctx: RouteContext<"/api/xray/[key]">) {
  const { key } = await ctx.params;
  if (!(key in XRAY)) return Response.json({ error: "unknown question" }, { status: 400 });
  try {
    return Response.json(await runXray(key as XrayKey));
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : "query failed" }, { status: 500 });
  }
}
