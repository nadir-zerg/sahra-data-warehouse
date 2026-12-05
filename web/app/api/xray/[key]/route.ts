import { runXray, XRAY, type XrayKey } from "@/lib/warehouse";
import { limited } from "@/lib/ratelimit";

/** GET /api/xray/:key · runs one fixed question two ways under EXPLAIN ANALYZE and returns both plans. */
export async function GET(req: Request, ctx: RouteContext<"/api/xray/[key]">) {
  // each call runs real queries (one over the 2.4M-row fact), so a public link must not be able to loop it
  if (limited(req, "xray", 20)) return Response.json({ error: "Too many runs, try again in a few minutes." }, { status: 429 });
  const { key } = await ctx.params;
  if (!(key in XRAY)) return Response.json({ error: "unknown question" }, { status: 400 });
  try {
    return Response.json(await runXray(key as XrayKey));
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : "query failed" }, { status: 500 });
  }
}
