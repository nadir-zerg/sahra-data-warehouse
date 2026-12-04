import { revalidateTag } from "next/cache";
import { broadcast } from "@/lib/bot";
import { env } from "@/lib/env";

export const maxDuration = 60;

/** Vercel Cron (vercel.json) calls this every morning; it sends the briefing to the subscribed chats. */
export async function GET(req: Request) {
  const secret = env("CRON_SECRET");
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) return new Response("forbidden", { status: 403 });
  const kind = new URL(req.url).searchParams.get("kind") === "alerts" ? "alerts" : "briefing";
  // the warehouse loaded yesterday at 05:00 UTC (pg_cron): drop cached mart reads so the briefing sees it
  revalidateTag("marts", { expire: 0 });
  try {
    return Response.json(await broadcast(kind));
  } catch (e) {
    console.error("[sahra] daily broadcast failed:", e);
    return Response.json({ error: "broadcast failed" }, { status: 500 });
  }
}
