import "server-only";
import { Pool, types } from "pg";
import { attachDatabasePool } from "@vercel/functions";
import { env } from "./env";

// numeric and bigint come back as strings by default; the marts hold values well inside double precision
types.setTypeParser(1700, (v) => parseFloat(v)); // numeric
types.setTypeParser(20, (v) => parseInt(v, 10)); // bigint
types.setTypeParser(1082, (v) => v); // date stays "YYYY-MM-DD"

/** Local dev reads the warehouse settings from sahra/.env; in the cloud, DATABASE_URL or PG* env vars win. */
function settings() {
  if (process.env.DATABASE_URL) {
    // the ssl options below must win over the URL's sslmode, which node-postgres reads as verify-full
    const url = new URL(process.env.DATABASE_URL);
    for (const k of ["sslmode", "sslrootcert", "sslcert", "sslkey"]) url.searchParams.delete(k);
    // with the host's CA certificate (DATABASE_CA, PEM) the server is verified; without it the link is still encrypted
    const ca = process.env.DATABASE_CA?.replace(/\\n/g, "\n");
    return { connectionString: url.toString(), ssl: ca ? { ca, rejectUnauthorized: true } : { rejectUnauthorized: false } };
  }
  return {
    host: env("PGHOST", "localhost"),
    port: Number(env("PGPORT", "5432")),
    user: env("PGUSER", "postgres"),
    password: env("PGPASSWORD"),
    database: env("PGDATABASE", "sahra"),
  };
}

// The free database allows 20 connections in all (17 for this app). Serverless instances are frozen between requests,
// so a client-side idle timer cannot be trusted to run: a frozen or killed instance leaves its connections open on the
// server, and a few of them fill every slot. Three guards:
//  - few connections per instance;
//  - the server itself ends any session idle for more than 60 s (idle_session_timeout, set per connection);
//  - attachDatabasePool closes idle clients before Vercel suspends the instance.
const g = globalThis as unknown as { __sahraPool?: Pool };
export const pool = g.__sahraPool ?? new Pool({
  ...settings(), max: 3, idleTimeoutMillis: 5_000, connectionTimeoutMillis: 10_000,
  options: "-c idle_session_timeout=60000",
});
if (process.env.NODE_ENV !== "production") g.__sahraPool = pool;
if (process.env.VERCEL) attachDatabasePool(pool);

export async function q<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
  const r = await pool.query(sql, params);
  return r.rows as T[];
}
