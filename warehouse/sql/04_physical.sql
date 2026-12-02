-- =====================================================================================================
-- Sahra DW · 04 · Physical design, applied after the bulk load
--   * primary keys and foreign keys (referential integrity of the constellation)
--   * BRIN indexes on date keys: rows arrive in time order, so a tiny BRIN index prunes most blocks
--   * B-tree indexes on frequent join/filter keys
--   * partial indexes for the rare rows the dashboard looks for (errors, failed payments)
-- PostgreSQL has no stored bitmap index (Oracle does); it combines B-tree/BRIN indexes into
-- bitmap index scans at query time instead.
-- =====================================================================================================

CALL etl.drop_physical();   -- makes this script re-runnable

-- ---------- keys
ALTER TABLE dw.fact_viewing            ADD PRIMARY KEY (session_id, date_key);   -- must include the partition key
ALTER TABLE dw.fact_payment            ADD PRIMARY KEY (payment_id);
ALTER TABLE dw.fact_subscription_daily ADD PRIMARY KEY (date_key, plan_key, geo_key);
ALTER TABLE dw.fact_server_health      ADD PRIMARY KEY (server_key, date_key, hour_key);

ALTER TABLE dw.fact_viewing
    ADD FOREIGN KEY (date_key)     REFERENCES dw.dim_date,
    ADD FOREIGN KEY (hour_key)     REFERENCES dw.dim_hour,
    ADD FOREIGN KEY (customer_key) REFERENCES dw.dim_customer,
    ADD FOREIGN KEY (content_key)  REFERENCES dw.dim_content,
    ADD FOREIGN KEY (device_key)   REFERENCES dw.dim_device,
    ADD FOREIGN KEY (geo_key)      REFERENCES dw.dim_geography,
    ADD FOREIGN KEY (server_key)   REFERENCES dw.dim_server,
    ADD FOREIGN KEY (plan_key)     REFERENCES dw.dim_plan,
    ADD FOREIGN KEY (error_key)    REFERENCES dw.dim_error;
ALTER TABLE dw.fact_payment
    ADD FOREIGN KEY (date_key)           REFERENCES dw.dim_date,
    ADD FOREIGN KEY (customer_key)       REFERENCES dw.dim_customer,
    ADD FOREIGN KEY (plan_key)           REFERENCES dw.dim_plan,
    ADD FOREIGN KEY (geo_key)            REFERENCES dw.dim_geography,
    ADD FOREIGN KEY (payment_method_key) REFERENCES dw.dim_payment_method;
ALTER TABLE dw.fact_subscription_daily
    ADD FOREIGN KEY (date_key) REFERENCES dw.dim_date,
    ADD FOREIGN KEY (plan_key) REFERENCES dw.dim_plan,
    ADD FOREIGN KEY (geo_key)  REFERENCES dw.dim_geography;
ALTER TABLE dw.fact_server_health
    ADD FOREIGN KEY (date_key)   REFERENCES dw.dim_date,
    ADD FOREIGN KEY (hour_key)   REFERENCES dw.dim_hour,
    ADD FOREIGN KEY (server_key) REFERENCES dw.dim_server;
ALTER TABLE dw.fact_incident
    ADD FOREIGN KEY (server_key)        REFERENCES dw.dim_server,
    ADD FOREIGN KEY (error_key)         REFERENCES dw.dim_error,
    ADD FOREIGN KEY (started_date_key)  REFERENCES dw.dim_date,
    ADD FOREIGN KEY (detected_date_key) REFERENCES dw.dim_date,
    ADD FOREIGN KEY (resolved_date_key) REFERENCES dw.dim_date;
ALTER TABLE dw.dim_customer ADD FOREIGN KEY (geo_key) REFERENCES dw.dim_geography;
ALTER TABLE dw.dim_server   ADD FOREIGN KEY (geo_key) REFERENCES dw.dim_geography;

-- ---------- indexes
CREATE INDEX ix_viewing_date_brin    ON dw.fact_viewing USING brin (date_key);
CREATE INDEX ix_viewing_content      ON dw.fact_viewing (content_key);
CREATE INDEX ix_viewing_customer     ON dw.fact_viewing (customer_key);
CREATE INDEX ix_viewing_geo_date     ON dw.fact_viewing (geo_key, date_key);
CREATE INDEX ix_viewing_errors       ON dw.fact_viewing (server_key, started_at_utc) WHERE error_key <> 0;  -- partial

CREATE INDEX ix_payment_date_brin    ON dw.fact_payment USING brin (date_key);
CREATE INDEX ix_payment_customer     ON dw.fact_payment (customer_key);
CREATE INDEX ix_payment_failed       ON dw.fact_payment (geo_key, date_key) WHERE status = 'FAILED';    -- partial

CREATE INDEX ix_subs_geo             ON dw.fact_subscription_daily (geo_key, date_key);
CREATE INDEX ix_health_date_brin     ON dw.fact_server_health USING brin (date_key);
CREATE INDEX ix_incident_server      ON dw.fact_incident (server_key, started_at_utc);

CREATE INDEX ix_customer_nk          ON dw.dim_customer (customer_id, valid_from);
CREATE INDEX ix_customer_geo         ON dw.dim_customer (geo_key);
CREATE INDEX ix_date_ramadan         ON dw.dim_date (date_key) WHERE is_ramadan;                         -- partial

ANALYZE;
