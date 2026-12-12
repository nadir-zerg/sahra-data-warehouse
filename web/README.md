# Seen Chart (س): the web app

The Next.js app on top of the Sahra data warehouse: the dashboard, the Ask Sahra chatbot, the MCP server and the Telegram bot.
See the [main README](../README.md) for the whole project, and [AGENTS.md](AGENTS.md) before changing app code (Next.js 16).

## Run

```bash
npm install
npm run dev      # http://localhost:3000
npm run lint
npm run build
```

In local dev, settings come from `../.env` (the repository root), read by `lib/env.ts`.
Build the warehouse first (`python ../warehouse/load.py`). Without a database, pages show "not connected".

## Pages

| Route | Page |
|---|---|
| `/` | Overview: the CEO's morning view |
| `/map` | Arab World Map (3D, deck.gl) |
| `/audience` | Audience & Content: Ramadan clock, Eid wave, content value |
| `/operations` | Operations: incidents, CDN health, the Android TV release |
| `/finance` | Finance: MRR by plan, exchange rates, failed payments |
| `/ask` | Ask Sahra chatbot |
| `/connect` | Connect your AI: MCP setup and a live connection test |
| `/lab` | What-If simulator and Chaos Mode |
| `/warehouse` | Under the hood: pipeline, constellation, ETL run, X-Ray |
| `/warehouse/tables` | All the tables, browsable |
| `/presentation` | The defense deck |

## API routes

| Route | What it does |
|---|---|
| `POST /api/ask`, `/api/ask/explain` | Chatbot answer and its explanation (rate-limited) |
| `/api/mcp` | Remote MCP server, protected by `MCP_TOKEN` when it is set (see `../docs/MCP.md`) |
| `POST /api/chaos` | Chaos Mode, read-only (rate-limited) |
| `/api/xray/[key]` | X-Ray: one question on a mart and on the fact table |
| `/api/tables`, `/api/tables/csv` | Browse and download warehouse tables (downloads rate-limited) |
| `/api/incidents/[id]/timeline` | Drill down from an incident into its sessions |
| `/api/telegram` | Telegram webhook (checks `TELEGRAM_WEBHOOK_SECRET`) |
| `/api/telegram/daily` | Daily briefing, called by Vercel Cron (needs `CRON_SECRET`) |
| `/api/etl/fresh` | Expires cached marts after the nightly load, called by Vercel Cron (needs `CRON_SECRET`) |

## Environment

| Variable | Used for |
|---|---|
| `DATABASE_URL`, `DATABASE_CA` | Cloud database in production; otherwise `PGHOST`, `PGPORT`, `PGUSER`, `PGPASSWORD`, `PGDATABASE` |
| `GEMINI_API_KEY`, `GEMINI_MODEL`, `GEMINI_FALLBACK_MODELS` | Ask Sahra |
| `TELEGRAM_BOT_TOKEN`, `TELEGRAM_WEBHOOK_SECRET`, `TELEGRAM_CHAT_IDS`, `TELEGRAM_DRY_RUN` | Telegram bot |
| `CRON_SECRET` | Vercel Cron routes |
| `MCP_TOKEN` | MCP server |
| `SITE_URL` | Links in Telegram messages |

Deployed on Vercel (`fra1`); the crons are in `vercel.json`.
