# CLAUDE.md

Notes for AI coding assistants (and people) working on this repository.
Start with [README.md](README.md) for the overview and [warehouse/MODEL.md](warehouse/MODEL.md) for the model.

## Project in one paragraph

Sahra is a fictional Arab streaming service. `warehouse/` builds its PostgreSQL data warehouse from simulated, dirty CSV sources (`staging` → `etl` → `dw` → `mart`).
`web/` is a Next.js app on top of it: the Seen Chart (س) dashboard, the Ask Sahra chatbot, a remote MCP server at `/api/mcp`, and a Telegram bot.
Everything is simulated data, built for a university Data Warehouse & OLAP course.

## Layout

- `warehouse/generator/generate.py`: source generator, standard library only. Plants the nine stories in MODEL.md §4.
- `warehouse/sql/01…08_*.sql`: run in order by `warehouse/load.py`. `03_etl.sql` is the full load, `08_incremental.sql` the daily load (also scheduled with pg_cron).
- `warehouse/publish.py`: copies `dw`, `mart` and `etl` to the cloud database (`CLOUD_DATABASE_URL`), without staging.
- `web/lib/`: server code. `db.ts` (pool), `semantic.ts` (semantic layer and `guardSql`), `ask.ts` (chatbot), `llm.ts` (Gemini client), `mcp.ts` (MCP tools), `bot.ts` and `telegram.ts` (Telegram), `queries.ts`, `kpi.ts`, `alerts.ts`, `reports.ts`.
- `web/app/`: pages and API routes. `web/components/`: UI, grouped by page.
- `web/vercel.json`: region `fra1` and the two crons.

## Commands

```bash
python warehouse/generator/generate.py --out warehouse/data/source --scale 0.1   # quick test data
python warehouse/load.py                     # full build; --from schema|copy|etl|physical|marts
cd web && npm install && npm run dev         # http://localhost:3000
cd web && npm run lint && npm run build      # check before pushing
```

In SQL: `CALL etl.run_full_load();`, `CALL etl.run_incremental_load();`, `SELECT * FROM dw.check_hierarchies();`.

## Settings and secrets

- One `.env` at the repository root, read by `warehouse/*.py`, `scripts/telegram_setup.py` and, in local dev, `web/lib/env.ts` (which looks one level above `web/`).
- In the cloud the app reads `DATABASE_URL` (and optional `DATABASE_CA`) instead of the `PG*` settings.
- `.env.example` lists every key. When you add a setting, add it there without a value.
- Never commit `.env`, connection strings, API keys, bot tokens or the MCP token. Scripts must never print them.

## Rules that matter here

- **Additivity.** Respect `dw.measure_catalog`. Never SUM a rate or average; never SUM `active_subscribers` or `mrr_usd` across dates (take the period-end value or an average). The guard in `web/lib/semantic.ts` enforces this for model-written SQL; keep it in step with any new mart or measure.
- **Read marts first.** Dashboard and AI queries read `mart.*`. Use `dw.*` facts only when no mart has the grain, and filter `fact_viewing` on `date_key` so partition pruning works.
- **Schema changes go through the SQL files**, in order, so `load.py` can rebuild from scratch. If you add a mart, give it a unique index (needed for `REFRESH … CONCURRENTLY`), add it to the list in `etl.refresh_marts` (defined in `05_marts.sql` and redefined in `08_incremental.sql`, which wins), and describe it in the semantic layer.
- **The incremental load must stay idempotent:** a day's rows are deleted before they are loaded.
- **Free-plan limits.** The cloud database has 1 GB and 20 connections. Keep the pool small (`max: 3` in `db.ts`), and check `publish.py`'s size notes before adding large tables or indexes.
- **Public endpoints are rate-limited** (`web/lib/ratelimit.ts`, Chaos Mode's own limit). Keep a limit on any new route that calls the AI or runs heavy SQL.
- **Graceful when offline.** Pages show "not connected" when the database is unreachable; keep that behaviour.
- **Next.js version.** `web/` runs Next.js 16 with breaking changes; read `web/AGENTS.md` before changing app code.
- **Simulated data only.** Never add real people, real customer data or real company figures.

## Style

- UI copy is English, with French translations in `web/lib/i18n/fr.ts` (the English sentence is the key).
- The design tokens live in `web/app/globals.css`; see `docs/DESIGN_SYSTEM.md`.
- Comments explain why, in plain sentences. SQL files open with a header that says what they do and their entry point.
