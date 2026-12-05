# Sahra Data Warehouse: Model

Sahra is a **fictional** Arab streaming platform (films and series) operating in the 22 Arab League countries.
All people, titles, prices and events in this dataset are simulated. Volumes are a scaled sample of a mid-size platform.

Window: **2024-01-01 → 2026-12-01** (three Ramadans) from the full load, with 2023 present only for subscriptions that started before the window. Since then a **daily incremental load** (`sql/08_incremental.sql`, run by pg_cron at 05:00 UTC) adds each new day: Sahra's source systems are simulated by replaying a reference day (four weeks earlier, or the same day of last Ramadan/Eid) scaled to the current subscriber base, with the same kinds of dirty rows, then loaded through the same cleaning and reject rules.

## 1. Architecture

```
 Operational sources (CSV)          staging (raw)            dw (constellation)          mart (MViews)
 ┌──────────────────────┐   COPY   ┌─────────────┐   ETL    ┌──────────────────────┐ REFRESH ┌──────────────┐
 │ CRM: customers       │ ───────▶ │ stg_*       │ ───────▶ │ 10 dimensions        │ ──────▶ │ mv_daily_kpi │
 │ Billing: payments    │          │ text-typed, │ PL/pgSQL │ 5 fact tables        │         │ mv_country_… │
 │ Player: sessions     │          │ dirty       │ cleaning │ surrogate keys, SCD2 │         │ …            │
 │ CDN: server metrics  │          └─────────────┘ rejects  └──────────────────────┘         └──────────────┘
 │ Ops: incidents       │                 │                         ▲
 │ Catalogue, ref data  │                 └── etl.rejects, etl.load_log (data quality and lineage)
 └──────────────────────┘
```

Schemas: `staging` (raw copies), `etl` (procedures, mappings, logs, rejects), `dw` (the warehouse), `mart` (materialized views for the dashboard).

## 2. Constellation schema

Five fact tables share conformed dimensions. Each is a different **fact table type** from the course:

| Fact | Type | Grain (one row = …) | Main measures |
|---|---|---|---|
| `fact_viewing` | Transaction | one playback session | watch_minutes, startup_ms, rebuffer_seconds, bitrate, is_completed |
| `fact_payment` | Transaction | one payment attempt | amount_local, amount_usd, status |
| `fact_subscription_daily` | Periodic snapshot | one day × plan × city | **active_subscribers**, new, churned, MRR |
| `fact_server_health` | Periodic snapshot | one hour × CDN server | requests, errors_5xx, p95_latency, down_minutes |
| `fact_incident` | Accumulating snapshot | one incident (started → detected → resolved) | MTTD, MTTR, sessions_affected, revenue_at_risk |

```
                       dim_content        dim_device       dim_error
                            │                 │                │
 dim_hour ─┐                └──────┐   ┌──────┘   ┌────────────┘
           ├──────────── fact_viewing ───────────┤
 dim_date ─┤                 │    │              └── dim_server ─── fact_server_health ── dim_hour
           │                 │    └── dim_customer (SCD2)                │
           │                 │              │                           fact_incident ── dim_error
           ├── fact_payment ─┼── dim_plan ──┼── fact_subscription_daily
           │       │         │              │
           │  dim_payment_method   dim_geography (city → country → region)
           └───────────────────────────────────────────────────────────
```

### Dimensions and hierarchies

| Dimension | Hierarchy / notes |
|---|---|
| `dim_date` | day → month → quarter → year **and** day → Hijri month → Hijri year. Flags: Ramadan (+ day of Ramadan), Eid, weekend (Fri/Sat), season |
| `dim_hour` | hour → day part (Morning, Afternoon, Iftar, Prime time, After Tarawih, Late night) |
| `dim_geography` | city → country → region (Maghreb, Nile Valley, Levant & Iraq, Arabian Peninsula, Horn & Islands) |
| `dim_customer` | **SCD Type 2** on home city (customers who move get a new version with valid_from / valid_to) |
| `dim_plan` | Mobile, Basic, Standard, Premium |
| `dim_content` | genre, type (Movie/Series), language, origin, Original or licensed, Ramadan series |
| `dim_device` | device type → OS → app version (non-strict, see the note below) |
| `dim_server` | server → city → country (CDN edge nodes) |
| `dim_payment_method` | method → family |
| `dim_error` | error code → category → severity (key 0 = no error) |

**Note on `dim_device`: a non-strict hierarchy, on purpose.** Android runs on both phones and tablets, so the OS `Android` sits under two device types: Mobile and Tablet. Each device row still has exactly one type, so a roll-up by device type is correct. But a roll-up by OS alone adds Mobile and Tablet Android together, and a drill-down from `Android` back up to a single device type is ambiguous. Group by `device_type, os` together when both levels are shown. The alternative was to split the OS into "Android (phone)" and "Android (tablet)", but that would invent an OS that doesn't exist.

## 3. Additivity (why it matters for AI)

`dw.measure_catalog` records how each measure may be aggregated. The semantic layer and MCP server read it and refuse wrong aggregations.

| Measure | Additivity | Rule |
|---|---|---|
| watch_minutes, sessions, amount_usd, new/churned subscribers, errors | additive | SUM over every dimension |
| active_subscribers, mrr_usd | **semi-additive** | SUM over plan/geo, but **never over time**: use the value at period end (or AVG) |
| startup_ms, p95_latency_ms, bitrate, completion rate | **non-additive** | AVG / percentile / ratio of sums only |

## 4. Planted stories (what the dashboard and AI should discover)

1. **Ramadan is the Super Bowl.** Viewing ×2+, peaks after Tarawih, near-zero at Iftar. Sign-ups spike in the 10 days before Ramadan.
2. **The Eid churn cliff.** Customers who joined just for Ramadan cancel at their first renewal after Eid al-Fitr.
3. **Finale-night outage.** On 2025-03-27 (27 Ramadan), the finale of the Sahra Original *Bab Al-Layl* overloaded CDN node `EG-CAI-01` (21:00–23:30 Cairo). It was detected 38 minutes late. Affected Egyptian customers churn far more over the next 60 days.
4. **Silent churn in Algeria.** From 2025-08-01 a carrier-billing integration fails (`carrier_timeout`), so renewals fail and customers drop out involuntarily, while voluntary churn stays normal.
5. **Bad app release.** Android TV app v5.2 (2025-09-15) triples startup time and lowers completion until v5.3 (2026-01-20).
6. **Zombie content.** About 25 expensive licensed Hollywood-style titles that almost nobody watches.
7. **Currency shock.** The Egyptian pound devaluation (March 2024) cuts USD revenue from Egypt while local prices are unchanged; Sahra raises EGP prices on 2024-07-01.
8. **Gulf Premium price rise** (2025-01-01, +20%) leads to downgrades rather than cancellations.
9. **Growth market.** The Mobile plan (2025-06-01, outside the Gulf) accelerates sign-ups in Algeria and Iraq.

## 5. Physical design

- `fact_viewing` is **range-partitioned by month** on `date_key`.
- **BRIN** indexes on date keys (data arrives in time order); B-tree on frequent join keys; **partial** indexes on error sessions and failed payments.
- PostgreSQL has no persistent bitmap index (Oracle does). It builds **bitmap index scans** at query time by combining B-tree indexes; low-cardinality filters use partial indexes instead.
- Dashboard queries hit **materialized views** in `mart`. X-Ray mode compares the same question with and without them.

## 6. Data quality issues injected in the sources

Country names in several spellings and languages, city names with stray spaces or case, duplicated playback rows, impossible durations, orphan content IDs, and decimal commas in payment amounts. The ETL fixes or rejects them and logs every rejected row in `etl.rejects`.

## 7. Approximations

- Hijri dates use the tabular (arithmetic) calendar and can differ by ±1 day from the official sighting. Ramadan and Eid days come from a table of announced dates.
- Exchange rates and prices are simulated around realistic values.
