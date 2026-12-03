import "server-only";
import { ask } from "./ask";
import { getAlerts, type Alert } from "./alerts";
import { computeKpis } from "./kpi";
import { LlmError } from "./llm";
import { getAsOf, getDaily } from "./queries";
import { esc, send, siteUrl, subscribers, typing } from "./telegram";

/** The Sahra Telegram bot: commands, the morning briefing and alerts. Every number comes from the warehouse marts. */

const ICON: Record<Alert["level"], string> = { critical: "🔴", warning: "🟠", info: "🔵" };

const button = (text: string, path = "/") => ({ reply_markup: { inline_keyboard: [[{ text, url: siteUrl() + path }]] } });

const HELP = [
  "<b>Commands</b>",
  "/today: the morning briefing (key numbers and alerts)",
  "/alerts: what looks unusual right now",
  "/ask <i>question</i>: ask the warehouse, in English or Arabic",
  "",
  "You can also just type a question, for example:",
  "<i>Which 5 countries watched the most hours last month?</i>",
  "<i>ما هي أكثر طريقة دفع تفشل في الجزائر؟</i>",
].join("\n");

function alertLines(alerts: Alert[], max = 6) {
  if (!alerts.length) return ["✅ No alerts: every rule is within its usual range."];
  const lines = alerts.slice(0, max).map((a) => `${ICON[a.level]} <b>${esc(a.title)}</b>\n${esc(a.detail)}`);
  if (alerts.length > max) lines.push(`…and ${alerts.length - max} more: /alerts`);
  return lines;
}

/** The morning briefing: the same eight KPIs as the Overview page, then the alerts. */
export async function briefing(): Promise<string> {
  const [rows, asOf, alerts] = await Promise.all([getDaily(), getAsOf(), getAlerts()]);
  const day = new Date(asOf.date + "T00:00:00Z").toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
  const kpis = computeKpis(rows).map((k) => {
    const flat = k.delta === null || Math.abs(k.delta) < (k.deltaText.includes("pts") ? 0.0005 : 0.005);
    const good = flat ? null : (k.delta! > 0) === k.upIsGood;
    const mark = flat ? "→" : k.delta! > 0 ? "▲" : "▼";
    return `• ${esc(k.label)}: <b>${esc(k.value)}</b>  ${mark} ${esc(k.deltaText)}${good === null ? "" : good ? " ✓" : " ⚠️"}`;
  });
  const n = alerts.length;
  return [
    `🌙 <b>Sahra · morning briefing</b>`,
    `${esc(day)} · ${esc(asOf.hijri)}`,
    "",
    ...kpis,
    "<i>Changes are against the 30 days before. ✓ better, ⚠️ worse.</i>",
    "",
    `<b>Alerts</b>${n ? ` (${n})` : ""}`,
    ...alertLines(alerts),
  ].join("\n");
}

function table(columns: string[], rows: Record<string, unknown>[]) {
  const cols = columns.slice(0, 4);
  const cell = (v: unknown) => {
    const s = typeof v === "number" ? (Number.isInteger(v) ? v.toLocaleString("en-US") : v.toLocaleString("en-US", { maximumFractionDigits: 2 }))
      : v == null ? "–" : String(v);
    return s.length > 16 ? s.slice(0, 15) + "…" : s;
  };
  const body = rows.slice(0, 8).map((r) => cols.map((c) => cell(r[c])));
  const head = cols.map((c) => (c.length > 16 ? c.slice(0, 15) + "…" : c));
  const w = cols.map((_, i) => Math.max(head[i].length, ...body.map((r) => r[i].length)));
  const line = (r: string[]) => r.map((x, i) => (i === 0 ? x.padEnd(w[i]) : x.padStart(w[i]))).join("  ");
  const more = rows.length > 8 ? `\n… ${rows.length - 8} more rows` : "";
  return `<pre>${esc([line(head), ...body.map(line)].join("\n"))}${esc(more)}</pre>`;
}

// a light per-chat limit so one chat cannot use up the AI quota
const hits = new Map<string, number[]>();
function limited(chat: string) {
  const now = Date.now();
  const recent = (hits.get(chat) ?? []).filter((t) => now - t < 10 * 60_000);
  recent.push(now);
  hits.set(chat, recent);
  return recent.length > 20;
}

async function answer(chatId: number, question: string) {
  if (limited(String(chatId))) return send(chatId, "Too many questions from this chat. Wait a few minutes.");
  await typing(chatId);
  const t0 = Date.now();
  try {
    const r = await ask(question.slice(0, 500), []);
    const parts = [r.title ? `<b>${esc(r.title)}</b>` : "", esc(r.answer)];
    if (r.rows?.length && r.columns && r.rows.length > 1) parts.push(table(r.columns, r.rows));
    if (r.attempts.some((a) => a.by === "guard")) parts.push("🛡️ <i>The additivity guard rejected a first query and the assistant rewrote it.</i>");
    if (r.sql) parts.push(`<blockquote expandable><b>SQL</b>\n${esc(r.sql)}</blockquote>`);
    parts.push(`<i>AI-generated · ${esc(r.model)} · ${((Date.now() - t0) / 1000).toFixed(1)} s · read-only query on the warehouse</i>`);
    await send(chatId, parts.filter(Boolean).join("\n\n"));
  } catch (e) {
    console.error("[sahra] bot ask failed:", e);
    await send(chatId, e instanceof LlmError ? `⚠️ ${esc(e.message)}` : "⚠️ Something went wrong while answering. Try again.");
  }
}

export type Update = { message?: { chat: { id: number; type: string }; text?: string; from?: { first_name?: string } } };

/** Handles one Telegram update. */
export async function handle(u: Update) {
  const m = u.message;
  if (!m?.text) return;
  const chatId = m.chat.id;
  const text = m.text.trim();
  const [cmdRaw, ...rest] = text.split(/\s+/);
  const cmd = cmdRaw.startsWith("/") ? cmdRaw.slice(1).split("@")[0].toLowerCase() : null;
  const arg = rest.join(" ").trim();

  switch (cmd) {
    case "start": {
      const subscribed = subscribers().includes(String(chatId));
      return send(chatId, [
        `🌙 <b>Salam${m.from?.first_name ? " " + esc(m.from.first_name) : ""}!</b> I am Sahra's warehouse bot.`,
        "I read the same PostgreSQL warehouse as the dashboard: 2.4 million viewing sessions across 22 Arab countries.",
        "",
        HELP,
        "",
        subscribed
          ? "✅ This chat receives the morning briefing and the alerts."
          : `This chat's id is <code>${chatId}</code>. Add it to TELEGRAM_CHAT_IDS to receive the morning briefing and the alerts here.`,
      ].join("\n"), button("Open the dashboard"));
    }
    case "help":
      return send(chatId, HELP);
    case "today":
    case "briefing":
      await typing(chatId);
      return send(chatId, await briefing(), button("Open the dashboard"));
    case "alerts": {
      await typing(chatId);
      const alerts = await getAlerts();
      return send(chatId, [`<b>Alerts</b> · ${alerts.length || "none"}`, ...alertLines(alerts, 12)].join("\n\n"), button("Open Operations", "/operations"));
    }
    case "ask":
      if (!arg) return send(chatId, "Write the question after /ask, for example:\n<code>/ask Which genres have the best completion rate?</code>");
      return answer(chatId, arg);
    case null:
      // plain text in a private chat is a question; in groups the bot only reacts to commands
      if (m.chat.type === "private") return answer(chatId, text);
      return;
    default:
      return send(chatId, `I do not know /${esc(cmd)}.\n\n${HELP}`);
  }
}

/** Sends the briefing (or only the alerts) to every subscribed chat. */
export async function broadcast(kind: "briefing" | "alerts") {
  const chats = subscribers();
  if (!chats.length) return { sent: 0, note: "TELEGRAM_CHAT_IDS is empty" };
  let text: string;
  if (kind === "briefing") text = await briefing();
  else {
    const alerts = (await getAlerts()).filter((a) => a.level === "critical");
    if (!alerts.length) return { sent: 0, note: "no critical alerts" };
    text = ["🚨 <b>Sahra alert</b>", "", ...alertLines(alerts)].join("\n\n");
  }
  let sent = 0;
  for (const c of chats) {
    try { await send(c, text, button("Open the dashboard")); sent++; } catch (e) { console.error("[sahra] broadcast to", c, "failed:", e); }
  }
  return { sent };
}
