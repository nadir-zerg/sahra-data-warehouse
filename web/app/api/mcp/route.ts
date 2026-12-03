import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { timingSafeEqual } from "node:crypto";
import { env } from "@/lib/env";
import { buildServer } from "@/lib/mcp";

/**
 * POST /api/mcp · Sahra's warehouse as a remote MCP server (Streamable HTTP, stateless, JSON responses).
 * When MCP_TOKEN is set, a client must send it as "Authorization: Bearer <token>" or as ?key=<token>.
 */
export const maxDuration = 60;

function authorized(req: Request) {
  const token = env("MCP_TOKEN");
  if (!token) return true;
  const given = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? new URL(req.url).searchParams.get("key") ?? "";
  const a = Buffer.from(given), b = Buffer.from(token);
  return a.length === b.length && timingSafeEqual(a, b);
}

// a light per-instance limit: 60 calls a minute per address (the key is public on /connect)
const hits = new Map<string, number[]>();
function limited(req: Request) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < 60_000);
  recent.push(now);
  hits.set(ip, recent);
  return recent.length > 60;
}

const rpcError = (status: number, message: string) =>
  Response.json({ jsonrpc: "2.0", error: { code: -32000, message }, id: null }, { status });

export async function POST(req: Request) {
  if (!authorized(req)) return rpcError(401, "Missing or wrong MCP token.");
  if (limited(req)) return rpcError(429, "Too many requests. Wait a minute.");
  const server = buildServer();
  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  await server.connect(transport);
  return transport.handleRequest(req);
}

// stateless server: no server-to-client stream and no sessions to close
export function GET() {
  return Response.json({ name: "sahra-warehouse", transport: "streamable-http", usage: "POST JSON-RPC to this URL with an MCP client" },
    { status: 405, headers: { Allow: "POST" } });
}
export const DELETE = GET;
