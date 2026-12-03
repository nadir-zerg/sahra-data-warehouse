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
  if (process.env.DATABASE_URL) {
    // the ssl options below must win over the URL's sslmode, which node-postgres reads as verify-full
    const url = new URL(process.env.DATABASE_URL);
    for (const k of ["sslmode", "sslrootcert", "sslcert", "sslkey"]) url.searchParams.delete(k);
    // with the host's CA certificate (DATABASE_CA, PEM) the server is verified; without it the link is still encrypted
    const ca = process.env.DATABASE_CA?.replace(/\\n/g, "\n");
    return { connectionString: url.toString(), ssl: ca ? { ca, rejectUnauthorized: true } : { rejectUnauthorized: false } };
  }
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
