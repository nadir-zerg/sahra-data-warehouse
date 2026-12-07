import { getPage, isTable, rowOfDate } from "@/lib/tables";
import { limited } from "@/lib/ratelimit";

/**
 * GET /api/tables?t=dw.fact_viewing&from=0          one page (100 rows) from global row `from`
 * GET /api/tables?t=dw.fact_viewing&date=2026-12-04 the page that starts at the first row of that date
 * Read-only; only the whitelisted tables of lib/tables.ts can be named.
 */
export async function GET(req: Request) {
  if (limited(req, "tables", 600)) return Response.json({ error: "Too many requests, try again in a few minutes." }, { status: 429 });
  const u = new URL(req.url);
  const t = u.searchParams.get("t") ?? "";
  if (!isTable(t)) return Response.json({ error: "unknown table" }, { status: 400 });
  try {
    let from = Math.max(0, Math.floor(Number(u.searchParams.get("from") ?? 0) || 0));
    const date = u.searchParams.get("date");
    if (date) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return Response.json({ error: "date must be YYYY-MM-DD" }, { status: 400 });
      from = (await rowOfDate(t, date)) ?? 0;
    }
    return Response.json(await getPage(t, from));
  } catch (e) {
    console.error("[sahra] tables failed:", e);
    return Response.json({ error: "warehouse unavailable" }, { status: 500 });
  }
}
