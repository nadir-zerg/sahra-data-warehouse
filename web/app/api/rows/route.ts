import { getFactRows } from "@/lib/rows";

/** One page of dw.fact_viewing for one day: /api/rows?day=20261203&page=0 (read-only, 50 rows). */
export async function GET(req: Request) {
  const u = new URL(req.url);
  const day = Number(u.searchParams.get("day"));
  const page = Math.max(0, Math.min(10_000, Number(u.searchParams.get("page") ?? 0) || 0));
  if (!Number.isInteger(day) || day < 20000101 || day > 21001231) return Response.json({ error: "day must be YYYYMMDD" }, { status: 400 });
  try {
    return Response.json(await getFactRows(day, page));
  } catch (e) {
    console.error("[sahra] rows failed:", e);
    return Response.json({ error: "warehouse unavailable" }, { status: 500 });
  }
}
