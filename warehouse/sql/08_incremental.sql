-- =====================================================================================================
-- Sahra DW · 08 · Daily incremental load
-- Entry point:  CALL etl.run_incremental_load();          -- every missing day up to yesterday (UTC)
--               CALL etl.run_incremental_load('2026-12-03');  -- up to a given day
-- Scheduled inside the database by pg_cron (05:00 UTC), before the 07:00 Telegram briefing.
--
-- Every day runs the same three stages as the full load, on that day's rows only:
--   1. extract  : etl.simulate_source_day writes the day's source extract into staging (batch_id = run_id).
--                 Sahra's operational systems are simulated: the extract replays a reference day (four weeks
--                 earlier, or the same day of last Ramadan / Eid) scaled to today's subscriber base, with noise
--                 and the same kinds of dirty rows as the real sources (duplicates, impossible values, decimal
--                 commas, unreadable amounts, unknown ids).
--   2. transform/load : typed, cleaned, surrogate keys looked up; bad rows go to etl.rejects.
--                 A day is loaded idempotently: its rows are deleted first, so a re-run never doubles them.
--   3. refresh  : the materialized views are refreshed CONCURRENTLY (readers are never blocked).
-- Run after 01..07 (local) or on the published copy (publish.py leaves the staging schema out; this file
-- creates the small landing tables it needs).
-- =====================================================================================================

CREATE SCHEMA IF NOT EXISTS staging;
CREATE TABLE IF NOT EXISTS staging.playback_sessions (
    session_id text, customer_id text, content_id text, episode_no text, start_ts_utc text, device_type text, os text,
    app_version text, server_id text, watch_seconds text, startup_ms text, rebuffer_count text, rebuffer_seconds text,
    avg_bitrate_kbps text, error_code text,
    batch_id int NOT NULL DEFAULT 1, loaded_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS staging.payments (
    payment_id text, customer_id text, payment_ts text, plan_code text, method_code text, amount_local text,
    currency text, status text, failure_reason text, attempt_no text, is_renewal text,
    batch_id int NOT NULL DEFAULT 1, loaded_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS staging.server_metrics (
    metric_hour_utc text, server_id text, requests text, errors_5xx text, p95_latency_ms text, cpu_pct text,
    egress_gb text, down_minutes text,
    batch_id int NOT NULL DEFAULT 1, loaded_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS staging.incidents (
    incident_id text, server_id text, started_at_utc text, detected_at_utc text, resolved_at_utc text, category text,
    severity text, error_code text, root_cause text,
    batch_id int NOT NULL DEFAULT 1, loaded_at timestamptz NOT NULL DEFAULT now());
-- the CRM's end-of-day report: sign-ups, reactivations and cancellations per plan and city
CREATE TABLE IF NOT EXISTS staging.crm_daily_flows (
    day text, plan_code text, city_id text, new_subscribers text, reactivated text, churned_voluntary text,
    churned_involuntary text,
    batch_id int NOT NULL DEFAULT 1, loaded_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX IF NOT EXISTS ix_stg_playback_batch ON staging.playback_sessions (batch_id);
CREATE INDEX IF NOT EXISTS ix_stg_payments_batch ON staging.payments (batch_id);
CREATE INDEX IF NOT EXISTS ix_stg_metrics_batch ON staging.server_metrics (batch_id);

-- each customer's current plan (plan of the last successful payment): the plan a new session is counted under
CREATE TABLE IF NOT EXISTS etl.customer_plan (customer_id int PRIMARY KEY, plan_code text NOT NULL, paid_at timestamp NOT NULL);
INSERT INTO etl.customer_plan
SELECT DISTINCT ON (dc.customer_id) dc.customer_id, pl.plan_code, f.paid_at
FROM dw.fact_payment f JOIN dw.dim_customer dc USING (customer_key) JOIN dw.dim_plan pl USING (plan_key)
WHERE f.status = 'SUCCESS'
ORDER BY dc.customer_id, f.paid_at DESC
ON CONFLICT (customer_id) DO NOTHING;

-- a restored copy can come back with its identity counters behind the data: move them past the last id
SELECT setval(pg_get_serial_sequence('etl.load_run', 'run_id'), (SELECT max(run_id) FROM etl.load_run));
SELECT setval(pg_get_serial_sequence('etl.load_log', 'log_id'), (SELECT max(log_id) FROM etl.load_log));
SELECT setval(pg_get_serial_sequence('etl.rejects', 'reject_id'), greatest(1, (SELECT max(reject_id) FROM etl.rejects)));
SELECT setval(pg_get_serial_sequence('dw.fact_incident', 'incident_key'), (SELECT max(incident_key) FROM dw.fact_incident));

CREATE SEQUENCE IF NOT EXISTS etl.session_seq;
CREATE SEQUENCE IF NOT EXISTS etl.payment_seq;
SELECT setval('etl.session_seq', greatest((SELECT max(session_id) FROM dw.fact_viewing), (SELECT last_value FROM etl.session_seq)));
SELECT setval('etl.payment_seq', greatest((SELECT max(payment_id) FROM dw.fact_payment), (SELECT last_value FROM etl.payment_seq)));

-- mv_geo_rollup has an expression index (COALESCE on the ROLLUP nulls), so it cannot be refreshed CONCURRENTLY.
-- All eight refreshes run in the caller's transaction: they become visible together or not at all, so the
-- dashboard never mixes marts of different days (CONCURRENTLY keeps them readable meanwhile; mv_geo_rollup goes
-- last so its exclusive lock is held only for the final seconds).
-- The default work_mem (2MB) makes the big aggregates spill to temporary files on disk, and the free Aiven
-- plan ends any connection whose temp files grow too large ("terminating connection due to administrator
-- command"). 48MB keeps them in memory, for this transaction only.
CREATE OR REPLACE PROCEDURE etl.refresh_marts(p_run int DEFAULT NULL, p_concurrently boolean DEFAULT true)
LANGUAGE plpgsql AS $$
DECLARE mv text; t timestamptz;
BEGIN
    PERFORM set_config('work_mem', '48MB', true);
    FOREACH mv IN ARRAY ARRAY['mv_daily_kpi','mv_country_month','mv_content_performance','mv_viewing_heatmap',
                              'mv_server_daily','mv_device_quality','mv_payment_health','mv_geo_rollup'] LOOP
        t := clock_timestamp();
        EXECUTE format('REFRESH MATERIALIZED VIEW %s mart.%I',
                       CASE WHEN p_concurrently AND mv <> 'mv_geo_rollup' THEN 'CONCURRENTLY' ELSE '' END, mv);
        IF p_run IS NOT NULL THEN CALL etl.log(p_run, 'refresh mart.' || mv, NULL, NULL, NULL, t); END IF;
    END LOOP;
END $$;

-- ----------------------------------------------------------------------------------------- 1. extract (simulated)
-- The day whose behaviour today's extract replays: last Ramadan / Eid for a holy day, else four weeks earlier
-- (moved back a week at a time until it is an ordinary day).
CREATE OR REPLACE FUNCTION etl.reference_day(p date) RETURNS date
LANGUAGE plpgsql STABLE AS $$
DECLARE d dw.dim_date; r date;
BEGIN
    SELECT * INTO d FROM dw.dim_date WHERE full_date = p;
    IF d.is_ramadan THEN
        SELECT max(full_date) INTO r FROM dw.dim_date WHERE is_ramadan AND ramadan_day = d.ramadan_day AND full_date < p - 300;
    ELSIF d.is_eid THEN
        SELECT max(full_date) INTO r FROM dw.dim_date
        WHERE is_eid AND holiday_name = d.holiday_name AND hijri_day = d.hijri_day AND full_date < p - 300;
    END IF;
    IF r IS NULL THEN
        r := p - 28;
        WHILE (SELECT is_ramadan OR is_eid FROM dw.dim_date WHERE full_date = r) LOOP r := r - 7; END LOOP;
    END IF;
    RETURN r;
END $$;

CREATE OR REPLACE PROCEDURE etl.simulate_source_day(p_run int, p_day date)
LANGUAGE plpgsql AS $$
DECLARE
    t timestamptz := clock_timestamp();
    ref date := etl.reference_day(p_day);
    shift interval := (p_day - etl.reference_day(p_day)) * interval '1 day';
    dk_ref int := etl.date_key(etl.reference_day(p_day));
    scale numeric;
    n_inc int; n_v bigint; n_p bigint;
BEGIN
    -- growth: today's subscriber base against the reference day's, with a little day-to-day noise
    SELECT (SELECT sum(active_subscribers) FROM dw.fact_subscription_daily WHERE date_key = etl.date_key(p_day - 1))
         / NULLIF((SELECT sum(active_subscribers) FROM dw.fact_subscription_daily WHERE date_key = dk_ref), 0)
      INTO scale;
    scale := COALESCE(scale, 1) * (0.96 + random()::numeric * 0.08);

    -- CDN monitoring: one row per server per UTC hour
    INSERT INTO staging.server_metrics (metric_hour_utc, server_id, requests, errors_5xx, p95_latency_ms, cpu_pct,
                                        egress_gb, down_minutes, batch_id)
    SELECT to_char(make_timestamp(extract(year FROM p_day)::int, extract(month FROM p_day)::int,
                                  extract(day FROM p_day)::int, h.hour_key, 0, 0), 'YYYY-MM-DD HH24:MI:SS'),
           s.server_id,
           round(h.requests * scale * (0.93 + random()::numeric * 0.14))::text,
           round(h.errors_5xx * (0.8 + random()::numeric * 0.4))::text,
           round(h.p95_latency_ms * (0.92 + random()::numeric * 0.16))::text,
           least(99, round(h.cpu_pct * (0.93 + random()::numeric * 0.14), 1))::text,
           round(h.egress_gb * scale * (0.93 + random()::numeric * 0.14), 2)::text,
           h.down_minutes::text, p_run
    FROM dw.fact_server_health h JOIN dw.dim_server s USING (server_key)
    WHERE h.date_key = dk_ref;

    -- operations: about one incident every two to three weeks, on a random server, shaped like a past one
    n_inc := CASE WHEN random() < 0.06 THEN 1 ELSE 0 END;
    INSERT INTO staging.incidents (incident_id, server_id, started_at_utc, detected_at_utc, resolved_at_utc, category,
                                   severity, error_code, root_cause, batch_id)
    SELECT 'INC-' || to_char(p_day, 'YYYY-MMDD') || '-' || lpad(g::text, 2, '0'), s.server_id,
           to_char(st, 'YYYY-MM-DD HH24:MI:SS'),
           to_char(st + make_interval(mins => tpl.mttd_minutes), 'YYYY-MM-DD HH24:MI:SS'),
           to_char(st + make_interval(mins => tpl.mttr_minutes), 'YYYY-MM-DD HH24:MI:SS'),
           tpl.category, tpl.severity, tpl.error_code, tpl.root_cause, p_run
    FROM generate_series(1, n_inc) g
    CROSS JOIN LATERAL (SELECT server_id FROM dw.dim_server ORDER BY random() + g * 0 LIMIT 1) s
    CROSS JOIN LATERAL (SELECT i.category, i.severity, e.error_code, i.root_cause, i.mttd_minutes, i.mttr_minutes
                        FROM dw.fact_incident i JOIN dw.dim_error e USING (error_key)
                        ORDER BY random() + g * 0 LIMIT 1) tpl
    CROSS JOIN LATERAL (SELECT p_day + make_interval(mins => (random()::numeric * 1300)::int) AS st) x;

    -- player telemetry: the reference day's sessions, replayed on today's date
    DROP TABLE IF EXISTS pg_temp.sim_view;
    CREATE TEMP TABLE sim_view AS
    SELECT nextval('etl.session_seq') AS session_id, dc.customer_id, ct.content_id, f.episode_no,
           least(p_day + interval '1 day' - interval '1 second',
                 greatest(p_day::timestamp, f.started_at_utc + shift + make_interval(secs => (random()::numeric - 0.5) * 1200))) AS ts,
           dv.device_type, dv.os, dv.app_version, sv.server_id,
           -- noise on watch time, without moving a session across the 90% "completed" line
           CASE WHEN f.is_completed THEN round(f.watch_minutes * 60 * (1 + random()::numeric * 0.05))
                ELSE least(round(f.watch_minutes * 60 * (0.9 + random()::numeric * 0.2)), f.content_minutes * 54 - 1)
           END::int AS watch_seconds,
           round(f.startup_ms * (0.9 + random()::numeric * 0.2))::int AS startup_ms, f.rebuffer_count,
           round(f.rebuffer_seconds * (0.8 + random()::numeric * 0.4), 1) AS rebuffer_seconds,
           round(f.avg_bitrate_kbps * (0.95 + random()::numeric * 0.1))::int AS avg_bitrate_kbps,
           NULLIF(er.error_code, 'NONE') AS error_code
    FROM dw.fact_viewing f
    CROSS JOIN generate_series(1, 2) k
    JOIN dw.dim_customer dc USING (customer_key)
    JOIN dw.dim_content ct USING (content_key)
    JOIN dw.dim_device dv USING (device_key)
    JOIN dw.dim_server sv USING (server_key)
    JOIN dw.dim_error er USING (error_key)
    WHERE f.date_key BETWEEN etl.date_key(ref - 1) AND etl.date_key(ref + 1)
      AND f.started_at_utc >= ref AND f.started_at_utc < ref + 1
      AND ((k = 1 AND random() < scale) OR (k = 2 AND random() < scale - 1));
    -- an incident leaves a trace in the player: part of that server's sessions fail during the outage
    UPDATE sim_view v SET error_code = i.error_code
    FROM staging.incidents i
    WHERE i.batch_id = p_run AND v.server_id = i.server_id
      AND v.ts >= i.started_at_utc::timestamp AND v.ts < i.resolved_at_utc::timestamp AND random() < 0.35;

    INSERT INTO staging.playback_sessions (session_id, customer_id, content_id, episode_no, start_ts_utc, device_type, os,
                                           app_version, server_id, watch_seconds, startup_ms, rebuffer_count,
                                           rebuffer_seconds, avg_bitrate_kbps, error_code, batch_id)
    SELECT session_id::text, customer_id::text,
           CASE WHEN random() < 0.0005 THEN '999999' ELSE content_id::text END,          -- id unknown to the catalogue
           episode_no::text, to_char(ts, 'YYYY-MM-DD HH24:MI:SS'), device_type, os, app_version, server_id,
           CASE WHEN random() < 0.0008 THEN (-watch_seconds - 1)::text ELSE watch_seconds::text END,  -- clock bug
           startup_ms::text, rebuffer_count::text, rebuffer_seconds::text, avg_bitrate_kbps::text,
           COALESCE(error_code, ''), p_run
    FROM sim_view
    UNION ALL                                                                         -- sent twice by the player
    SELECT session_id::text, customer_id::text, content_id::text, episode_no::text, to_char(ts, 'YYYY-MM-DD HH24:MI:SS'),
           device_type, os, app_version, server_id, watch_seconds::text, startup_ms::text, rebuffer_count::text,
           rebuffer_seconds::text, avg_bitrate_kbps::text, COALESCE(error_code, ''), p_run
    FROM sim_view WHERE random() < 0.003;
    GET DIAGNOSTICS n_v = ROW_COUNT;

    -- billing: the reference day's payment attempts (renewals come back every month), on today's date
    INSERT INTO staging.payments (payment_id, customer_id, payment_ts, plan_code, method_code, amount_local, currency,
                                  status, failure_reason, attempt_no, is_renewal, batch_id)
    SELECT nextval('etl.payment_seq')::text, dc.customer_id::text,
           to_char(least(p_day + interval '1 day' - interval '1 second',
                         greatest(p_day::timestamp, f.paid_at + shift + make_interval(secs => (random()::numeric - 0.5) * 1200))),
                   'YYYY-MM-DD HH24:MI:SS'),
           pl.plan_code, pm.method_code,
           CASE WHEN random() < 0.002 THEN 'n/a'                                         -- unreadable amount
                WHEN random() < 0.03 THEN replace(f.amount_local::text, '.', ',')         -- decimal comma
                ELSE f.amount_local::text END,
           f.currency, f.status, COALESCE(f.failure_reason, ''), f.attempt_no::text,
           CASE WHEN f.is_renewal THEN 'Y' ELSE 'N' END, p_run
    FROM dw.fact_payment f
    CROSS JOIN generate_series(1, 2) k
    JOIN dw.dim_customer dc USING (customer_key)
    JOIN dw.dim_plan pl USING (plan_key)
    JOIN dw.dim_payment_method pm USING (payment_method_key)
    WHERE f.date_key = dk_ref
      AND ((k = 1 AND random() < scale) OR (k = 2 AND random() < scale - 1));
    GET DIAGNOSTICS n_p = ROW_COUNT;

    -- CRM end-of-day report: the reference day's flows, scaled
    INSERT INTO staging.crm_daily_flows (day, plan_code, city_id, new_subscribers, reactivated, churned_voluntary,
                                         churned_involuntary, batch_id)
    SELECT p_day::text, pl.plan_code, g.city_id::text,
           round(f.new_subscribers * scale * (0.8 + random()::numeric * 0.4))::text,
           round(f.reactivated * scale * (0.8 + random()::numeric * 0.4))::text,
           round(f.churned_voluntary * scale * (0.8 + random()::numeric * 0.4))::text,
           round(f.churned_involuntary * scale * (0.8 + random()::numeric * 0.4))::text, p_run
    FROM dw.fact_subscription_daily f JOIN dw.dim_plan pl USING (plan_key) JOIN dw.dim_geography g USING (geo_key)
    WHERE f.date_key = dk_ref
      AND (f.new_subscribers + f.reactivated + f.churned_voluntary + f.churned_involuntary) > 0;

    CALL etl.log(p_run, format('extract %s (replays %s, x%s)', p_day, ref, round(scale, 3)), NULL, n_v + n_p, NULL, t);
    DROP TABLE sim_view;
END $$;

-- ----------------------------------------------------------------------------------------- 2. transform and load
CREATE OR REPLACE PROCEDURE etl.inc_load_subscription(p_run int, p_day date)
LANGUAGE plpgsql AS $$
DECLARE t timestamptz := clock_timestamp(); dk int := etl.date_key(p_day); n_read bigint; n bigint; n_rej bigint;
BEGIN
    DELETE FROM dw.fact_subscription_daily WHERE date_key = dk;
    SELECT count(*) INTO n_read FROM staging.crm_daily_flows WHERE batch_id = p_run;

    INSERT INTO etl.rejects (run_id, source_table, source_key, reason, raw_row)
    SELECT p_run, 'crm_daily_flows', c.plan_code || '/' || c.city_id, 'unknown plan or city', to_jsonb(c)
    FROM staging.crm_daily_flows c
    LEFT JOIN dw.dim_plan pl ON pl.plan_code = c.plan_code
    LEFT JOIN dw.dim_geography g ON g.city_id = c.city_id::int
    WHERE c.batch_id = p_run AND (pl.plan_key IS NULL OR g.geo_key IS NULL);
    GET DIAGNOSTICS n_rej = ROW_COUNT;

    -- periodic snapshot: yesterday's stock + today's flows (active and MRR are semi-additive: carried, not summed)
    INSERT INTO dw.fact_subscription_daily
    WITH fl AS (
        SELECT pl.plan_key, g.geo_key, sum(c.new_subscribers::int) AS new_s, sum(c.reactivated::int) AS react,
               sum(c.churned_voluntary::int) AS vol, sum(c.churned_involuntary::int) AS invol
        FROM staging.crm_daily_flows c
        JOIN dw.dim_plan pl ON pl.plan_code = c.plan_code
        JOIN dw.dim_geography g ON g.city_id = c.city_id::int
        WHERE c.batch_id = p_run GROUP BY 1, 2
    ), prev AS (
        SELECT plan_key, geo_key, active_subscribers, mrr_usd
        FROM dw.fact_subscription_daily WHERE date_key = etl.date_key(p_day - 1)
    ), k AS (
        SELECT plan_key, geo_key FROM prev UNION SELECT plan_key, geo_key FROM fl
    )
    SELECT dk, k.plan_key, k.geo_key, a.active,
           COALESCE(fl.new_s, 0), COALESCE(fl.react, 0), COALESCE(fl.vol, 0), COALESCE(fl.invol, 0),
           round(a.active * COALESCE(prev.mrr_usd / NULLIF(prev.active_subscribers, 0), pl.base_price_usd), 2)
    FROM k
    LEFT JOIN prev USING (plan_key, geo_key)
    LEFT JOIN fl USING (plan_key, geo_key)
    JOIN dw.dim_plan pl USING (plan_key)
    CROSS JOIN LATERAL (SELECT greatest(0, COALESCE(prev.active_subscribers, 0) + COALESCE(fl.new_s, 0)
                               + COALESCE(fl.react, 0) - COALESCE(fl.vol, 0) - COALESCE(fl.invol, 0)) AS active) a
    WHERE a.active > 0 OR fl.plan_key IS NOT NULL;
    GET DIAGNOSTICS n = ROW_COUNT;
    CALL etl.log(p_run, 'fact_subscription_daily (incremental)', n_read, n, n_rej, t);
END $$;

CREATE OR REPLACE PROCEDURE etl.inc_load_payment(p_run int, p_day date)
LANGUAGE plpgsql AS $$
DECLARE t timestamptz := clock_timestamp(); n_read bigint; n bigint; n_rej bigint;
BEGIN
    DELETE FROM dw.fact_payment WHERE date_key = etl.date_key(p_day);
    DROP TABLE IF EXISTS pg_temp.pay;
    CREATE TEMP TABLE pay AS
    SELECT p.*, p.payment_ts::timestamp AS ts, etl.try_numeric(p.amount_local) AS amount
    FROM staging.payments p WHERE p.batch_id = p_run;
    SELECT count(*) INTO n_read FROM pay;

    INSERT INTO etl.rejects (run_id, source_table, source_key, reason, raw_row)
    SELECT p_run, 'payments', s.payment_id,
           CASE WHEN s.amount IS NULL THEN 'unreadable amount' ELSE 'unknown customer' END,
           to_jsonb(s) - 'ts' - 'amount'
    FROM pay s
    WHERE s.amount IS NULL OR NOT EXISTS (SELECT 1 FROM dw.dim_customer c WHERE c.customer_id = s.customer_id::int);
    GET DIAGNOSTICS n_rej = ROW_COUNT;

    INSERT INTO dw.fact_payment
    SELECT s.payment_id::bigint, etl.date_key(s.ts::date), dc.customer_key, pl.plan_key, dc.geo_key,
           pm.payment_method_key, s.ts, upper(s.status), NULLIF(s.failure_reason, ''), s.attempt_no::smallint,
           s.is_renewal = 'Y', s.currency, s.amount, fx.usd_to_local, round(s.amount / fx.usd_to_local, 2)
    FROM pay s
    JOIN dw.dim_customer dc ON dc.customer_id = s.customer_id::int AND s.ts::date BETWEEN dc.valid_from AND dc.valid_to
    JOIN dw.dim_plan pl ON pl.plan_code = s.plan_code
    JOIN dw.dim_payment_method pm ON pm.method_code = s.method_code
    CROSS JOIN LATERAL (   -- this month's rate, or the latest one published
        SELECT usd_to_local FROM etl.fx_rate x
        WHERE x.currency = s.currency AND x.month <= s.ts::date ORDER BY x.month DESC LIMIT 1) fx
    WHERE s.amount IS NOT NULL;
    GET DIAGNOSTICS n = ROW_COUNT;

    -- keep each customer's current plan up to date for the viewing load
    INSERT INTO etl.customer_plan
    SELECT DISTINCT ON (s.customer_id::int) s.customer_id::int, s.plan_code, s.ts
    FROM pay s WHERE upper(s.status) = 'SUCCESS' AND s.amount IS NOT NULL
    ORDER BY s.customer_id::int, s.ts DESC
    ON CONFLICT (customer_id) DO UPDATE SET plan_code = EXCLUDED.plan_code, paid_at = EXCLUDED.paid_at
    WHERE etl.customer_plan.paid_at < EXCLUDED.paid_at;

    CALL etl.log(p_run, 'fact_payment (incremental)', n_read, n, n_rej, t);
    DROP TABLE pay;
END $$;

CREATE OR REPLACE PROCEDURE etl.inc_load_viewing(p_run int, p_day date)
LANGUAGE plpgsql AS $$
DECLARE t timestamptz := clock_timestamp(); n_read bigint; n bigint; n_dup bigint; n_bad bigint;
BEGIN
    -- the day's sessions are stored under the viewer's local date: look one day either side
    DELETE FROM dw.fact_viewing
    WHERE date_key BETWEEN etl.date_key(p_day - 1) AND etl.date_key(p_day + 1)
      AND started_at_utc >= p_day AND started_at_utc < p_day + 1;

    DROP TABLE IF EXISTS pg_temp.vs;
    CREATE TEMP TABLE vs AS
    SELECT s.session_id::bigint AS session_id, s.customer_id::int AS customer_id, s.content_id::int AS content_id,
           NULLIF(s.episode_no, '')::smallint AS episode_no, s.start_ts_utc::timestamp AS ts,
           s.start_ts_utc::timestamp::date AS ts_date, s.device_type, s.os, s.app_version, s.server_id,
           s.watch_seconds::int AS watch_seconds, s.startup_ms::int AS startup_ms,
           s.rebuffer_count::smallint AS rebuffer_count, s.rebuffer_seconds::numeric AS rebuffer_seconds,
           s.avg_bitrate_kbps::int AS avg_bitrate_kbps, NULLIF(s.error_code, '') AS error_code,
           row_number() OVER (PARTITION BY s.session_id ORDER BY s.loaded_at) AS rn
    FROM staging.playback_sessions s WHERE s.batch_id = p_run;
    ANALYZE vs;
    SELECT count(*) INTO n_read FROM vs;

    INSERT INTO etl.rejects (run_id, source_table, source_key, reason, raw_row)
    SELECT p_run, 'playback_sessions', session_id::text, 'duplicate row', to_jsonb(v) - 'rn'
    FROM vs v WHERE rn > 1;
    GET DIAGNOSTICS n_dup = ROW_COUNT;

    INSERT INTO etl.rejects (run_id, source_table, source_key, reason, raw_row)
    SELECT p_run, 'playback_sessions', v.session_id::text,
           CASE WHEN v.watch_seconds < 0 THEN 'negative watch time'
                WHEN v.watch_seconds > 43200 THEN 'watch time over 12 hours'
                WHEN c.content_id IS NULL THEN 'unknown content_id ' || v.content_id
                WHEN cp.customer_id IS NULL THEN 'no subscription state at viewing time'
                ELSE 'unknown customer' END,
           to_jsonb(v) - 'rn'
    FROM vs v
    LEFT JOIN dw.dim_content c ON c.content_id = v.content_id
    LEFT JOIN etl.customer_plan cp ON cp.customer_id = v.customer_id
    WHERE v.rn = 1 AND (v.watch_seconds NOT BETWEEN 0 AND 43200 OR c.content_id IS NULL OR cp.customer_id IS NULL
                        OR NOT EXISTS (SELECT 1 FROM dw.dim_customer dc WHERE dc.customer_id = v.customer_id));
    GET DIAGNOSTICS n_bad = ROW_COUNT;

    INSERT INTO dw.fact_viewing
    SELECT etl.date_key(l.local_ts::date), extract(hour FROM l.local_ts)::smallint,
           dc.customer_key, ct.content_key, COALESCE(dv.device_key, 0), dc.geo_key, sv.server_key, pl.plan_key,
           COALESCE(er.error_key, 0), v.session_id, v.episode_no, v.ts,
           round(v.watch_seconds / 60.0, 2), ct.episode_minutes,
           v.watch_seconds >= ct.episode_minutes * 60 * 0.9,
           v.startup_ms, v.rebuffer_count, v.rebuffer_seconds, v.avg_bitrate_kbps
    FROM vs v
    JOIN dw.dim_customer dc ON dc.customer_id = v.customer_id AND v.ts_date BETWEEN dc.valid_from AND dc.valid_to
    JOIN dw.dim_geography g ON g.geo_key = dc.geo_key
    CROSS JOIN LATERAL (SELECT v.ts + make_interval(hours => g.utc_offset) AS local_ts) l
    JOIN dw.dim_content ct ON ct.content_id = v.content_id
    JOIN dw.dim_server sv ON sv.server_id = v.server_id
    JOIN etl.customer_plan cp ON cp.customer_id = v.customer_id
    JOIN dw.dim_plan pl ON pl.plan_code = cp.plan_code
    LEFT JOIN dw.dim_device dv ON dv.device_type = v.device_type AND dv.os = v.os AND dv.app_version = v.app_version
    LEFT JOIN dw.dim_error er ON er.error_code = v.error_code
    WHERE v.rn = 1 AND v.watch_seconds BETWEEN 0 AND 43200;
    GET DIAGNOSTICS n = ROW_COUNT;
    CALL etl.log(p_run, 'fact_viewing (incremental)', n_read, n, n_read - n, t);
    DROP TABLE vs;
END $$;

CREATE OR REPLACE PROCEDURE etl.inc_load_server_health(p_run int, p_day date)
LANGUAGE plpgsql AS $$
DECLARE t timestamptz := clock_timestamp(); n_read bigint; n bigint;
BEGIN
    DELETE FROM dw.fact_server_health WHERE date_key = etl.date_key(p_day);
    SELECT count(*) INTO n_read FROM staging.server_metrics WHERE batch_id = p_run;
    INSERT INTO dw.fact_server_health
    SELECT etl.date_key(h::date), extract(hour FROM h)::smallint, sv.server_key, m.requests::int, m.errors_5xx::int,
           m.p95_latency_ms::int, m.cpu_pct::numeric, m.egress_gb::numeric, m.down_minutes::smallint
    FROM (SELECT sm.*, sm.metric_hour_utc::timestamp AS h FROM staging.server_metrics sm WHERE sm.batch_id = p_run) m
    JOIN dw.dim_server sv ON sv.server_id = m.server_id;
    GET DIAGNOSTICS n = ROW_COUNT;
    CALL etl.log(p_run, 'fact_server_health (incremental)', n_read, n, n_read - n, t);
END $$;

CREATE OR REPLACE PROCEDURE etl.inc_load_incident(p_run int, p_day date)
LANGUAGE plpgsql AS $$
DECLARE t timestamptz := clock_timestamp(); n_read bigint; n bigint;
BEGIN
    DELETE FROM dw.fact_incident WHERE started_date_key = etl.date_key(p_day);
    SELECT count(*) INTO n_read FROM staging.incidents WHERE batch_id = p_run;
    INSERT INTO dw.fact_incident (incident_id, server_key, error_key, started_date_key, detected_date_key,
                                  resolved_date_key, started_at_utc, detected_at_utc, resolved_at_utc, category,
                                  severity, root_cause, mttd_minutes, mttr_minutes, sessions_affected,
                                  customers_affected, est_revenue_at_risk_usd)
    SELECT i.incident_id, sv.server_key, er.error_key,
           etl.date_key(i.st::date), etl.date_key(i.dt::date), etl.date_key(i.rt::date), i.st, i.dt, i.rt,
           i.category, i.severity, i.root_cause,
           (extract(epoch FROM i.dt - i.st) / 60)::int, (extract(epoch FROM i.rt - i.st) / 60)::int,
           imp.sessions, imp.customers, round(imp.customers * COALESCE(arpu.v, 6), 2)
    FROM (SELECT x.*, x.started_at_utc::timestamp AS st, x.detected_at_utc::timestamp AS dt,
                 x.resolved_at_utc::timestamp AS rt FROM staging.incidents x WHERE x.batch_id = p_run) i
    JOIN dw.dim_server sv ON sv.server_id = i.server_id
    JOIN dw.dim_error er ON er.error_code = i.error_code
    CROSS JOIN LATERAL (
        SELECT count(*) AS sessions, count(DISTINCT f.customer_key) AS customers
        FROM dw.fact_viewing f
        WHERE f.error_key <> 0 AND f.server_key = sv.server_key AND f.started_at_utc >= i.st AND f.started_at_utc < i.rt) imp
    CROSS JOIN LATERAL (
        SELECT sum(mrr_usd) / NULLIF(sum(active_subscribers), 0) AS v
        FROM dw.fact_subscription_daily WHERE date_key = etl.date_key(i.st::date)) arpu;
    GET DIAGNOSTICS n = ROW_COUNT;
    CALL etl.log(p_run, 'fact_incident (incremental)', n_read, n, n_read - n, t);
END $$;

-- ----------------------------------------------------------------------------------------- orchestration
CREATE OR REPLACE PROCEDURE etl.run_incremental_load(p_to date DEFAULT NULL, p_refresh boolean DEFAULT true)
LANGUAGE plpgsql AS $$
DECLARE
    d_to date := COALESCE(p_to, (now() AT TIME ZONE 'UTC')::date - 1);
    d date;
    r int;
    n_days int := 0;
    last_r int;
    last_status text;
    marts_behind boolean;
BEGIN
    -- one load at a time. The lock belongs to this connection, so it is released the moment a load dies
    -- (connection lost, timeout): no live load holds it means any run still marked RUNNING is dead.
    IF NOT pg_try_advisory_lock(hashtext('sahra-incremental-load')) THEN
        RAISE NOTICE 'an incremental load is already running; nothing to do';
        RETURN;
    END IF;
    UPDATE etl.load_run SET status = 'FAILED' WHERE status = 'RUNNING' AND run_type = 'INCREMENTAL';
    COMMIT;

    SELECT max(d2.full_date) + 1 INTO d
    FROM dw.fact_subscription_daily f JOIN dw.dim_date d2 USING (date_key);
    -- the newest day may be only partly loaded: its run failed after the subscriptions step committed.
    -- Every loader deletes its day before writing, so that day is simply loaded again.
    SELECT r2.status INTO last_status
    FROM etl.load_log l JOIN etl.load_run r2 USING (run_id)
    WHERE l.step LIKE format('extract %s %%', d - 1)
    ORDER BY l.run_id DESC LIMIT 1;
    IF last_status IS NOT NULL AND last_status <> 'SUCCESS' THEN
        RAISE NOTICE 'day % was only partly loaded (run %); loading it again', d - 1, last_status;
        d := d - 1;
    END IF;
    -- at most a month per call, so one call never runs for hours
    d_to := least(d_to, d + 30);

    WHILE d <= d_to LOOP
        INSERT INTO etl.load_run (run_type) VALUES ('INCREMENTAL') RETURNING run_id INTO r;
        COMMIT;
        CALL etl.simulate_source_day(r, d);       COMMIT;   -- 1. extract
        CALL etl.inc_load_subscription(r, d);     COMMIT;   -- 2. transform and load
        CALL etl.inc_load_payment(r, d);          COMMIT;
        CALL etl.inc_load_server_health(r, d);    COMMIT;
        CALL etl.inc_load_viewing(r, d);          COMMIT;
        CALL etl.inc_load_incident(r, d);         COMMIT;
        -- the last day becomes SUCCESS only once the marts show it (below); if the refresh fails, that run stays
        -- unfinished, is marked FAILED later, and the next call loads the day again and refreshes
        IF d < d_to OR NOT p_refresh THEN
            UPDATE etl.load_run SET finished_at = clock_timestamp(), status = 'SUCCESS' WHERE run_id = r;
        END IF;
        COMMIT;
        n_days := n_days + 1;
        last_r := r;
        d := d + 1;
    END LOOP;

    -- 3. refresh the marts once for all new days, or again if an earlier refresh failed and left them behind
    SELECT (SELECT max(full_date) FROM mart.mv_daily_kpi)
           < (SELECT max(d2.full_date) FROM dw.fact_subscription_daily f JOIN dw.dim_date d2 USING (date_key))
    INTO marts_behind;
    IF p_refresh AND (n_days > 0 OR marts_behind) THEN
        CALL etl.refresh_marts(last_r, true);                -- all or nothing, in this transaction
        IF last_r IS NOT NULL THEN
            UPDATE etl.load_run SET finished_at = clock_timestamp(), status = 'SUCCESS' WHERE run_id = last_r;
        END IF;
        COMMIT;
    END IF;

    -- the landing tables keep two weeks of extracts, enough to re-run a day
    DELETE FROM staging.playback_sessions WHERE batch_id > 1 AND loaded_at < now() - interval '14 days';
    DELETE FROM staging.payments WHERE batch_id > 1 AND loaded_at < now() - interval '14 days';
    DELETE FROM staging.server_metrics WHERE batch_id > 1 AND loaded_at < now() - interval '14 days';
    DELETE FROM staging.incidents WHERE batch_id > 1 AND loaded_at < now() - interval '14 days';
    DELETE FROM staging.crm_daily_flows WHERE batch_id > 1 AND loaded_at < now() - interval '14 days';
    COMMIT;
    PERFORM pg_advisory_unlock(hashtext('sahra-incremental-load'));
END $$;

-- ----------------------------------------------------------------------------------------- schedule
-- pg_cron runs the load inside the database every morning at 05:00 UTC (06:00 in Algiers),
-- two hours before the Telegram briefing. Needs the pg_cron extension (available on Aiven).
-- The managed server sometimes drops the cron connection during the mart refresh, so the same call is
-- repeated at 05:45 and 06:15: it picks up where the dead run stopped, and does nothing if all is done.
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_available_extensions WHERE name = 'pg_cron') THEN
        CREATE EXTENSION IF NOT EXISTS pg_cron;
        PERFORM cron.schedule('sahra-daily-load', '0 5 * * *', 'CALL etl.run_incremental_load()');
        PERFORM cron.schedule('sahra-daily-load-retry-1', '45 5 * * *', 'CALL etl.run_incremental_load()');
        PERFORM cron.schedule('sahra-daily-load-retry-2', '15 6 * * *', 'CALL etl.run_incremental_load()');
    END IF;
EXCEPTION WHEN others THEN
    RAISE NOTICE 'pg_cron not scheduled: %', SQLERRM;
END $$;
