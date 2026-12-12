# Product requirements: Sahra · Seen Chart (س)

*Data Warehouse & OLAP project, USTHB M1. Written after the build, to describe what the product is for and what it does.*

## 1. Context

Sahra is a fictional Arab streaming service (films and series) operating in the 22 Arab League countries.
Its data lives in separate operational systems: the CRM, billing, the video player, the CDN and the incident tracker.
Each system names things its own way (country names in 49 spellings, decimal commas in amounts, duplicated sessions), so nobody can see the whole business in one place.

The CEO asked for **one place to see the whole company**, and for answers that can be trusted.

The course asks for a data warehouse of more than 1 million rows, with a multidimensional model, an ETL, a physical design, OLAP queries, and a mandatory AI chatbot.

## 2. Goals

1. Integrate every source into one warehouse with clean, conformed dimensions.
2. Model the business with the course's concepts: facts of every type, hierarchies, a slowly changing dimension, measure additivity.
3. Make the warehouse fast enough for an interactive dashboard, and show why it is fast.
4. Give each role a page that answers its question.
5. Let anyone ask the data a question in plain English or Arabic, and never get a wrong total.

### Non-goals

- Real customer data: everything is simulated.
- Writing back to source systems: the warehouse is read-only between loads.
- User accounts or permissions on the dashboard: it is a public demo.

## 3. Users and their questions

| User | Question | Page |
|---|---|---|
| CEO | How is the company doing today, compared with last year? Where do we grow and where do we lose? | Overview, Arab World Map |
| Content and marketing | When do people watch? What happens after Eid? Which titles are worth what they cost? | Audience & Content |
| Technical team | Is the service up? What caused the incidents, and how fast did we react? | Operations |
| Finance | What do we really earn? What do exchange rates take? Why do payments fail? | Finance |
| Professor and jury | How is the warehouse built, and why is it fast? | Under the hood, All the tables |
| Any manager | A question the pages don't answer | Ask Sahra, Telegram bot, MCP |

## 4. Requirements

### 4.1 Source data
- Simulate the operational systems as CSV files, with realistic dirty data: inconsistent country and city names, duplicates, impossible durations, unknown IDs, decimal commas.
- Plant nine business stories the dashboard and the AI must be able to find (listed in [warehouse/MODEL.md](../warehouse/MODEL.md) §4), such as the Ramadan peak, the churn after Eid and the Algerian carrier-billing failure.
- Cover three Ramadans (2024 to 2026), with more than 1 million rows in the warehouse.

### 4.2 Warehouse
- Four layers: `staging` (raw text), `etl` (procedures, logs, rejects), `dw` (the model), `mart` (materialized views).
- A constellation schema: 5 fact tables, one of each type from the course (transaction, periodic snapshot, accumulating snapshot), sharing 10 conformed dimensions.
- Hierarchies: Gregorian and Hijri calendar with Ramadan and Eid flags; city → country → region; device → OS → app version; error code → category → severity.
- `dim_customer` is a Type 2 slowly changing dimension.
- `dw.measure_catalog` records the additivity of every measure.
- `dw.check_hierarchies()` proves every level determines its parent.

### 4.3 ETL
- One entry point for the full load (`CALL etl.run_full_load()`), logged step by step in `etl.load_log`.
- Every rejected row goes to `etl.rejects` with its reason.
- A daily incremental load (`CALL etl.run_incremental_load()`) that is idempotent: re-running a day never doubles it.

### 4.4 Physical design
- `fact_viewing` range-partitioned by month.
- BRIN indexes on dates, B-tree on joins, partial indexes on errors and failed payments.
- 8 materialized views, refreshed after every load, concurrently where possible so readers are not blocked.
- The X-Ray view measures the same question on a mart and on the fact table, live.

### 4.5 Dashboard
- Works on PC and phone; English and French.
- Every card can show the SQL behind it.
- If the database is unreachable, every page says so instead of crashing.

### 4.6 AI
- **Ask Sahra (mandatory chatbot):** the model only sees the semantic layer, writes SQL, and a guard checks it before it runs. Answers come with a number, a chart and the SQL.
- **Additivity guard:** rejects anything other than one read-only SELECT on the semantic layer, system functions, and wrong aggregations (SUM or AVG of a rate, SUM of subscribers or MRR across days), and says why.
- **MCP server:** the same warehouse as read-only tools for any MCP client. No AI runs on the server.
- **Telegram bot:** a daily report about yesterday, alerts when rules look unusual, weekly and monthly comparisons, and questions.
- Rate limits on public endpoints, so a public link cannot use up the AI quota.

### 4.7 Lab
- **What-If:** simulate a business decision on the warehouse's numbers.
- **Chaos Mode:** generate dirty rows and show which ETL rules catch them, without writing to the warehouse.

## 5. Success criteria

- More than 1 million rows in the warehouse (about 4 million).
- The full load finishes in minutes (about 4 minutes locally), with every rejected row explained.
- The planted stories are visible on the dashboard and findable by the chatbot.
- Materialized views and partition pruning give measurable speed-ups, shown live.
- The guard refuses a wrong total and the model corrects itself.
- The live link works on the free cloud plans.

## 6. Constraints

- Free plans: the cloud database has 1 GB of storage and 20 connections, so the published copy leaves out staging and four unused large indexes, and the app keeps few connections per serverless instance.
- The professor's course uses Oracle 19c; the project uses PostgreSQL 18, so each Oracle concept is mapped to its PostgreSQL equivalent (see `docs/PROGRESS_AR.md`).
- Hijri dates use the tabular calendar and can differ by a day from the official sighting; Ramadan and Eid come from a table of announced dates.

## 7. Known limits

- The data generator does not process renewals on the 28th to 30th of a month; the charts smooth over it.
- The dashboard is public and has no login; the MCP key is shown on the public Connect page so anyone can try it.
