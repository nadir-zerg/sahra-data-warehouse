import "server-only";
import { env } from "./env";

/** Minimal Telegram Bot API client. Messages use HTML parse mode, so every value must go through esc(). */

export class TelegramError extends Error {}

export function botToken() {
  return env("TELEGRAM_BOT_TOKEN");
}

/** Chats that receive the daily summary and alerts (comma-separated ids). */
export function subscribers(): string[] {
  return (env("TELEGRAM_CHAT_IDS") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
}

export function siteUrl() {
  return (env("SITE_URL", "https://sahra-seen-chart.vercel.app") ?? "").replace(/\/$/, "");
}

export const esc = (s: unknown) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export async function tg<T = unknown>(method: string, body: Record<string, unknown>): Promise<T> {
  // local testing without a bot: print what would be sent
  if (env("TELEGRAM_DRY_RUN") === "1") {
    if (method === "sendMessage") console.log(`[sahra] telegram → ${body.chat_id}
${body.text}
`);
    return {} as T;
  }
  const token = botToken();
  if (!token) throw new TelegramError("TELEGRAM_BOT_TOKEN is not set");
  const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(15_000),
  });
  const j = (await res.json().catch(() => ({}))) as { ok?: boolean; result?: T; description?: string };
  if (!j.ok) throw new TelegramError(`Telegram ${method} failed: ${j.description ?? res.status}`);
  return j.result as T;
}

/** Sends HTML text, split at line breaks below Telegram's 4096-character limit. */
export async function send(chatId: string | number, html: string, extra: Record<string, unknown> = {}) {
  const parts: string[] = [];
  let cur = "";
  for (const line of html.split("\n")) {
    if ((cur + "\n" + line).length > 3900 && cur) { parts.push(cur); cur = line; } else cur = cur ? cur + "\n" + line : line;
  }
  if (cur) parts.push(cur);
  for (const [i, text] of parts.entries()) {
    await tg("sendMessage", {
      chat_id: chatId, text, parse_mode: "HTML", link_preview_options: { is_disabled: true },
      ...(i === parts.length - 1 ? extra : {}),
    });
  }
}

export async function typing(chatId: string | number) {
  await tg("sendChatAction", { chat_id: chatId, action: "typing" }).catch(() => {});
}
