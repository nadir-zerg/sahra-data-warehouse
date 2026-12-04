import { revalidateTag } from "next/cache";
import { env } from "@/lib/env";
import { q } from "@/lib/db";

export const maxDuration = 30;

/**
 * Vercel Cron (vercel.json) calls this at 06:30 UTC, after the database's own daily load (pg_cron, 05:00 UTC,
 * CALL etl.run_incremental_load()). It expires the cached mart reads so the dashboard and the 07:00 briefing
 * show the new day, and reports the last day in the warehouse and the last load run.
 */
export async function GET(req: Request) {
  const secret = env("CRON_SECRET");
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) return new Response("forbidden", { status: 403 });
  revalidateTag("marts", { expire: 0 });
  const [r] = await q<{ asOf: string; run: number; type: string; status: string; finished: string | null }>(`
    SELECT (SELECT max(full_date)::text FROM mart.mv_daily_kpi) "asOf", run_id run, run_type "type", status,
           finished_at::text finished
    FROM etl.load_run ORDER BY run_id DESC LIMIT 1`);
  return Response.json(r);
}
