-- =====================================================================================================
-- Sahra DW · 01 · Schemas and staging area
-- staging = raw copies of the operational sources, every column as text (the ETL does the typing),
-- plus batch metadata so later incremental loads only process new rows.
-- =====================================================================================================
DROP SCHEMA IF EXISTS mart CASCADE;
DROP SCHEMA IF EXISTS dw CASCADE;
DROP SCHEMA IF EXISTS etl CASCADE;
DROP SCHEMA IF EXISTS staging CASCADE;

CREATE SCHEMA staging;   -- raw source copies
CREATE SCHEMA etl;       -- procedures, mappings, logs, rejects
CREATE SCHEMA dw;        -- the warehouse (constellation)
CREATE SCHEMA mart;      -- materialized views for the dashboard

COMMENT ON SCHEMA staging IS 'Raw, untyped copies of the Sahra operational sources';
COMMENT ON SCHEMA etl     IS 'ETL procedures, mapping tables, load log and rejected rows';
COMMENT ON SCHEMA dw      IS 'Sahra data warehouse: constellation of 5 fact tables and 10 dimensions';
COMMENT ON SCHEMA mart    IS 'Materialized views that serve the dashboard, chatbot and MCP server';

-- ---------- reference data (Master data system)
CREATE TABLE staging.ref_countries     (country_code text, country_name text, region text, currency text, utc_offset text);
CREATE TABLE staging.ref_cities        (city_id text, city_name text, country_code text, latitude text, longitude text);
CREATE TABLE staging.ref_plans         (plan_code text, plan_name text, base_price_usd text, max_quality text,
                                        screens text, tier_rank text, launch_date text);
CREATE TABLE staging.ref_prices        (country_code text, plan_code text, valid_from text, local_price text, currency text);
CREATE TABLE staging.ref_fx_rates      (currency text, month text, usd_to_local text);
CREATE TABLE staging.ref_payment_methods (method_code text, method_name text, method_family text);
CREATE TABLE staging.ref_error_codes   (error_code text, category text, severity text, description text);
CREATE TABLE staging.ref_servers       (server_id text, city_name text, country_code text, provider text, capacity_gbps text);

-- ---------- Content management system
CREATE TABLE staging.content_catalog (
    content_id text, title text, content_type text, genre text, original_language text, origin_country text,
    release_year text, is_sahra_original text, ramadan_year text, total_episodes text, episode_minutes text,
    license_cost_usd text, available_from text);

-- ---------- CRM
CREATE TABLE staging.customers (
    customer_id text, signup_date text, gender text, birth_year text, country text, city text, acquisition_channel text,
    batch_id int NOT NULL DEFAULT 1, loaded_at timestamptz NOT NULL DEFAULT now());

CREATE TABLE staging.subscription_events (
    event_id text, customer_id text, event_ts text, event_type text, plan_code text, cancel_type text, city_id text,
    reason text, batch_id int NOT NULL DEFAULT 1, loaded_at timestamptz NOT NULL DEFAULT now());

-- ---------- Billing system
CREATE TABLE staging.payments (
    payment_id text, customer_id text, payment_ts text, plan_code text, method_code text, amount_local text,
    currency text, status text, failure_reason text, attempt_no text, is_renewal text,
    batch_id int NOT NULL DEFAULT 1, loaded_at timestamptz NOT NULL DEFAULT now());

-- ---------- Video player telemetry
CREATE TABLE staging.playback_sessions (
    session_id text, customer_id text, content_id text, episode_no text, start_ts_utc text, device_type text, os text,
    app_version text, server_id text, watch_seconds text, startup_ms text, rebuffer_count text, rebuffer_seconds text,
    avg_bitrate_kbps text, error_code text,
    batch_id int NOT NULL DEFAULT 1, loaded_at timestamptz NOT NULL DEFAULT now());

-- ---------- CDN monitoring and operations
CREATE TABLE staging.server_metrics (
    metric_hour_utc text, server_id text, requests text, errors_5xx text, p95_latency_ms text, cpu_pct text,
    egress_gb text, down_minutes text,
    batch_id int NOT NULL DEFAULT 1, loaded_at timestamptz NOT NULL DEFAULT now());

CREATE TABLE staging.incidents (
    incident_id text, server_id text, started_at_utc text, detected_at_utc text, resolved_at_utc text, category text,
    severity text, error_code text, root_cause text,
    batch_id int NOT NULL DEFAULT 1, loaded_at timestamptz NOT NULL DEFAULT now());
