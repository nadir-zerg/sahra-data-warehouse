-- 07_course.sql: course concepts written in PostgreSQL.
--   1. dw.dim_hierarchy: the dimension hierarchies as metadata (levels from finest to coarsest).
--   2. dw.check_hierarchies(): proves every level determines its parent (functional dependency),
--      which is what makes roll-up along the hierarchy safe.
--   3. mart.v_viewing_country_month: a plain view, kept next to the materialized view so the
--      dashboard can time "stored query" against "stored result".

-- ------------------------------------------------------------------------------------ 1. hierarchies
DROP TABLE IF EXISTS dw.dim_hierarchy CASCADE;
CREATE TABLE dw.dim_hierarchy (
    dimension   text     NOT NULL,       -- table in dw
    hierarchy   text     NOT NULL,
    level_no    smallint NOT NULL,       -- 1 = finest level
    level_name  text     NOT NULL,
    level_expr  text     NOT NULL,       -- column or expression that identifies a member of the level
    PRIMARY KEY (dimension, hierarchy, level_no));
COMMENT ON TABLE dw.dim_hierarchy IS 'Dimension hierarchies (levels and roll-up paths), checked by dw.check_hierarchies()';

INSERT INTO dw.dim_hierarchy VALUES
  -- time: Gregorian calendar, Hijri calendar and the ISO week
  ('dim_date', 'calendar', 1, 'day',     'full_date'),
  ('dim_date', 'calendar', 2, 'month',   'year_month'),
  ('dim_date', 'calendar', 3, 'quarter', $$year || '-Q' || quarter$$),
  ('dim_date', 'calendar', 4, 'year',    'year'),
  ('dim_date', 'hijri',    1, 'day',         'full_date'),
  ('dim_date', 'hijri',    2, 'hijri month', $$hijri_year || '-' || lpad(hijri_month::text, 2, '0')$$),
  ('dim_date', 'hijri',    3, 'hijri year',  'hijri_year'),
  ('dim_date', 'week',     1, 'day',  'full_date'),
  ('dim_date', 'week',     2, 'week', $$extract(isoyear FROM full_date) || '-W' || lpad(week_of_year::text, 2, '0')$$),
  ('dim_hour', 'day part', 1, 'hour',     'hour_key'),
  ('dim_hour', 'day part', 2, 'day part', 'day_part'),
  -- place
  ('dim_geography', 'geography', 1, 'city',    'geo_key'),
  ('dim_geography', 'geography', 2, 'country', 'country_code'),
  ('dim_geography', 'geography', 3, 'region',  'region'),
  ('dim_server', 'cdn', 1, 'server',  'server_id'),
  ('dim_server', 'cdn', 2, 'country', 'country_code'),
  ('dim_server', 'cdn', 3, 'region',  'region'),
  -- customer (SCD type 2: a version belongs to one city; a customer who moved has several versions)
  ('dim_customer', 'home', 1, 'customer version', 'customer_key'),
  ('dim_customer', 'home', 2, 'country',          'home_country_code'),
  ('dim_customer', 'home', 3, 'region',           'home_region'),
  -- catalogue, devices, payments
  ('dim_content', 'genre',    1, 'title',           'content_id'),
  ('dim_content', 'genre',    2, 'genre',           $$content_type || ' / ' || genre$$),
  ('dim_content', 'genre',    3, 'type',            'content_type'),
  ('dim_content', 'language', 1, 'title',           'content_id'),
  ('dim_content', 'language', 2, 'language',        'original_language'),
  ('dim_content', 'language', 3, 'language family', 'language_family'),
  ('dim_device', 'device', 1, 'app version', $$os || ' ' || app_version$$),
  ('dim_device', 'device', 2, 'os',          'os'),
  ('dim_device', 'device', 3, 'device type', 'device_type'),
  ('dim_payment_method', 'method', 1, 'method', 'method_code'),
  ('dim_payment_method', 'method', 2, 'family', 'method_family');

-- ----------------------------------------------------------------------------- 2. hierarchy check
-- For every level and its parent: how many members the level has, and how many of them point to
-- more than one parent. 0 violations = the level functionally determines its parent.
CREATE OR REPLACE FUNCTION dw.check_hierarchies()
RETURNS TABLE (dimension text, hierarchy text, level_no smallint, level_name text, level_expr text,
               parent_name text, members bigint, violations bigint)
LANGUAGE plpgsql STABLE AS $fn$
DECLARE
    h record;
BEGIN
    FOR h IN
        SELECT c.dimension, c.hierarchy, c.level_no, c.level_name, c.level_expr,
               p.level_name AS parent_name, p.level_expr AS parent_expr
        FROM dw.dim_hierarchy c
        LEFT JOIN dw.dim_hierarchy p
               ON p.dimension = c.dimension AND p.hierarchy = c.hierarchy AND p.level_no = c.level_no + 1
        ORDER BY c.dimension, c.hierarchy, c.level_no
    LOOP
        dimension := h.dimension; hierarchy := h.hierarchy; level_no := h.level_no;
        level_name := h.level_name; level_expr := h.level_expr; parent_name := h.parent_name;
        IF h.parent_expr IS NULL THEN
            EXECUTE format('SELECT count(DISTINCT (%s)), 0::bigint FROM dw.%I', h.level_expr, h.dimension)
               INTO members, violations;
        ELSE
            EXECUTE format(
                'SELECT count(*), count(*) FILTER (WHERE n > 1)
                 FROM (SELECT (%s) AS m, count(DISTINCT (%s)) AS n FROM dw.%I GROUP BY 1) s',
                h.level_expr, h.parent_expr, h.dimension)
               INTO members, violations;
        END IF;
        RETURN NEXT;
    END LOOP;
END
$fn$;

-- ------------------------------------------------------------------------------ 3. a plain view
-- Same aggregation as the viewing part of mart.mv_country_month, but only the query is stored:
-- every SELECT on it scans fact_viewing again.
CREATE OR REPLACE VIEW mart.v_viewing_country_month AS
SELECT d.year_month, g.country_code, count(*) AS sessions, round(sum(f.watch_minutes) / 60, 1) AS watch_hours
FROM dw.fact_viewing f
JOIN dw.dim_date d USING (date_key)
JOIN dw.dim_geography g USING (geo_key)
GROUP BY 1, 2;
COMMENT ON VIEW mart.v_viewing_country_month IS 'Plain view: stores the query, not the result (compare with mart.mv_country_month)';
