import "server-only";
import fs from "node:fs";
import path from "node:path";

let cache: Record<string, string> | null = null;

/** A setting from the environment, or in local dev from sahra/.env (one level above the web app). */
export function env(key: string, fallback?: string): string | undefined {
  if (process.env[key]) return process.env[key];
  if (!cache) {
    cache = {};
    const file = path.resolve(process.cwd(), "..", ".env");
    if (fs.existsSync(file)) {
      for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
        const m = line.match(/^\s*([A-Z_]+)\s*=\s*(.*)\s*$/);
        if (m) cache[m[1]] = m[2].replace(/^['"]|['"]$/g, "");
      }
    }
  }
  return cache[key] || fallback;
}
