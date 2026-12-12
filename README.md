# Sahra · Seen Chart (س)

A data warehouse and decision dashboard for **Sahra**, a fictional Arab streaming service (films and series) in the 22 Arab League countries.
Built for the Data Warehouse & OLAP course, USTHB M1.

All people, titles, prices and events are simulated.

- **Live dashboard:** https://sahra-seen-chart.vercel.app
- **Remote MCP server:** `https://sahra-seen-chart.vercel.app/api/mcp` (see [docs/MCP.md](docs/MCP.md))

## What's inside

| Part | What it is | Where |
|---|---|---|
| Source generator | Simulates Sahra's operational systems (CRM, billing, player, CDN, incidents) as dirty CSV files, with nine planted business stories | `warehouse/generator/` |
| Data warehouse | PostgreSQL 18, four schemas: `staging` → `etl` → `dw` → `mart`. Constellation schema with 5 fact tables and 10 conformed dimensions | `warehouse/sql/` |
| ETL | PL/pgSQL procedures with a step-by-step load log and a rejects table; a full load plus a daily incremental load scheduled with pg_cron | `warehouse/sql/03_etl.sql`, `08_incremental.sql` |
| Dashboard | Next.js app, PC and mobile, in English and French: Overview, 3D Arab World Map, Audience & Content, Operations, Finance, Under the hood, All the tables | `web/` |
| Ask Sahra | Chatbot: question → SQL over a semantic layer → additivity guard → answer, chart and SQL (Gemini) | `web/app/ask`, `web/lib/ask.ts`, `web/lib/semantic.ts` |
| MCP server | The warehouse as read-only MCP tools for any AI client; the client's model writes the SQL, the server checks and runs it | `web/app/api/mcp`, `web/lib/mcp.ts` |
| Telegram bot | Morning briefing, alerts, `/today`, `/weekly`, `/monthly`, `/alerts`, `/ask` | `web/lib/bot.ts`, `web/app/api/telegram` |
| Lab | What-If simulator and Chaos Mode (inject dirty rows and watch the ETL rules catch them, read-only) | `web/app/lab` |
| Presentation | The scroll-driven deck used for the defense | `web/app/presentation` |
| Brand | Logo, colours and guidelines for Seen Chart (س) | `brand/final/` |

## The warehouse in one picture

```
 Sources (CSV)            staging (raw text)      dw (constellation)              mart (materialized views)
 CRM, billing, player ──▶ stg tables      ──ETL──▶ 10 dimensions, 5 facts  ──▶     8 marts for the dashboard
 CDN, incidents, refs                     │        surrogate keys, SCD2
                                          └──▶ etl.load_log, etl.rejects (data quality and lineage)
```

| Fact table | Type | Grain |
|---|---|---|
| `fact_viewing` | Transaction | one playback session (2.4 M rows, 44 monthly partitions) |
| `fact_payment` | Transaction | one payment attempt |
| `fact_subscription_daily` | Periodic snapshot | day × plan × city |
| `fact_server_health` | Periodic snapshot | hour × CDN server |
| `fact_incident` | Accumulating snapshot | one incident (started → detected → resolved) |

Every measure's additivity (additive, semi-additive, non-additive) is recorded in `dw.measure_catalog`.
The chatbot and the MCP server read it and refuse wrong totals, such as summing subscribers across days.

The full model, the hierarchies, the planted stories and the physical design are in [warehouse/MODEL.md](warehouse/MODEL.md).

## Run it locally

You need PostgreSQL 18 (16 and 17 also work), Python 3, and Node.js 20 or later.

1. **Settings.** Copy `.env.example` to `.env` at the repository root and fill in at least `PGPASSWORD`. Never commit `.env`.
2. **Generate the source data** (about 6 minutes at full size; pure standard library):
   ```bash
   python warehouse/generator/generate.py --out warehouse/data/source            # full size
   python warehouse/generator/generate.py --out warehouse/data/source --scale 0.1 # quick test
   ```
3. **Build the warehouse** (schemas → COPY into staging → ETL → indexes → marts):
   ```bash
   python warehouse/load.py
   python warehouse/load.py --from etl   # re-run from a step: schema | copy | etl | physical | marts
   ```
4. **Run the dashboard:**
   ```bash
   cd web
   npm install
   npm run dev
   ```
   Open http://localhost:3000. In local dev the app reads the `PG*` settings from the root `.env`.
   Without a database, every page shows "not connected" instead of failing.

New days arrive with the incremental load: `CALL etl.run_incremental_load();`

## Deployment

- **Database:** a copy of `dw`, `mart` and `etl` on Aiven's free PostgreSQL plan (Frankfurt). `python warehouse/publish.py` copies it from the local build to `CLOUD_DATABASE_URL`, leaving out the raw staging tables and four large unused indexes so it fits in 1 GB.
- **Daily load:** pg_cron in the database runs `etl.run_incremental_load()` at 05:00 UTC.
- **Website:** Vercel (`fra1`), deployed on every push to `main`. It reads `DATABASE_URL` (and optionally `DATABASE_CA`).
- **Vercel Cron:** `/api/etl/fresh` at 06:30 UTC refreshes the cached marts; `/api/telegram/daily` at 07:00 UTC sends the morning briefing.

The environment variables are listed, without values, in [.env.example](.env.example).

## Repository map

```
.
├── warehouse/
│   ├── generator/generate.py   simulated source systems (CSV)
│   ├── sql/01…08_*.sql         schemas, model, ETL, physical design, marts, course concepts, incremental load
│   ├── load.py                 builds the warehouse end to end
│   ├── publish.py              copies it to the cloud database
│   └── MODEL.md                the warehouse model
├── web/                        Next.js dashboard, chatbot, MCP server, Telegram bot
├── scripts/telegram_setup.py   registers the Telegram webhook and command menu
├── brand/                      logo concepts and the final brand kit
├── docs/
│   ├── PRD.md                  what the product is for and what it must do
│   ├── MCP.md                  how to connect an AI client to the warehouse
│   ├── DESIGN_SYSTEM.md        the dashboard's design system ("Liquid Oasis")
│   ├── PROGRESS_AR.md          progress and course mapping (Arabic, 3 Dec)
│   └── presentation-script-ar.md
├── REPORT.md                   progress report, English and Arabic (snapshot of 2 Dec)
├── CLAUDE.md                   notes for AI coding assistants working on this repo
└── reset-postgres-password.ps1 Windows helper for the local PostgreSQL password
```

`REPORT.md` and `docs/PROGRESS_AR.md` are dated snapshots. Several items they list as remaining (the chatbot, the MCP server, the Telegram bot, the Lab) have since been built.
