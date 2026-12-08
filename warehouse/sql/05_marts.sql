-- =====================================================================================================
-- Sahra DW · 05 · Data marts (materialized views) used by the dashboard, the chatbot and the MCP server.
-- Each has a unique index so it can be refreshed CONCURRENTLY (readers are never blocked).
-- =====================================================================================================

-- ---------- 1. one row per day: the CEO's headline numbers
CREATE MATERIALIZED VIEW mart.mv_daily_kpi AS
WITH s AS (
    SELECT date_key, sum(active_subscribers) AS active_subscribers, sum(mrr_usd) AS mrr_usd,
           sum(new_subscribers) AS new_subscribers, sum(reactivated) AS reactivated,
           sum(churned_voluntary) AS churned_voluntary, sum(churned_involuntary) AS churned_involuntary
    FROM dw.fact_subscription_daily GROUP BY date_key
), v AS (
    SELECT date_key, count(*) AS sessions, round(sum(watch_minutes) / 60, 1) AS watch_hours,
           count(DISTINCT customer_key) AS viewers, round(avg(is_completed::int), 4) AS completion_rate,
           round(avg((error_key <> 0)::int), 5) AS error_rate, round(avg(startup_ms)) AS avg_startup_ms,
           round(sum(rebuffer_seconds) / 3600, 1) AS rebuffer_hours
    FROM dw.fact_viewing GROUP BY date_key
), p AS (
    SELECT date_key, sum(amount_usd) FILTER (WHERE status = 'SUCCESS') AS revenue_usd, count(*) AS payment_attempts,
           count(*) FILTER (WHERE status = 'FAILED') AS failed_payments
    FROM dw.fact_payment GROUP BY date_key
)
SELECT d.date_key, d.full_date, d.day_name, d.is_weekend, d.is_ramadan, d.ramadan_day, d.is_eid, d.season,
       d.hijri_label, s.active_subscribers, s.mrr_usd, s.new_subscribers, s.reactivated, s.churned_voluntary,
       s.churned_involuntary, v.sessions, v.watch_hours, v.viewers, v.completion_rate, v.error_rate,
       v.avg_startup_ms, v.rebuffer_hours, p.revenue_usd, p.payment_attempts, p.failed_payments
FROM dw.dim_date d
JOIN s USING (date_key)
LEFT JOIN v USING (date_key)
LEFT JOIN p USING (date_key);
CREATE UNIQUE INDEX ON mart.mv_daily_kpi (date_key);

-- ---------- 2. month x country (semi-additive subscribers taken at the last day of the month)
CREATE MATERIALIZED VIEW mart.mv_country_month AS
WITH last_day AS (
    SELECT d.year_month, max(f.date_key) AS date_key
    FROM dw.fact_subscription_daily f JOIN dw.dim_date d USING (date_key) GROUP BY d.year_month
), subs_end AS (
    SELECT l.year_month, g.country_code, sum(f.active_subscribers) AS active_end, sum(f.mrr_usd) AS mrr_end
    FROM last_day l JOIN dw.fact_subscription_daily f USING (date_key) JOIN dw.dim_geography g USING (geo_key)
    GROUP BY 1, 2
), flows AS (
    SELECT d.year_month, g.country_code, sum(new_subscribers) AS new_subscribers, sum(reactivated) AS reactivated,
           sum(churned_voluntary) AS churned_voluntary, sum(churned_involuntary) AS churned_involuntary
    FROM dw.fact_subscription_daily f JOIN dw.dim_date d USING (date_key) JOIN dw.dim_geography g USING (geo_key)
    GROUP BY 1, 2
), views AS (
    SELECT d.year_month, g.country_code, count(*) AS sessions, round(sum(watch_minutes) / 60, 1) AS watch_hours,
           count(DISTINCT customer_key) AS viewers, round(avg(is_completed::int), 4) AS completion_rate,
           round(avg((error_key <> 0)::int), 5) AS error_rate, round(avg(startup_ms)) AS avg_startup_ms
    FROM dw.fact_viewing f JOIN dw.dim_date d USING (date_key) JOIN dw.dim_geography g USING (geo_key)
    GROUP BY 1, 2
), pay AS (
    SELECT d.year_month, g.country_code, sum(amount_usd) FILTER (WHERE status = 'SUCCESS') AS revenue_usd,
           sum(amount_local) FILTER (WHERE status = 'SUCCESS') AS revenue_local,
           count(*) AS payment_attempts, count(*) FILTER (WHERE status = 'FAILED') AS failed_payments
    FROM dw.fact_payment f JOIN dw.dim_date d USING (date_key) JOIN dw.dim_geography g USING (geo_key)
    GROUP BY 1, 2
)
SELECT fl.year_month, c.country_code, c.country_name, c.region, c.currency,
       COALESCE(se.active_end, 0) AS active_end, COALESCE(se.mrr_end, 0) AS mrr_end,
       fl.new_subscribers, fl.reactivated, fl.churned_voluntary, fl.churned_involuntary,
       vw.sessions, vw.watch_hours, vw.viewers, vw.completion_rate, vw.error_rate, vw.avg_startup_ms,
       pa.revenue_usd, pa.revenue_local, pa.payment_attempts, pa.failed_payments
FROM flows fl
JOIN (SELECT DISTINCT country_code, country_name, region, currency FROM dw.dim_geography) c USING (country_code)
LEFT JOIN subs_end se USING (year_month, country_code)
LEFT JOIN views vw USING (year_month, country_code)
LEFT JOIN pay pa USING (year_month, country_code);
CREATE UNIQUE INDEX ON mart.mv_country_month (year_month, country_code);

-- ---------- 3. content performance and cost efficiency (zombie titles)
CREATE MATERIALIZED VIEW mart.mv_content_performance AS
SELECT c.content_key, c.content_id, c.title, c.content_type, c.genre, c.original_language, c.language_family,
       c.is_sahra_original, c.is_ramadan_series, c.ramadan_year, c.license_cost_usd, c.available_from,
       COALESCE(v.sessions, 0) AS sessions, COALESCE(v.viewers, 0) AS viewers,
       COALESCE(v.watch_hours, 0) AS watch_hours, v.completion_rate,
       round(c.license_cost_usd / NULLIF(v.watch_hours, 0), 2) AS cost_per_watch_hour,
       -- zombie: expensive licence that almost nobody watches (over $30,000 per hour watched)
       (c.license_cost_usd >= 100000 AND COALESCE(c.license_cost_usd / NULLIF(v.watch_hours, 0), 1e9) >= 30000) AS is_zombie
FROM dw.dim_content c
LEFT JOIN (
    SELECT content_key, count(*) AS sessions, count(DISTINCT customer_key) AS viewers,
           round(sum(watch_minutes) / 60, 1) AS watch_hours, round(avg(is_completed::int), 4) AS completion_rate
    FROM dw.fact_viewing GROUP BY content_key) v USING (content_key);
CREATE UNIQUE INDEX ON mart.mv_content_performance (content_key);

-- ---------- 4. when people watch: country x Ramadan? x weekday x local hour
CREATE MATERIALIZED VIEW mart.mv_viewing_heatmap AS
SELECT g.region, g.country_code, d.is_ramadan, d.day_of_week, f.hour_key, count(*) AS sessions,
       round(sum(f.watch_minutes) / 60, 1) AS watch_hours
FROM dw.fact_viewing f JOIN dw.dim_date d USING (date_key) JOIN dw.dim_geography g USING (geo_key)
GROUP BY 1, 2, 3, 4, 5;
CREATE UNIQUE INDEX ON mart.mv_viewing_heatmap (country_code, is_ramadan, day_of_week, hour_key);

-- ---------- 5. CDN health per server per day
CREATE MATERIALIZED VIEW mart.mv_server_daily AS
SELECT h.date_key, s.server_key, s.server_id, s.country_code, s.region, s.provider,
       sum(h.requests) AS requests, sum(h.errors_5xx) AS errors_5xx,
       round(sum(h.errors_5xx)::numeric / NULLIF(sum(h.requests), 0), 5) AS error_rate,
       max(h.p95_latency_ms) AS max_p95_latency_ms, round(avg(h.cpu_pct), 1) AS avg_cpu_pct,
       sum(h.down_minutes) AS down_minutes,
       (SELECT count(*) FROM dw.fact_incident i WHERE i.server_key = s.server_key AND i.started_date_key = h.date_key) AS incidents
FROM dw.fact_server_health h JOIN dw.dim_server s USING (server_key)
GROUP BY h.date_key, s.server_key, s.server_id, s.country_code, s.region, s.provider;
CREATE UNIQUE INDEX ON mart.mv_server_daily (date_key, server_key);

-- ---------- 6. app quality per device / OS / version per month (bad release detection)
CREATE MATERIALIZED VIEW mart.mv_device_quality AS
SELECT d.year_month, dv.device_type, dv.os, dv.app_version, count(*) AS sessions,
       round(avg(f.startup_ms)) AS avg_startup_ms,
       percentile_cont(0.95) WITHIN GROUP (ORDER BY f.startup_ms) AS p95_startup_ms,
       round(avg(f.is_completed::int), 4) AS completion_rate, round(avg((f.error_key <> 0)::int), 5) AS error_rate
FROM dw.fact_viewing f JOIN dw.dim_date d USING (date_key) JOIN dw.dim_device dv USING (device_key)
GROUP BY 1, 2, 3, 4;
CREATE UNIQUE INDEX ON mart.mv_device_quality (year_month, device_type, os, app_version);

-- ---------- 7. payment health: month x country x method (silent churn detection)
CREATE MATERIALIZED VIEW mart.mv_payment_health AS
SELECT d.year_month, g.country_code, pm.method_code, count(*) AS attempts,
       count(*) FILTER (WHERE f.status = 'FAILED') AS failed,
       round(avg((f.status = 'FAILED')::int), 4) AS failure_rate,
       mode() WITHIN GROUP (ORDER BY f.failure_reason) FILTER (WHERE f.status = 'FAILED') AS top_failure_reason,
       sum(f.amount_usd) FILTER (WHERE f.status = 'SUCCESS') AS revenue_usd
FROM dw.fact_payment f JOIN dw.dim_date d USING (date_key) JOIN dw.dim_geography g USING (geo_key)
JOIN dw.dim_payment_method pm USING (payment_method_key)
GROUP BY 1, 2, 3;
CREATE UNIQUE INDEX ON mart.mv_payment_health (year_month, country_code, method_code);

-- ---------- 8. ROLLUP over the geography hierarchy (city -> country -> region -> all) per year
-- Sessions are first summed per (year, city, viewer), a few hundred thousand rows instead of every session,
-- so the ROLLUP and its count(DISTINCT) sort far less. Same result, a fraction of the memory.
CREATE MATERIALIZED VIEW mart.mv_geo_rollup AS
WITH base AS (
    SELECT d.year, f.geo_key, f.customer_key, count(*) AS n, sum(f.watch_minutes) AS m
    FROM dw.fact_viewing f JOIN dw.dim_date d USING (date_key)
    GROUP BY d.year, f.geo_key, f.customer_key)
SELECT b.year, g.region, g.country_code, g.city_name,
       CASE GROUPING(g.region, g.country_code, g.city_name)
            WHEN 0 THEN 'city' WHEN 1 THEN 'country' WHEN 3 THEN 'region' ELSE 'all' END AS level,
       sum(b.n)::bigint AS sessions, round(sum(b.m) / 60, 1) AS watch_hours,
       count(DISTINCT b.customer_key) AS viewers
FROM base b JOIN dw.dim_geography g USING (geo_key)
GROUP BY b.year, ROLLUP (g.region, g.country_code, g.city_name);
CREATE UNIQUE INDEX ON mart.mv_geo_rollup (year, level, COALESCE(region, ''), COALESCE(country_code, ''), COALESCE(city_name, ''));

-- ---------- refresh procedure (called after every load)
CREATE OR REPLACE PROCEDURE etl.refresh_marts(p_run int DEFAULT NULL, p_concurrently boolean DEFAULT true)
LANGUAGE plpgsql AS $$
DECLARE mv text; t timestamptz;
BEGIN
    FOREACH mv IN ARRAY ARRAY['mv_daily_kpi','mv_country_month','mv_content_performance','mv_viewing_heatmap',
                              'mv_server_daily','mv_device_quality','mv_payment_health','mv_geo_rollup'] LOOP
        t := clock_timestamp();
        EXECUTE format('REFRESH MATERIALIZED VIEW %s mart.%I', CASE WHEN p_concurrently THEN 'CONCURRENTLY' ELSE '' END, mv);
        IF p_run IS NOT NULL THEN CALL etl.log(p_run, 'refresh mart.' || mv, NULL, NULL, NULL, t); END IF;
    END LOOP;
END $$;
