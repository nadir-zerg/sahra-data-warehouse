import { after } from "next/server";
import { handle, type Update } from "@/lib/bot";
import { env } from "@/lib/env";

export const maxDuration = 60;

/** Telegram webhook. Answers at once (Telegram retries slow webhooks) and does the work after the response. */
export async function POST(req: Request) {
  const secret = env("TELEGRAM_WEBHOOK_SECRET");
  if (!secret || req.headers.get("x-telegram-bot-api-secret-token") !== secret) return new Response("forbidden", { status: 403 });
  let update: Update;
  try {
    update = await req.json();
  } catch {
    return new Response("bad request", { status: 400 });
  }
  after(async () => {
    try {
      await handle(update);
    } catch (e) {
      console.error("[sahra] telegram update failed:", e);
    }
  });
  return new Response("ok");
}
