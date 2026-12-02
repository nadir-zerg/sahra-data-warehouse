-- =====================================================================================================
-- Sahra DW · 03 · ETL procedures (staging -> dw)
-- Entry point:  CALL etl.run_full_load();
-- Every step writes one row in etl.load_log; every rejected source row goes to etl.rejects.
-- =====================================================================================================

CREATE OR REPLACE PROCEDURE etl.log(p_run int, p_step text, p_read bigint, p_loaded bigint, p_rejected bigint,
                                    p_started timestamptz)
LANGUAGE sql AS $$
    INSERT INTO etl.load_log(run_id, step, rows_read, rows_loaded, rows_rejected, started_at, finished_at)
    VALUES (p_run, p_step, p_read, p_loaded, p_rejected, p_started, clock_timestamp());
$$;

CREATE OR REPLACE FUNCTION etl.try_numeric(p text) RETURNS numeric
LANGUAGE plpgsql IMMUTABLE AS $$
BEGIN
    RETURN replace(trim(p), ',', '.')::numeric;     -- some billing rows use a decimal comma
EXCEPTION WHEN others THEN
    RETURN NULL;
END $$;

CREATE OR REPLACE FUNCTION etl.date_key(p date) RETURNS int
LANGUAGE sql IMMUTABLE AS $$ SELECT (extract(year FROM p) * 10000 + extract(month FROM p) * 100 + extract(day FROM p))::int $$;

-- ----------------------------------------------------------------------------------------- calendar
CREATE OR REPLACE PROCEDURE etl.load_dim_date(p_run int, p_from date, p_to date)
LANGUAGE plpgsql AS $$
DECLARE t timestamptz := clock_timestamp(); n bigint;
BEGIN
    INSERT INTO dw.dim_date
    SELECT etl.date_key(d), d,
           extract(day FROM d), to_char(d, 'FMDay'), extract(isodow FROM d), extract(isodow FROM d) IN (5, 6),
           extract(week FROM d), extract(month FROM d), to_char(d, 'FMMonth'), extract(quarter FROM d),
           extract(year FROM d), to_char(d, 'YYYY-MM'),
           hd, hm,
           (ARRAY['Muharram','Safar','Rabi al-Awwal','Rabi al-Thani','Jumada al-Ula','Jumada al-Akhirah','Rajab',
                  'Shaban','Ramadan','Shawwal','Dhu al-Qadah','Dhu al-Hijjah'])[hm],
           hy,
           hd || ' ' || (ARRAY['Muharram','Safar','Rabi al-Awwal','Rabi al-Thani','Jumada al-Ula','Jumada al-Akhirah',
                  'Rajab','Shaban','Ramadan','Shawwal','Dhu al-Qadah','Dhu al-Hijjah'])[hm] || ' ' || hy,
           ram_start IS NOT NULL,
           CASE WHEN ram_start IS NOT NULL THEN (d - ram_start + 1) END,
           eid_name IS NOT NULL,
           COALESCE(eid_name, CASE WHEN ram_start IS NOT NULL THEN 'Ramadan' END),
           CASE WHEN ram_start IS NOT NULL THEN 'Ramadan'
                WHEN eid_name IS NOT NULL THEN 'Eid'
                WHEN extract(month FROM d) IN (6, 7, 8) THEN 'Summer'
                ELSE 'Regular' END
    FROM (
        SELECT g::date AS d, r.start_date AS ram_start, e.event_name AS eid_name,
               -- official dates override the arithmetic calendar during Ramadan and Eid
               CASE WHEN r.start_date IS NOT NULL THEN r.hijri_year
                    WHEN e.start_date IS NOT NULL THEN e.hijri_year ELSE h.hy END AS hy,
               CASE WHEN r.start_date IS NOT NULL THEN 9
                    WHEN e.event_name = 'Eid al-Fitr' THEN 10
                    WHEN e.event_name = 'Eid al-Adha' THEN 12 ELSE h.hm END AS hm,
               CASE WHEN r.start_date IS NOT NULL THEN g::date - r.start_date + 1
                    WHEN e.event_name = 'Eid al-Fitr' THEN g::date - e.start_date + 1
                    WHEN e.event_name = 'Eid al-Adha' THEN g::date - e.start_date + 10 ELSE h.hd END AS hd
        FROM generate_series(p_from, p_to, interval '1 day') g
        CROSS JOIN LATERAL etl.to_hijri(g::date) h
        LEFT JOIN etl.islamic_event r ON r.event_name = 'Ramadan' AND g::date BETWEEN r.start_date AND r.end_date
        LEFT JOIN etl.islamic_event e ON e.event_name <> 'Ramadan' AND g::date BETWEEN e.start_date AND e.end_date
    ) x;
    GET DIAGNOSTICS n = ROW_COUNT;
    CALL etl.log(p_run, 'dim_date', n, n, 0, t);

    t := clock_timestamp();
    INSERT INTO dw.dim_hour
    SELECT h, lpad(h::text, 2, '0') || ':00',
           CASE WHEN h < 4 THEN 'Late night' WHEN h < 12 THEN 'Morning' WHEN h < 17 THEN 'Afternoon'
                WHEN h < 20 THEN 'Evening / Iftar' ELSE 'Prime time' END,
           CASE WHEN h < 4 THEN 5 WHEN h < 12 THEN 1 WHEN h < 17 THEN 2 WHEN h < 20 THEN 3 ELSE 4 END
    FROM generate_series(0, 23) h;
    CALL etl.log(p_run, 'dim_hour', 24, 24, 0, t);
END $$;

-- ----------------------------------------------------------------------------------------- reference dimensions
CREATE OR REPLACE PROCEDURE etl.load_reference_dims(p_run int)
LANGUAGE plpgsql AS $$
DECLARE t timestamptz; n bigint; r bigint;
BEGIN
    -- geography (city -> country -> region); key 0 = Unknown
    t := clock_timestamp();
    INSERT INTO dw.dim_geography (geo_key, city_id, city_name, country_code, country_name, region, utc_offset, currency)
    VALUES (0, NULL, 'Unknown', 'XX', 'Unknown', 'Unknown', 0, 'XXX');
    INSERT INTO dw.dim_geography (city_id, city_name, country_code, country_name, region, latitude, longitude,
                                  utc_offset, currency)
    SELECT c.city_id::int, trim(c.city_name), k.country_code, k.country_name, k.region, c.latitude::numeric,
           c.longitude::numeric, k.utc_offset::smallint, k.currency
    FROM staging.ref_cities c JOIN staging.ref_countries k USING (country_code)
    ORDER BY c.city_id::int;
    GET DIAGNOSTICS n = ROW_COUNT;
    CALL etl.log(p_run, 'dim_geography', n, n + 1, 0, t);

    -- typed helper tables for currency conversion and price book
    DROP TABLE IF EXISTS etl.fx_rate, etl.price_book;
    CREATE TABLE etl.fx_rate AS
        SELECT currency::char(3) AS currency, month::date AS month, usd_to_local::numeric AS usd_to_local
        FROM staging.ref_fx_rates;
    ALTER TABLE etl.fx_rate ADD PRIMARY KEY (currency, month);
    CREATE TABLE etl.price_book AS
        SELECT country_code::char(2) AS country_code, plan_code, valid_from::date AS valid_from,
               COALESCE(lead(valid_from::date) OVER (PARTITION BY country_code, plan_code ORDER BY valid_from::date)
                        - 1, DATE '9999-12-31') AS valid_to,
               local_price::numeric AS local_price, currency::char(3) AS currency
        FROM staging.ref_prices;

    t := clock_timestamp();
    INSERT INTO dw.dim_plan (plan_code, plan_name, base_price_usd, max_quality, screens, tier_rank, launch_date)
    SELECT plan_code, plan_name, base_price_usd::numeric, max_quality, screens::smallint, tier_rank::smallint,
           launch_date::date
    FROM staging.ref_plans ORDER BY tier_rank::int;
    GET DIAGNOSTICS n = ROW_COUNT;
    CALL etl.log(p_run, 'dim_plan', n, n, 0, t);

    t := clock_timestamp();
    INSERT INTO dw.dim_payment_method (method_code, method_name, method_family)
    SELECT method_code, method_name, method_family FROM staging.ref_payment_methods;
    GET DIAGNOSTICS n = ROW_COUNT;
    CALL etl.log(p_run, 'dim_payment_method', n, n, 0, t);

    t := clock_timestamp();
    INSERT INTO dw.dim_error (error_key, error_code, category, severity, description)
    VALUES (0, 'NONE', 'None', 'None', 'Session without error');
    INSERT INTO dw.dim_error (error_code, category, severity, description)
    SELECT error_code, category, severity, description FROM staging.ref_error_codes;
    GET DIAGNOSTICS n = ROW_COUNT;
    CALL etl.log(p_run, 'dim_error', n, n + 1, 0, t);

    t := clock_timestamp();
    INSERT INTO dw.dim_server (server_id, city_name, country_code, region, provider, capacity_gbps, geo_key)
    SELECT s.server_id, s.city_name, s.country_code, k.region, s.provider, s.capacity_gbps::int, g.geo_key
    FROM staging.ref_servers s
    JOIN staging.ref_countries k USING (country_code)
    LEFT JOIN dw.dim_geography g ON g.city_name = s.city_name AND g.country_code = s.country_code
    ORDER BY s.server_id;
    GET DIAGNOSTICS n = ROW_COUNT;
    CALL etl.log(p_run, 'dim_server', n, n, 0, t);

    t := clock_timestamp();
    INSERT INTO dw.dim_content (content_id, title, content_type, genre, original_language, language_family,
                                origin_country, release_year, is_sahra_original, is_ramadan_series, ramadan_year,
                                total_episodes, episode_minutes, license_cost_usd, available_from)
    SELECT content_id::int, trim(title), content_type, genre, original_language,
           CASE WHEN original_language IN ('Egyptian','Khaleeji','Levantine','Maghrebi') THEN 'Arabic' ELSE 'Foreign' END,
           origin_country, release_year::smallint, is_sahra_original = 'Y', COALESCE(ramadan_year, '') <> '',
           NULLIF(ramadan_year, '')::smallint, total_episodes::smallint, episode_minutes::smallint,
           license_cost_usd::numeric, available_from::date
    FROM staging.content_catalog ORDER BY content_id::int;
    GET DIAGNOSTICS n = ROW_COUNT;
    CALL etl.log(p_run, 'dim_content', n, n, 0, t);

    -- devices are not a source table: the dimension is built from the distinct values seen in telemetry
    t := clock_timestamp();
    INSERT INTO dw.dim_device (device_key, device_type, os, app_version) VALUES (0, 'Unknown', 'Unknown', 'Unknown');
    INSERT INTO dw.dim_device (device_type, os, app_version)
    SELECT DISTINCT device_type, os, app_version FROM staging.playback_sessions ORDER BY 1, 2, 3;
    GET DIAGNOSTICS n = ROW_COUNT;
    CALL etl.log(p_run, 'dim_device', n, n + 1, 0, t);
END $$;

-- ----------------------------------------------------------------------------------------- customers (SCD2)
CREATE OR REPLACE PROCEDURE etl.load_dim_customer(p_run int)
LANGUAGE plpgsql AS $$
DECLARE t timestamptz := clock_timestamp(); n_read bigint; n bigint; n_rej bigint;
BEGIN
    -- every way a country can be written -> ISO code
    DROP TABLE IF EXISTS etl.country_lookup;
    CREATE TABLE etl.country_lookup AS
        SELECT DISTINCT alias_norm, country_code FROM (
            SELECT lower(country_name) AS alias_norm, country_code::char(2) FROM staging.ref_countries
            UNION ALL SELECT lower(country_code), country_code::char(2) FROM staging.ref_countries
            UNION ALL SELECT alias_norm, country_code FROM etl.country_alias) a;

    -- cleaned CRM extract: normalise country spellings and city names, de-duplicate
    DROP TABLE IF EXISTS etl.customer_clean;
    CREATE TABLE etl.customer_clean AS
    SELECT DISTINCT ON (c.customer_id::int)
           c.customer_id::int AS customer_id, c.signup_date::date AS signup_date, upper(trim(c.gender))::char(1) AS gender,
           c.birth_year::smallint AS birth_year, cl.country_code, rc.city_id::int AS city_id, c.acquisition_channel,
           c.country AS raw_country, c.city AS raw_city
    FROM staging.customers c
    LEFT JOIN etl.country_lookup cl ON cl.alias_norm = lower(trim(c.country))
    LEFT JOIN staging.ref_cities rc ON lower(trim(rc.city_name)) = lower(trim(c.city)) AND rc.country_code = cl.country_code
    ORDER BY c.customer_id::int, c.loaded_at DESC;
    SELECT count(*) INTO n_read FROM staging.customers;

    INSERT INTO etl.rejects (run_id, source_table, source_key, reason, raw_row)
    SELECT p_run, 'customers', customer_id::text,
           CASE WHEN country_code IS NULL THEN 'unknown country: ' || raw_country ELSE 'unknown city: ' || raw_city END,
           to_jsonb(cc)
    FROM etl.customer_clean cc WHERE country_code IS NULL OR city_id IS NULL;
    GET DIAGNOSTICS n_rej = ROW_COUNT;
    DELETE FROM etl.customer_clean WHERE country_code IS NULL OR city_id IS NULL;
    ALTER TABLE etl.customer_clean ADD PRIMARY KEY (customer_id);
    ANALYZE etl.customer_clean;

    -- versions: one at sign-up, one per relocation (MOVE events)
    INSERT INTO dw.dim_customer (customer_id, version, gender, birth_year, age_band, signup_date, acquisition_channel,
                                 geo_key, home_city, home_country_code, home_region, valid_from, valid_to, is_current)
    WITH v AS (
        SELECT customer_id, signup_date AS from_date, city_id, 0 AS is_move FROM etl.customer_clean
        UNION ALL
        SELECT e.customer_id::int, e.event_ts::timestamp::date, e.city_id::int, 1
        FROM staging.subscription_events e
        JOIN etl.customer_clean c ON c.customer_id = e.customer_id::int
        WHERE upper(e.event_type) = 'MOVE' AND COALESCE(e.city_id, '') <> ''
    ), v1 AS (     -- several changes on one day: keep the last
        SELECT DISTINCT ON (customer_id, from_date) * FROM v ORDER BY customer_id, from_date, is_move DESC
    ), v2 AS (
        SELECT v1.*, row_number() OVER w AS version, lead(from_date) OVER w AS next_from
        FROM v1 WINDOW w AS (PARTITION BY customer_id ORDER BY from_date)
    )
    SELECT v2.customer_id, v2.version, c.gender, c.birth_year,
           CASE WHEN 2026 - c.birth_year < 25 THEN '18-24' WHEN 2026 - c.birth_year < 35 THEN '25-34'
                WHEN 2026 - c.birth_year < 45 THEN '35-44' WHEN 2026 - c.birth_year < 55 THEN '45-54' ELSE '55+' END,
           c.signup_date, c.acquisition_channel, g.geo_key, g.city_name, g.country_code, g.region,
           CASE WHEN v2.version = 1 THEN DATE '1900-01-01' ELSE v2.from_date END,
           COALESCE(v2.next_from - 1, DATE '9999-12-31'),
           v2.next_from IS NULL
    FROM v2
    JOIN etl.customer_clean c USING (customer_id)
    JOIN dw.dim_geography g ON g.city_id = v2.city_id;
    GET DIAGNOSTICS n = ROW_COUNT;
    ANALYZE dw.dim_customer;
    CALL etl.log(p_run, 'dim_customer (SCD2)', n_read, n, n_rej, t);
END $$;

-- ----------------------------------------------------------------------------------------- subscription state
-- Rebuilds, for every customer, the sequence of states (plan, city, active?) from the event log.
CREATE OR REPLACE PROCEDURE etl.build_subscription_state(p_run int)
LANGUAGE plpgsql AS $$
DECLARE t timestamptz := clock_timestamp(); n bigint; n_read bigint;
BEGIN
    SELECT count(*) INTO n_read FROM staging.subscription_events;
    DROP TABLE IF EXISTS etl.sub_state;
    CREATE TABLE etl.sub_state AS
    WITH ev AS (
        SELECT e.event_id::bigint AS event_id, e.customer_id::int AS customer_id, e.event_ts::timestamp AS ts,
               upper(trim(e.event_type)) AS event_type, NULLIF(e.plan_code, '') AS plan_code,
               NULLIF(e.cancel_type, '') AS cancel_type, NULLIF(e.city_id, '')::int AS city_id,
               CASE WHEN upper(e.event_type) IN ('START', 'REACTIVATE') THEN true
                    WHEN upper(e.event_type) = 'CANCEL' THEN false END AS act
        FROM staging.subscription_events e
        JOIN etl.customer_clean c ON c.customer_id = e.customer_id::int
    ), g AS (      -- running counters create groups for "carry the last known value forward"
        SELECT ev.*, count(city_id) OVER w AS city_grp, count(act) OVER w AS act_grp, row_number() OVER w AS rn
        FROM ev WINDOW w AS (PARTITION BY customer_id ORDER BY ts, event_id)
    ), f AS (
        SELECT g.*,
               COALESCE(first_value(g.city_id) OVER (PARTITION BY g.customer_id, g.city_grp ORDER BY g.ts, g.event_id),
                        c.city_id) AS city_now,
               first_value(g.act) OVER (PARTITION BY g.customer_id, g.act_grp ORDER BY g.ts, g.event_id) AS active_now
        FROM g JOIN etl.customer_clean c USING (customer_id)
    )
    SELECT customer_id, event_id, rn, ts, event_type, plan_code, cancel_type, city_now, active_now,
           -- first state starts a day early: a viewer's UTC time can fall on the day before the local sign-up date
           CASE WHEN rn = 1 THEN date_trunc('day', ts) - interval '1 day' ELSE ts END AS ts_from,
           COALESCE(lead(ts) OVER (PARTITION BY customer_id ORDER BY ts, event_id), TIMESTAMP '9999-12-31') AS ts_to
    FROM f;
    CREATE INDEX ON etl.sub_state (customer_id, ts_from);
    ANALYZE etl.sub_state;
    GET DIAGNOSTICS n = ROW_COUNT;
    SELECT count(*) INTO n FROM etl.sub_state;
    CALL etl.log(p_run, 'subscription state (from events)', n_read, n, n_read - n, t);
END $$;

-- ----------------------------------------------------------------------------------------- fact_subscription_daily
CREATE OR REPLACE PROCEDURE etl.load_fact_subscription_daily(p_run int, p_from date, p_to date)
LANGUAGE plpgsql AS $$
DECLARE t timestamptz := clock_timestamp(); n bigint;
BEGIN
    INSERT INTO dw.fact_subscription_daily
    WITH day_state AS (           -- state at the end of each day where something changed
        SELECT DISTINCT ON (customer_id, ts::date) customer_id, ts::date AS day_from, plan_code, city_now, active_now
        FROM etl.sub_state ORDER BY customer_id, ts::date, ts DESC, event_id DESC
    ), iv AS (
        SELECT d.*, COALESCE(lead(day_from) OVER (PARTITION BY customer_id ORDER BY day_from), DATE '2100-01-01') AS day_to
        FROM day_state d
    ), deltas AS (                -- +1 when a subscription starts being counted, -1 when it stops
        SELECT greatest(day_from, p_from) AS d, plan_code, city_now AS city_id, 1 AS delta
        FROM iv WHERE active_now AND day_to > p_from AND day_from <= p_to
        UNION ALL
        SELECT day_to, plan_code, city_now, -1
        FROM iv WHERE active_now AND day_to > p_from AND day_to <= p_to
    ), agg AS (
        SELECT d, plan_code, city_id, sum(delta) AS delta FROM deltas GROUP BY 1, 2, 3
    ), combos AS (
        SELECT DISTINCT plan_code, city_id FROM deltas
    ), grid AS (
        SELECT g::date AS d, c.plan_code, c.city_id
        FROM generate_series(p_from, p_to, interval '1 day') g CROSS JOIN combos c
    ), running AS (
        SELECT grid.d, grid.plan_code, grid.city_id,
               sum(COALESCE(agg.delta, 0)) OVER (PARTITION BY grid.plan_code, grid.city_id ORDER BY grid.d) AS active
        FROM grid LEFT JOIN agg USING (d, plan_code, city_id)
    ), flows AS (
        SELECT ts::date AS d, plan_code, city_now AS city_id,
               count(*) FILTER (WHERE event_type = 'START') AS new_subs,
               count(*) FILTER (WHERE event_type = 'REACTIVATE') AS reactivated,
               count(*) FILTER (WHERE event_type = 'CANCEL' AND cancel_type = 'VOLUNTARY') AS churn_vol,
               count(*) FILTER (WHERE event_type = 'CANCEL' AND cancel_type = 'INVOLUNTARY') AS churn_invol
        FROM etl.sub_state WHERE ts::date BETWEEN p_from AND p_to GROUP BY 1, 2, 3
    )
    SELECT etl.date_key(r.d), pl.plan_key, g.geo_key, r.active::int,
           COALESCE(f.new_subs, 0), COALESCE(f.reactivated, 0), COALESCE(f.churn_vol, 0), COALESCE(f.churn_invol, 0),
           round(r.active * COALESCE(pb.local_price / fx.usd_to_local, pl.base_price_usd), 2)
    FROM running r
    LEFT JOIN flows f USING (d, plan_code, city_id)
    JOIN dw.dim_plan pl ON pl.plan_code = r.plan_code
    JOIN dw.dim_geography g ON g.city_id = r.city_id
    LEFT JOIN etl.price_book pb ON pb.country_code = g.country_code AND pb.plan_code = r.plan_code
                                AND r.d BETWEEN pb.valid_from AND pb.valid_to
    LEFT JOIN etl.fx_rate fx ON fx.currency = pb.currency AND fx.month = date_trunc('month', r.d)::date
    WHERE r.active > 0 OR f.new_subs > 0 OR f.reactivated > 0 OR f.churn_vol > 0 OR f.churn_invol > 0;
    GET DIAGNOSTICS n = ROW_COUNT;
    CALL etl.log(p_run, 'fact_subscription_daily', NULL, n, 0, t);
END $$;

-- ----------------------------------------------------------------------------------------- fact_payment
CREATE OR REPLACE PROCEDURE etl.load_fact_payment(p_run int)
LANGUAGE plpgsql AS $$
DECLARE t timestamptz := clock_timestamp(); n_read bigint; n bigint; n_rej bigint;
BEGIN
    DROP TABLE IF EXISTS etl.payment_stage;
    CREATE UNLOGGED TABLE etl.payment_stage AS
    SELECT p.*, p.payment_ts::timestamp AS ts, etl.try_numeric(p.amount_local) AS amount
    FROM staging.payments p;
    ANALYZE etl.payment_stage;
    SELECT count(*) INTO n_read FROM etl.payment_stage;

    INSERT INTO etl.rejects (run_id, source_table, source_key, reason, raw_row)
    SELECT p_run, 'payments', s.payment_id,
           CASE WHEN s.amount IS NULL THEN 'unreadable amount' ELSE 'unknown customer' END,
           to_jsonb(s) - 'ts' - 'amount'
    FROM etl.payment_stage s
    WHERE s.amount IS NULL OR NOT EXISTS (SELECT 1 FROM etl.customer_clean c WHERE c.customer_id = s.customer_id::int);
    GET DIAGNOSTICS n_rej = ROW_COUNT;

    INSERT INTO dw.fact_payment
    SELECT s.payment_id::bigint, etl.date_key(s.ts::date), dc.customer_key, pl.plan_key, dc.geo_key,
           pm.payment_method_key, s.ts, upper(s.status), NULLIF(s.failure_reason, ''), s.attempt_no::smallint,
           s.is_renewal = 'Y', s.currency, s.amount, fx.usd_to_local, round(s.amount / fx.usd_to_local, 2)
    FROM etl.payment_stage s
    JOIN dw.dim_customer dc ON dc.customer_id = s.customer_id::int AND s.ts::date BETWEEN dc.valid_from AND dc.valid_to
    JOIN dw.dim_plan pl ON pl.plan_code = s.plan_code
    JOIN dw.dim_payment_method pm ON pm.method_code = s.method_code
    JOIN etl.fx_rate fx ON fx.currency = s.currency AND fx.month = date_trunc('month', s.ts)::date
    WHERE s.amount IS NOT NULL;
    GET DIAGNOSTICS n = ROW_COUNT;
    CALL etl.log(p_run, 'fact_payment', n_read, n, n_rej, t);
    DROP TABLE etl.payment_stage;
END $$;

-- ----------------------------------------------------------------------------------------- fact_viewing
CREATE OR REPLACE PROCEDURE etl.load_fact_viewing(p_run int, p_batch_from int DEFAULT 1)
LANGUAGE plpgsql AS $$
DECLARE t timestamptz := clock_timestamp(); n_read bigint; n bigint; n_dup bigint; n_bad bigint;
BEGIN
    DROP TABLE IF EXISTS etl.viewing_stage;
    -- typed copy of the new rows (typing once, then ANALYZE, gives the planner real statistics)
    CREATE UNLOGGED TABLE etl.viewing_stage AS
    SELECT s.session_id::bigint AS session_id, s.customer_id::int AS customer_id, s.content_id::int AS content_id,
           NULLIF(s.episode_no, '')::smallint AS episode_no, s.start_ts_utc::timestamp AS ts,
           s.start_ts_utc::timestamp::date AS ts_date, s.device_type, s.os, s.app_version, s.server_id,
           s.watch_seconds::int AS watch_seconds, s.startup_ms::int AS startup_ms,
           s.rebuffer_count::smallint AS rebuffer_count, s.rebuffer_seconds::numeric AS rebuffer_seconds,
           s.avg_bitrate_kbps::int AS avg_bitrate_kbps, NULLIF(s.error_code, '') AS error_code,
           row_number() OVER (PARTITION BY s.session_id ORDER BY s.loaded_at) AS rn
    FROM staging.playback_sessions s WHERE s.batch_id >= p_batch_from;
    ANALYZE etl.viewing_stage;
    SELECT count(*) INTO n_read FROM etl.viewing_stage;

    -- 1. exact duplicates sent twice by the player
    INSERT INTO etl.rejects (run_id, source_table, source_key, reason, raw_row)
    SELECT p_run, 'playback_sessions', session_id::text, 'duplicate row', to_jsonb(v) - 'rn'
    FROM etl.viewing_stage v WHERE rn > 1;
    GET DIAGNOSTICS n_dup = ROW_COUNT;

    -- 2. impossible values and orphans
    INSERT INTO etl.rejects (run_id, source_table, source_key, reason, raw_row)
    SELECT p_run, 'playback_sessions', v.session_id::text,
           CASE WHEN v.watch_seconds < 0 THEN 'negative watch time'
                WHEN v.watch_seconds > 43200 THEN 'watch time over 12 hours'
                WHEN c.content_id IS NULL THEN 'unknown content_id ' || v.content_id
                ELSE 'unknown customer' END,
           to_jsonb(v) - 'rn'
    FROM etl.viewing_stage v
    LEFT JOIN dw.dim_content c ON c.content_id = v.content_id
    LEFT JOIN etl.customer_clean cc ON cc.customer_id = v.customer_id
    WHERE v.rn = 1 AND (v.watch_seconds NOT BETWEEN 0 AND 43200 OR c.content_id IS NULL OR cc.customer_id IS NULL);
    GET DIAGNOSTICS n_bad = ROW_COUNT;

    -- 3. load: surrogate-key lookups, UTC -> viewer's local time, plan at the time of viewing
    INSERT INTO dw.fact_viewing
    SELECT etl.date_key(l.local_ts::date), extract(hour FROM l.local_ts)::smallint,
           dc.customer_key, ct.content_key, COALESCE(dv.device_key, 0), dc.geo_key, sv.server_key, pl.plan_key,
           COALESCE(er.error_key, 0), v.session_id, v.episode_no, v.ts,
           round(v.watch_seconds / 60.0, 2), ct.episode_minutes,
           v.watch_seconds >= ct.episode_minutes * 60 * 0.9,
           v.startup_ms, v.rebuffer_count, v.rebuffer_seconds, v.avg_bitrate_kbps
    FROM etl.viewing_stage v
    JOIN dw.dim_customer dc ON dc.customer_id = v.customer_id AND v.ts_date BETWEEN dc.valid_from AND dc.valid_to
    JOIN dw.dim_geography g ON g.geo_key = dc.geo_key
    CROSS JOIN LATERAL (SELECT v.ts + make_interval(hours => g.utc_offset) AS local_ts) l
    JOIN dw.dim_content ct ON ct.content_id = v.content_id
    JOIN dw.dim_server sv ON sv.server_id = v.server_id
    JOIN etl.sub_state s ON s.customer_id = v.customer_id AND v.ts >= s.ts_from AND v.ts < s.ts_to
    JOIN dw.dim_plan pl ON pl.plan_code = s.plan_code
    LEFT JOIN dw.dim_device dv ON dv.device_type = v.device_type AND dv.os = v.os AND dv.app_version = v.app_version
    LEFT JOIN dw.dim_error er ON er.error_code = v.error_code
    WHERE v.rn = 1 AND v.watch_seconds BETWEEN 0 AND 43200;
    GET DIAGNOSTICS n = ROW_COUNT;

    -- 4. valid rows that still found no customer version or subscription state: log them too
    IF n_read - n_dup - n_bad - n > 0 THEN
        INSERT INTO etl.rejects (run_id, source_table, source_key, reason, raw_row)
        SELECT p_run, 'playback_sessions', v.session_id::text, 'no subscription state at viewing time', to_jsonb(v) - 'rn'
        FROM etl.viewing_stage v
        WHERE v.rn = 1 AND v.watch_seconds BETWEEN 0 AND 43200
          AND NOT EXISTS (SELECT 1 FROM dw.fact_viewing f WHERE f.session_id = v.session_id)
          AND NOT EXISTS (SELECT 1 FROM etl.rejects r WHERE r.run_id = p_run AND r.source_table = 'playback_sessions'
                                                         AND r.source_key = v.session_id::text);
    END IF;
    CALL etl.log(p_run, 'fact_viewing', n_read, n, n_read - n, t);
    DROP TABLE etl.viewing_stage;
END $$;

-- ----------------------------------------------------------------------------------------- fact_server_health
CREATE OR REPLACE PROCEDURE etl.load_fact_server_health(p_run int)
LANGUAGE plpgsql AS $$
DECLARE t timestamptz := clock_timestamp(); n_read bigint; n bigint;
BEGIN
    SELECT count(*) INTO n_read FROM staging.server_metrics;
    INSERT INTO dw.fact_server_health
    SELECT etl.date_key(h::date), extract(hour FROM h)::smallint, sv.server_key, m.requests::int, m.errors_5xx::int,
           m.p95_latency_ms::int, m.cpu_pct::numeric, m.egress_gb::numeric, m.down_minutes::smallint
    FROM (SELECT sm.*, sm.metric_hour_utc::timestamp AS h FROM staging.server_metrics sm) m
    JOIN dw.dim_server sv ON sv.server_id = m.server_id;
    GET DIAGNOSTICS n = ROW_COUNT;
    CALL etl.log(p_run, 'fact_server_health', n_read, n, n_read - n, t);
END $$;

-- ----------------------------------------------------------------------------------------- fact_incident
CREATE OR REPLACE PROCEDURE etl.load_fact_incident(p_run int)
LANGUAGE plpgsql AS $$
DECLARE t timestamptz := clock_timestamp(); n_read bigint; n bigint;
BEGIN
    SELECT count(*) INTO n_read FROM staging.incidents;
    -- the few sessions that failed (about 1%), indexed once instead of scanning the fact per incident
    DROP TABLE IF EXISTS etl.error_sessions;
    CREATE UNLOGGED TABLE etl.error_sessions AS
        SELECT server_key, started_at_utc, customer_key FROM dw.fact_viewing WHERE error_key <> 0;
    CREATE INDEX ON etl.error_sessions (server_key, started_at_utc);
    ANALYZE etl.error_sessions;
    INSERT INTO dw.fact_incident (incident_id, server_key, error_key, started_date_key, detected_date_key,
                                  resolved_date_key, started_at_utc, detected_at_utc, resolved_at_utc, category,
                                  severity, root_cause, mttd_minutes, mttr_minutes, sessions_affected,
                                  customers_affected, est_revenue_at_risk_usd)
    SELECT i.incident_id, sv.server_key, er.error_key,
           etl.date_key(i.st::date), etl.date_key(i.dt::date), etl.date_key(i.rt::date), i.st, i.dt, i.rt,
           i.category, i.severity, i.root_cause,
           (extract(epoch FROM i.dt - i.st) / 60)::int, (extract(epoch FROM i.rt - i.st) / 60)::int,
           imp.sessions, imp.customers,
           round(imp.customers * COALESCE(arpu.v, 6), 2)
    FROM (SELECT x.*, x.started_at_utc::timestamp AS st, x.detected_at_utc::timestamp AS dt,
                 x.resolved_at_utc::timestamp AS rt FROM staging.incidents x) i
    JOIN dw.dim_server sv ON sv.server_id = i.server_id
    JOIN dw.dim_error er ON er.error_code = i.error_code
    CROSS JOIN LATERAL (
        SELECT count(*) AS sessions, count(DISTINCT f.customer_key) AS customers
        FROM etl.error_sessions f
        WHERE f.server_key = sv.server_key AND f.started_at_utc >= i.st AND f.started_at_utc < i.rt) imp
    CROSS JOIN LATERAL (   -- average monthly revenue per subscriber on that day
        SELECT sum(mrr_usd) / NULLIF(sum(active_subscribers), 0) AS v
        FROM dw.fact_subscription_daily WHERE date_key = etl.date_key(i.st::date)) arpu;
    GET DIAGNOSTICS n = ROW_COUNT;
    CALL etl.log(p_run, 'fact_incident (accumulating)', n_read, n, n_read - n, t);
END $$;

-- ----------------------------------------------------------------------------------------- orchestration
-- Bulk loads are fastest without indexes and foreign keys: drop them first, 04_physical.sql rebuilds them.
CREATE OR REPLACE PROCEDURE etl.drop_physical()
LANGUAGE plpgsql AS $$
DECLARE r record;
BEGIN
    FOR r IN SELECT c.conrelid::regclass AS tbl, c.conname FROM pg_constraint c
             JOIN pg_class t ON t.oid = c.conrelid JOIN pg_namespace n ON n.oid = t.relnamespace
             WHERE n.nspname = 'dw' AND (c.contype = 'f' OR (c.contype = 'p' AND t.relname IN
                   ('fact_viewing','fact_payment','fact_subscription_daily','fact_server_health')))
               AND c.conparentid = 0
             ORDER BY c.contype DESC LOOP          -- foreign keys before primary keys
        EXECUTE format('ALTER TABLE %s DROP CONSTRAINT IF EXISTS %I', r.tbl, r.conname);
    END LOOP;
    FOR r IN SELECT indexname FROM pg_indexes WHERE schemaname = 'dw' AND indexname LIKE 'ix\_%' LOOP
        EXECUTE format('DROP INDEX IF EXISTS dw.%I', r.indexname);
    END LOOP;
END $$;
CREATE OR REPLACE PROCEDURE etl.run_full_load()
LANGUAGE plpgsql AS $$
DECLARE r int; d_from date := DATE '2024-01-01'; d_to date;
BEGIN
    INSERT INTO etl.load_run (run_type) VALUES ('FULL') RETURNING run_id INTO r;
    SELECT max(start_ts_utc)::date INTO d_to FROM staging.playback_sessions;
    CALL etl.drop_physical();
    TRUNCATE dw.fact_viewing, dw.fact_payment, dw.fact_subscription_daily, dw.fact_server_health, dw.fact_incident,
             dw.dim_customer, dw.dim_content, dw.dim_device, dw.dim_server, dw.dim_payment_method, dw.dim_error,
             dw.dim_plan, dw.dim_geography, dw.dim_hour, dw.dim_date RESTART IDENTITY;
    COMMIT;
    CALL etl.load_dim_date(r, DATE '2023-01-01', DATE '2027-12-31');  COMMIT;
    CALL etl.load_reference_dims(r);                                  COMMIT;
    CALL etl.load_dim_customer(r);                                    COMMIT;
    CALL etl.build_subscription_state(r);                             COMMIT;
    CALL etl.load_fact_subscription_daily(r, d_from, d_to);           COMMIT;
    CALL etl.load_fact_payment(r);                                    COMMIT;
    CALL etl.load_fact_viewing(r);                                    COMMIT;
    CALL etl.load_fact_server_health(r);                              COMMIT;
    CALL etl.load_fact_incident(r);                                   COMMIT;
    UPDATE etl.load_run SET finished_at = clock_timestamp(), status = 'SUCCESS' WHERE run_id = r;
END $$;
