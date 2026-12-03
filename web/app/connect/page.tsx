import { ArrowRight, Check, X } from "lucide-react";
import { ClientGuides, CopyField, TestConnection, type Guide } from "@/components/connect/Connect";
import { env } from "@/lib/env";
import { siteUrl } from "@/lib/telegram";

export const metadata = { title: "Connect your AI" };

const TOOLS = [
  { name: "describe_warehouse", does: "Reads the semantic layer: marts, facts, grain, columns and measure rules.", idea: "Semantic layer" },
  { name: "run_sql", does: "Runs one checked SELECT, read-only, 8 s timeout, up to 500 rows.", idea: "OLAP queries" },
  { name: "explain_sql", does: "Shows the plan PostgreSQL chose: indexes, time, partitions scanned.", idea: "Partitioning, indexes" },
  { name: "get_kpis", does: "The 8 Overview numbers against the 30 days before, with their SQL.", idea: "Semi-additive stocks" },
  { name: "get_alerts", does: "What looks unusual now: the same rules as the Telegram bot.", idea: "Slice and dice" },
  { name: "measure_catalog", does: "Which measures may be summed, over which dimensions.", idea: "Additivity" },
  { name: "check_hierarchies", does: "Members per level and children with two parents.", idea: "Hierarchies" },
  { name: "compare_mart_vs_fact", does: "The X-Ray: one question on a mart and on 2.4 M sessions.", idea: "Materialized views" },
];

const QUESTIONS = [
  "Which 5 countries watched the most hours in 2025? Then show me the query plan.",
  "Why is the Libya carrier billing alert firing?",
  "Add up active subscribers over all of November.",
  "Prove that partitioning matters.",
  "ما هي أكثر طريقة دفع تفشل في الجزائر؟",
];

const FLOW = [
  { t: "You ask", d: "in your AI app, in English or Arabic." },
  { t: "Your AI writes SQL", d: "after reading the semantic layer with describe_warehouse." },
  { t: "Sahra checks it", d: "one SELECT, allowed tables only, and the additivity guard. A wrong query comes back with the reason." },
  { t: "PostgreSQL answers", d: "in a READ ONLY transaction. Your AI explains the rows it got." },
];

function guides(link: string): Guide[] {
  const b = (s: string) => `<span class="font-medium text-ink">${s}</span>`;
  return [
    { id: "claude", name: "Claude", steps: [
      `Open ${b("Settings → Connectors")} on claude.ai or in Claude Desktop.`,
      `Click ${b("Add custom connector")}, name it ${b("Sahra")}, and paste the link above.`,
      `In a chat, open the ${b("+")} menu, turn Sahra on, and ask a question.`,
    ] },
    { id: "chatgpt", name: "ChatGPT", steps: [
      `Open ${b("Settings → Apps & Connectors → Advanced")} and turn on ${b("Developer mode")}.`,
      `Click ${b("Create")}, name it ${b("Sahra")}, paste the link as the MCP server URL, and choose ${b("No authentication")} (the key is already in the link).`,
      `In a new chat, pick ${b("Developer mode")}, add the Sahra connector, and ask a question.`,
    ] },
    { id: "code", name: "Claude Code", steps: [`Run this once in a terminal, then ask Claude Code about Sahra's data.`],
      code: `claude mcp add --transport http sahra "${link}"` },
    { id: "cursor", name: "Cursor", steps: [`Open ${b("Settings → MCP → Add new MCP server")}, or edit ${b("~/.cursor/mcp.json")}:`],
      code: JSON.stringify({ mcpServers: { sahra: { url: link } } }, null, 2) },
    { id: "vscode", name: "VS Code", steps: [`Create ${b(".vscode/mcp.json")} in your project, then start the server from the file and use Copilot in Agent mode:`],
      code: JSON.stringify({ servers: { sahra: { type: "http", url: link } } }, null, 2) },
    { id: "gemini", name: "Gemini CLI", steps: [`Add this to ${b("~/.gemini/settings.json")}, then run ${b("gemini")} and type ${b("/mcp")} to check:`],
      code: JSON.stringify({ mcpServers: { sahra: { httpUrl: link } } }, null, 2) },
  ];
}

export default function ConnectPage() {
  const key = env("MCP_TOKEN");
  const url = `${siteUrl()}/api/mcp`;
  const link = key ? `${url}?key=${key}` : url;
  const local = key ? `/api/mcp?key=${key}` : "/api/mcp";

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <header className="rise">
        <p className="text-[13px] text-ink-2">Connect your AI · MCP server</p>
        <h1 className="mt-3 text-[28px] font-normal leading-[1.15] tracking-[-0.015em] sm:text-[36px]">
          Plug Sahra&apos;s warehouse <span className="font-semibold text-amber">into the AI you already use.</span>
        </h1>
        <p className="mt-3 max-w-2xl text-[14.5px] leading-relaxed text-ink-2">
          Sahra speaks MCP, the Model Context Protocol: an open standard that lets an AI app call outside tools. Paste one
          link into Claude, ChatGPT, Cursor or VS Code, and your AI can query the same PostgreSQL warehouse as this dashboard.
        </p>
      </header>

      <section className="card p-5 sm:p-6">
        <h2 className="text-[16px] font-semibold">Your link</h2>
        <p className="mt-1 text-[13.5px] text-ink-2">Copy it into your AI app. It already carries the access key.</p>
        <div className="mt-4"><CopyField value={link} big /></div>
        <div className="mt-4"><TestConnection url={local} /></div>
        <p className="mt-4 text-[12.5px] leading-relaxed text-ink-3">
          Read-only: no query can change data. The data is fictional, and each address is limited to 60 calls a minute.
          For clients that prefer a header, use <code className="font-mono">{url}</code> with <code className="font-mono">Authorization: Bearer &lt;key&gt;</code>.
        </p>
      </section>

      <div className="grid gap-6 lg:grid-cols-5">
        <section className="card p-5 sm:p-6 lg:col-span-3">
          <h2 className="text-[16px] font-semibold">Set it up in your AI</h2>
          <div className="mt-4"><ClientGuides guides={guides(link)} /></div>
        </section>

        <section className="card p-5 sm:p-6 lg:col-span-2">
          <h2 className="text-[16px] font-semibold">How it works</h2>
          <ol className="mt-4 space-y-4">
            {FLOW.map((f, i) => (
              <li key={f.t} className="flex gap-3">
                <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-side text-[12.5px] font-semibold text-white">{i + 1}</span>
                <p className="text-[14px] leading-relaxed"><span className="font-medium">{f.t}</span> <span className="text-ink-2">{f.d}</span></p>
              </li>
            ))}
          </ol>
          <p className="mt-5 rounded-2xl bg-surface-2 p-4 text-[13px] leading-relaxed text-ink-2">
            No AI runs on Sahra&apos;s side. Your AI does the thinking; the warehouse checks and runs the query. Ask Sahra and the
            Telegram bot use Gemini on our server instead, with the same guard.
          </p>
        </section>
      </div>

      <section className="card p-5 sm:p-6">
        <h2 className="text-[16px] font-semibold">What your AI can do</h2>
        <p className="mt-1 text-[13.5px] text-ink-2">Eight read-only tools, plus two ready prompts: morning_briefing and investigate.</p>
        <ul className="mt-5 grid gap-3 sm:grid-cols-2">
          {TOOLS.map((t) => (
            <li key={t.name} className="rounded-2xl border border-line p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <code className="font-mono text-[13px] font-semibold">{t.name}</code>
                <span className="rounded-full bg-accent-soft px-2.5 py-0.5 text-[11.5px] font-medium text-amber">{t.idea}</span>
              </div>
              <p className="mt-2 text-[13.5px] leading-relaxed text-ink-2">{t.does}</p>
            </li>
          ))}
        </ul>
      </section>

      <div className="grid gap-6 lg:grid-cols-5">
        <section className="card p-5 sm:p-6 lg:col-span-3">
          <h2 className="text-[16px] font-semibold">Try asking</h2>
          <ul className="mt-4 space-y-2">
            {QUESTIONS.map((q) => (
              <li key={q} className="flex gap-2.5 text-[14px] leading-relaxed" dir="auto">
                <ArrowRight size={16} className="mt-1 shrink-0 text-amber" aria-hidden />{q}
              </li>
            ))}
          </ul>
          <p className="mt-4 text-[13px] text-ink-3">The third one is a trap: subscribers are a stock, so the guard refuses the sum and your AI switches to the month-end value.</p>
        </section>

        <section className="card p-5 sm:p-6 lg:col-span-2">
          <h2 className="text-[16px] font-semibold">Works with</h2>
          <ul className="mt-4 space-y-2 text-[14px]">
            {["Claude (claude.ai, Desktop, Code)", "ChatGPT (Developer mode)", "Cursor, VS Code, Windsurf", "Gemini CLI"].map((x) => (
              <li key={x} className="flex items-center gap-2"><Check size={16} className="text-good" aria-hidden />{x}</li>
            ))}
            <li className="flex items-center gap-2 text-ink-3"><X size={16} className="text-critical" aria-hidden />Chat apps without MCP connectors</li>
          </ul>
        </section>
      </div>
    </div>
  );
}
