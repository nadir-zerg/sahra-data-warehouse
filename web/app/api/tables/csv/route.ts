import { csvOf, isTable, SPECS } from "@/lib/tables";
import { limited } from "@/lib/ratelimit";

export const maxDuration = 120;

/**
 * GET /api/tables/csv?t=dw.dim_customer            the whole table as CSV
 * GET /api/tables/csv?t=dw.fact_viewing&month=2026-11 one month of a big fact (about 70,000 rows)
 * The rows are streamed day by day, so a month never sits in memory at once.
 */
export async function GET(req: Request) {
  if (limited(req, "csv", 30)) return new Response("Too many downloads, try again in a few minutes.", { status: 429 });
  const u = new URL(req.url);
  const t = u.searchParams.get("t") ?? "";
  if (!isTable(t)) return new Response("unknown table", { status: 400 });
  const byDay = SPECS.find((s) => s.name === t)?.byDay;
  const month = u.searchParams.get("month");
  if (byDay && !(month && /^\d{4}-\d{2}$/.test(month))) return new Response("this fact is downloaded one month at a time: add &month=YYYY-MM", { status: 400 });

  const gen = csvOf(t, byDay ? month : null);
  const enc = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    async pull(ctrl) {
      try {
        const { value, done } = await gen.next();
        if (done) ctrl.close();
        else ctrl.enqueue(enc.encode(value));
      } catch (e) {
        console.error("[sahra] csv failed:", e);
        ctrl.error(e);
      }
    },
  });
  const file = `${t.replace(".", "_")}${byDay ? `_${month}` : ""}.csv`;
  return new Response(body, {
    headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="${file}"`, "cache-control": "no-store" },
  });
}
