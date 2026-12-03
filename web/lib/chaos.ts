import "server-only";
import { pool } from "./db";

/**
 * Chaos Mode: throw broken rows at the ETL rules and watch them get caught.
 * One read-only query: it samples real sessions from the warehouse, writes them back out the way the player app
 * sends them (every column as text), breaks some of them on purpose, then applies the same rules as
 * etl.load_fact_viewing (and etl.try_numeric for billing amounts). Nothing is written, so it can run on every click.
 */

export type ChaosKind = "duplicate" | "negative" | "too_long" | "bad_number" | "bad_date" | "bad_content" | "bad_customer";
export const CHAOS_KINDS: ChaosKind[] = ["duplicate", "negative", "too_long", "bad_number", "bad_date", "bad_content", "bad_customer"];

export type ChaosResult = {
  read: number; loaded: number; rejected: number;
  reasons: { reason: string; n: number }[];
  hoursClean: number; hoursNaive: number; hoursTrue: number;
  samples: { session_id: string; watch_seconds: string; start_ts: string; content_id: string; customer_id: string; reason: string }[];
  amounts: { raw: string; parsed: number | null; verdict: string }[];
  ms: number;
};

export const CHAOS_SQL = `-- $1 = rows to sample, $2 = seed (0-100), $3..$9 = how many rows get each kind of damage
WITH base AS (            -- real sessions, written back out as the player sends them: all text
  SELECT f.session_id::text                                   AS session_id,
         c.customer_id::text                                  AS customer_id,
         ct.content_id::text                                  AS content_id,
         to_char(f.started_at_utc, 'YYYY-MM-DD"T"HH24:MI:SS') AS start_ts,
         round(f.watch_minutes * 60)::int::text               AS watch_seconds,
         row_number() OVER (ORDER BY md5(f.session_id::text || $2::text)) AS i
  FROM dw.fact_viewing f
  JOIN dw.dim_customer c  USING (customer_key)
  JOIN dw.dim_content  ct USING (content_key)
  WHERE f.date_key >= 20261101                                -- one partition: prunes the other 43
  ORDER BY md5(f.session_id::text || $2::text)
  LIMIT $1),
k AS (                    -- damage plan: consecutive blocks of rows get one kind of damage each
  SELECT $3::int d, $3::int + $4 neg, $3::int + $4 + $5 lng, $3::int + $4 + $5 + $6 num,
         $3::int + $4 + $5 + $6 + $7 dat, $3::int + $4 + $5 + $6 + $7 + $8 cnt, $3::int + $4 + $5 + $6 + $7 + $8 + $9 cus),
damaged AS (
  SELECT b.*, CASE WHEN i <= k.d THEN 'duplicate' WHEN i <= k.neg THEN 'negative' WHEN i <= k.lng THEN 'too_long'
                   WHEN i <= k.num THEN 'bad_number' WHEN i <= k.dat THEN 'bad_date' WHEN i <= k.cnt THEN 'bad_content'
                   WHEN i <= k.cus THEN 'bad_customer' END AS kind
  FROM base b, k),
raw AS (                  -- what lands in staging.playback_sessions
  SELECT session_id,
         CASE kind WHEN 'bad_customer' THEN '9' || customer_id ELSE customer_id END        AS customer_id,
         CASE kind WHEN 'bad_content'  THEN '9999' || content_id ELSE content_id END       AS content_id,
         CASE kind WHEN 'bad_date' THEN left(start_ts, 5) || '02-31' || substr(start_ts, 11) ELSE start_ts END AS start_ts,
         CASE kind WHEN 'negative' THEN '-' || watch_seconds
                   WHEN 'too_long' THEN (watch_seconds::int + 86400 * 2)::text
                   WHEN 'bad_number' THEN replace(round(watch_seconds::int / 60.0, 1)::text, '.', ',') || ' min'
                   ELSE watch_seconds END                                                  AS watch_seconds,
         kind, 1 AS copy
  FROM damaged
  UNION ALL               -- the player retries and sends the same session twice
  SELECT session_id, customer_id, content_id, start_ts, watch_seconds, kind, 2 FROM damaged WHERE kind = 'duplicate'),
typed AS (                -- typing: a value that cannot be read becomes NULL instead of failing the load
  SELECT r.*,
         CASE WHEN r.watch_seconds ~ '^-?[0-9]+$' THEN r.watch_seconds::int END AS watch,
         CASE WHEN r.start_ts ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T'
               AND substr(r.start_ts, 6, 2)::int BETWEEN 1 AND 12
               AND substr(r.start_ts, 9, 2)::int <= extract(day FROM (date_trunc('month', make_date(left(r.start_ts, 4)::int, substr(r.start_ts, 6, 2)::int, 1)) + interval '1 month - 1 day'))
              THEN r.start_ts::timestamp END AS ts,
         row_number() OVER (PARTITION BY r.session_id ORDER BY r.copy) AS rn
  FROM raw r),
verdict AS (              -- the rules of etl.load_fact_viewing, in the same order
  SELECT t.*,
         CASE WHEN t.rn > 1                    THEN 'duplicate row'
              WHEN t.ts IS NULL                THEN 'unreadable timestamp'
              WHEN t.watch IS NULL             THEN 'unreadable watch time'
              WHEN t.watch < 0                 THEN 'negative watch time'
              WHEN t.watch > 43200             THEN 'watch time over 12 hours'
              WHEN NOT EXISTS (SELECT 1 FROM dw.dim_content c WHERE c.content_id = t.content_id::bigint) THEN 'unknown content_id'
              WHEN NOT EXISTS (SELECT 1 FROM dw.dim_customer c WHERE c.customer_id = t.customer_id::bigint) THEN 'unknown customer'
         END AS reason
  FROM typed t),
amounts(raw) AS (         -- billing amounts as the payment provider sends them
  VALUES ('12.99'), ('12,99'), (' 9.50 '), ('1.299,00'), ('N/A'), ('')),
parsed AS (
  SELECT raw, etl.try_numeric(raw) AS parsed FROM amounts)
SELECT
  (SELECT count(*) FROM verdict)                                           AS read,
  (SELECT count(*) FROM verdict WHERE reason IS NULL)                      AS loaded,
  (SELECT coalesce(jsonb_agg(jsonb_build_object('reason', reason, 'n', n) ORDER BY n DESC), '[]')
     FROM (SELECT reason, count(*) n FROM verdict WHERE reason IS NOT NULL GROUP BY 1) x) AS reasons,
  -- hours if the rows were loaded as they are (a careless load reads "12,5 min" as 12)
  (SELECT round(sum(coalesce(watch, nullif(regexp_replace(watch_seconds, '[^0-9-].*$', ''), '')::int, 0)) / 3600.0, 1) FROM verdict) AS "hoursNaive",
  (SELECT round(sum(watch) FILTER (WHERE reason IS NULL) / 3600.0, 1) FROM verdict) AS "hoursClean",
  (SELECT round(sum(watch_seconds::int) / 3600.0, 1) FROM base)            AS "hoursTrue",
  (SELECT coalesce(jsonb_agg(s), '[]') FROM (
     SELECT DISTINCT ON (reason) session_id, watch_seconds, start_ts, content_id, customer_id, reason
     FROM verdict WHERE reason IS NOT NULL ORDER BY reason, session_id) s) AS samples,
  (SELECT jsonb_agg(jsonb_build_object('raw', raw, 'parsed', parsed,
            'verdict', CASE WHEN parsed IS NULL THEN 'rejected: unreadable amount' ELSE 'loaded' END)) FROM parsed) AS amounts`;

const DEFAULT_SHARE: Record<ChaosKind, number> = {
  duplicate: 0.04, negative: 0.02, too_long: 0.02, bad_number: 0.03, bad_date: 0.02, bad_content: 0.02, bad_customer: 0.02,
};

export async function runChaos(rows: number, level: number, kinds: ChaosKind[], seed: number): Promise<ChaosResult> {
  const counts = CHAOS_KINDS.map((k) => (kinds.includes(k) ? Math.round(rows * DEFAULT_SHARE[k] * level) : 0));
  const client = await pool.connect();
  const t0 = Date.now();
  try {
    await client.query("BEGIN READ ONLY");
    await client.query("SET LOCAL statement_timeout = '15s'");
    const r = await client.query(CHAOS_SQL, [rows, seed, ...counts]);
    const x = r.rows[0];
    const reasons = x.reasons as ChaosResult["reasons"];
    return {
      read: Number(x.read), loaded: Number(x.loaded), rejected: reasons.reduce((a, b) => a + b.n, 0), reasons,
      hoursClean: Number(x.hoursClean), hoursNaive: Number(x.hoursNaive), hoursTrue: Number(x.hoursTrue),
      samples: x.samples, amounts: x.amounts, ms: Date.now() - t0,
    };
  } finally {
    await client.query("ROLLBACK").catch(() => {});
    client.release();
  }
}
