import "server-only";
import fs from "node:fs";
import path from "node:path";
import { Pool, types } from "pg";

// numeric and bigint come back as strings by default; the marts hold values well inside double precision
types.setTypeParser(1700, (v) => parseFloat(v)); // numeric
types.setTypeParser(20, (v) => parseInt(v, 10)); // bigint
types.setTypeParser(1082, (v) => v); // date stays "YYYY-MM-DD"

/** Local dev reads the warehouse settings from sahra/.env; in the cloud, DATABASE_URL or PG* env vars win. */
function settings() {
  if (process.env.DATABASE_URL) return { connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } };
  const env: Record<string, string> = {};
  const file = path.resolve(process.cwd(), "..", ".env");
  if (fs.existsSync(file)) {
    for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Z_]+)\s*=\s*(.*)\s*$/);
      if (m) env[m[1]] = m[2].replace(/^['"]|['"]$/g, "");
    }
  }
  const get = (k: string, d?: string) => process.env[k] ?? env[k] ?? d;
  return {
    host: get("PGHOST", "localhost"),
    port: Number(get("PGPORT", "5432")),
    user: get("PGUSER", "postgres"),
    password: get("PGPASSWORD"),
    database: get("PGDATABASE", "sahra"),
  };
}

const g = globalThis as unknown as { __sahraPool?: Pool };
export const pool = g.__sahraPool ?? new Pool({ ...settings(), max: 5, connectionTimeoutMillis: 10_000 });
if (process.env.NODE_ENV !== "production") g.__sahraPool = pool;

export async function q<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
  const r = await pool.query(sql, params);
  return r.rows as T[];
}
