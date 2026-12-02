-- =====================================================================================================
-- Sahra DW · 06 · Source profile
-- A small snapshot of the staging area, taken after each load. The online copy of the warehouse ships
-- without the raw staging tables (they are ~480 MB of untyped text), so the dashboard reads what it needs
-- about the sources from these three tables instead.
-- =====================================================================================================
DROP TABLE IF EXISTS etl.source_profile, etl.source_spelling, etl.source_quirk;

-- row count and size of every staging table at the time of the load
CREATE TABLE etl.source_profile AS
SELECT c.relname AS table_name, (xpath('/row/c/text()', query_to_xml(format('SELECT count(*) AS c FROM staging.%I', c.relname), false, true, '')))[1]::text::bigint AS row_count,
       pg_total_relation_size(c.oid) AS bytes, now() AS captured_at
FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'staging' AND c.relkind = 'r';
COMMENT ON TABLE etl.source_profile IS 'Row counts and sizes of the staging tables, captured after the load';

-- how the CRM spells countries, and which ISO code the ETL resolved each spelling to
CREATE TABLE etl.source_spelling AS
SELECT s.country AS raw, count(*)::int AS customers,
       COALESCE(k.country_code, a.country_code,
                (SELECT r.country_code FROM staging.ref_countries r WHERE lower(r.country_name) = lower(trim(s.country)) LIMIT 1)) AS country_code
FROM staging.customers s
LEFT JOIN staging.ref_countries k ON k.country_code = upper(trim(s.country))
LEFT JOIN etl.country_alias a ON a.alias_norm = lower(trim(s.country))
GROUP BY 1, 3;
COMMENT ON TABLE etl.source_spelling IS 'Every spelling of a country found in the CRM and the code the ETL mapped it to';

-- dirty values the ETL fixed on the way in (counted, not rejected)
CREATE TABLE etl.source_quirk AS
SELECT 'payment_rows' AS quirk, count(*)::bigint AS n FROM staging.payments
UNION ALL SELECT 'decimal_comma_amounts', count(*) FILTER (WHERE amount_local LIKE '%,%') FROM staging.payments
UNION ALL SELECT 'messy_city_names', count(*) FILTER (WHERE city <> initcap(trim(city))) FROM staging.customers;
COMMENT ON TABLE etl.source_quirk IS 'Counts of dirty source values the ETL repaired';
