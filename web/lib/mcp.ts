import "server-only";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { getAlerts } from "./alerts";
import { runSql } from "./ask";
import { pool, q } from "./db";
import { computeKpis, KPI_SQL } from "./kpi";
import { getAsOf, getDaily } from "./queries";
import { describe, getCoverage, guardSql } from "./semantic";
import { runXray, SQL as WH_SQL, XRAY, type XrayKey } from "./warehouse";

/**
 * Sahra's warehouse as an MCP server. Any MCP client (Claude, Cursor, an IDE) can read the semantic layer,
 * run guarded read-only SQL, read the plans PostgreSQL chooses, and get the same KPIs and alerts as the dashboard.
 * No AI runs here: the client's model writes the SQL, the warehouse checks and executes it.
 */

const INSTRUCTIONS = `Sahra is a fictional Arab streaming service. This server exposes its PostgreSQL data warehouse (star and
constellation schema, 2.4 million viewing sessions, 22 countries, 2023-2026) read-only.
Start with describe_warehouse: it lists the marts and facts you may query, their grain, and the measure rules.
Prefer the mart.* materialized views; use dw.* facts only when no mart has the grain you need, and filter on date_key.
Respect additivity: never SUM or plainly AVG a non-additive measure (rates, averages, distinct viewers); never SUM a stock
(subscribers, MRR) across dates. run_sql rejects such queries and says why. Answer with the numbers you got; do not invent data.`;

const json = (x: unknown) => ({ content: [{ type: "text" as const, text: JSON.stringify(x, null, 1) }] });
const fail = (msg: string) => ({ content: [{ type: "text" as const, text: msg }], isError: true });
const RO = { readOnlyHint: true, openWorldHint: false } as const;

type RawPlan = {
  "Node Type": string; "Relation Name"?: string; "Index Name"?: string; "Actual Rows": number; "Actual Total Time": number;
  "Actual Loops": number; "Shared Hit Blocks"?: number; "Shared Read Blocks"?: number; Plans?: RawPlan[];
};

async function explain(sql: string) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN READ ONLY");
    await client.query("SET LOCAL statement_timeout = '15s'");
    const r = await client.query(`EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) ${sql.trim().replace(/;\s*$/, "")}`);
    const top = r.rows[0]["QUERY PLAN"][0] as { Plan: RawPlan; "Execution Time": number; "Planning Time": number };
    const partitions = new Set<string>();
    const lines: string[] = [];
    const walk = (p: RawPlan, depth: number) => {
      if (p["Relation Name"]?.startsWith("fact_viewing_")) partitions.add(p["Relation Name"]);
      const on = p["Relation Name"] ? ` on ${p["Relation Name"]}` : "";
      const idx = p["Index Name"] ? ` using ${p["Index Name"]}` : "";
      lines.push(`${"  ".repeat(depth)}${p["Node Type"]}${on}${idx}  rows=${p["Actual Rows"] * p["Actual Loops"]}  ${p["Actual Total Time"].toFixed(1)} ms`);
      p.Plans?.forEach((c) => walk(c, depth + 1));
    };
    walk(top.Plan, 0);
    return {
      execution_ms: Math.round(top["Execution Time"] * 100) / 100,
      planning_ms: Math.round(top["Planning Time"] * 100) / 100,
      buffers: (top.Plan["Shared Hit Blocks"] ?? 0) + (top.Plan["Shared Read Blocks"] ?? 0),
      fact_viewing_partitions_scanned: partitions.size,
      plan: lines.join("\n"),
    };
  } finally {
    await client.query("ROLLBACK").catch(() => {});
    client.release();
  }
}

export function buildServer() {
  const server = new McpServer({ name: "sahra-warehouse", title: "Sahra · Seen Chart warehouse", version: "1.0.0" }, { instructions: INSTRUCTIONS });

  server.registerTool("describe_warehouse", {
    title: "Describe the warehouse",
    description: "The semantic layer: every mart and fact you may query, its grain, its columns, the data coverage and the additivity rules. Call this first.",
    annotations: RO,
  }, async () => ({ content: [{ type: "text", text: describe(await getCoverage()) }] }));

  server.registerTool("run_sql", {
    title: "Run a read-only SQL query",
    description: "Runs ONE PostgreSQL SELECT on the dw and mart schemas, in a read-only transaction with an 8 s timeout. " +
      "The query is checked first: only relations from describe_warehouse, no system functions, and the additivity guard " +
      "(no SUM/AVG of rates, no SUM of stocks across dates). A rejected query comes back with the reason; fix it and retry.",
    inputSchema: {
      sql: z.string().min(6).max(8000).describe("One SELECT or WITH … SELECT, schema-qualified (mart.mv_country_month, dw.fact_viewing …)"),
      max_rows: z.number().int().min(1).max(500).default(100).describe("Rows to return (default 100, max 500)"),
    },
    annotations: RO,
  }, async ({ sql, max_rows }) => {
    const problem = guardSql(sql);
    if (problem) return fail(`Rejected by the warehouse guard: ${problem}`);
    try {
      const r = await runSql(sql, max_rows);
      const truncated = r.rows.length > max_rows;
      const rows = truncated ? r.rows.slice(0, max_rows) : r.rows;
      return json({ columns: r.columns, rows, row_count: rows.length, truncated, ms: r.ms });
    } catch (e) {
      return fail(`PostgreSQL error: ${(e as Error).message}`);
    }
  });

  server.registerTool("explain_sql", {
    title: "Show the query plan",
    description: "Runs EXPLAIN (ANALYZE, BUFFERS) on one guarded SELECT and returns the plan PostgreSQL chose: node types, " +
      "indexes used, rows, time, buffers, and how many monthly partitions of fact_viewing were scanned (partition pruning).",
    inputSchema: { sql: z.string().min(6).max(8000).describe("One SELECT on the dw and mart schemas") },
    annotations: RO,
  }, async ({ sql }) => {
    const problem = guardSql(sql);
    if (problem) return fail(`Rejected by the warehouse guard: ${problem}`);
    try {
      return json(await explain(sql));
    } catch (e) {
      return fail(`PostgreSQL error: ${(e as Error).message}`);
    }
  });

  server.registerTool("get_kpis", {
    title: "Key numbers",
    description: "The eight headline KPIs of the Overview page (subscribers, MRR, churn, watch hours, completion, errors, revenue, payment failures) " +
      "on the last day of data, each compared with the 30 days before, with the SQL that computes it.",
    annotations: RO,
  }, async () => {
    const [rows, asOf] = await Promise.all([getDaily(), getAsOf()]);
    return json({
      as_of: asOf,
      kpis: computeKpis(rows).map((k) => ({
        kpi: k.label, value: k.value, change: k.deltaText,
        direction: k.delta == null ? "flat" : k.delta > 0 ? "up" : k.delta < 0 ? "down" : "flat",
        up_is_good: k.upIsGood, sql: KPI_SQL[k.id] ?? null,
      })),
    });
  });

  server.registerTool("get_alerts", {
    title: "Current alerts",
    description: "What looks unusual now: last 7 days against the 28 before (errors, payment failures, churn, startup time), " +
      "payment failures per country and method, recent incidents and servers down. The same rules as the Telegram bot.",
    annotations: RO,
  }, async () => json({ alerts: await getAlerts() }));

  server.registerTool("measure_catalog", {
    title: "Measure catalog",
    description: "dw.measure_catalog: every measure of every fact with its additivity (additive, semi-additive, non-additive), " +
      "the dimensions it must not be summed over, the correct aggregation and its unit.",
    inputSchema: { fact: z.string().optional().describe("Filter on one fact table, e.g. fact_viewing") },
    annotations: RO,
  }, async ({ fact }) => {
    const rows = await q<{ fact: string }>(WH_SQL.measures);
    return json(fact ? rows.filter((r) => r.fact.includes(fact)) : rows);
  });

  server.registerTool("check_hierarchies", {
    title: "Check the dimension hierarchies",
    description: "Runs dw.check_hierarchies(): for each level of each dimension hierarchy (calendar, Hijri, geography, server, " +
      "content, device, payment) the member count and the children that roll up to more than one parent (violations).",
    annotations: RO,
  }, async () => json(await q(WH_SQL.hierarchies)));

  const keys = Object.keys(XRAY) as [XrayKey, ...XrayKey[]];
  server.registerTool("compare_mart_vs_fact", {
    title: "X-Ray: mart vs fact table",
    description: "Runs one fixed question two ways under EXPLAIN ANALYZE and returns both timings and plans. " +
      keys.map((k) => `${k}: ${XRAY[k].question}`).join("; ") + ".",
    inputSchema: { question: z.enum(keys).describe("Which comparison to run") },
    annotations: RO,
  }, async ({ question }) => {
    const r = await runXray(question);
    const side = (s: typeof r.a) => ({ label: s.label, sql: s.sql, execution_ms: s.ms, rows: s.rows, buffers: s.buffers, partitions_scanned: s.partitions });
    return json({ question: r.question, lesson: r.lesson, speedup: `${(r.b.ms / Math.max(r.a.ms, 0.01)).toFixed(0)}×`, a: side(r.a), b: side(r.b) });
  });

  server.registerPrompt("morning_briefing", {
    title: "Morning briefing",
    description: "Summarise the state of Sahra this morning from the KPIs and alerts.",
  }, () => ({
    messages: [{ role: "user", content: { type: "text", text:
      "Call get_kpis and get_alerts, then write a short morning briefing for Sahra's executives: the 3 numbers that matter most, " +
      "what changed, and for each critical alert one query (run_sql) that explains it. Cite the numbers you got." } }],
  }));

  server.registerPrompt("investigate", {
    title: "Investigate a question",
    description: "Answer a business question with the warehouse, showing the SQL and checking the plan.",
    argsSchema: { question: z.string().describe("The business question, in English or Arabic") },
  }, ({ question }) => ({
    messages: [{ role: "user", content: { type: "text", text:
      `Question: ${question}\n\nCall describe_warehouse, write one query for the right mart, run it with run_sql, ` +
      "and answer in the language of the question with the numbers. Then call explain_sql on the same query and say in one line why it was fast or slow." } }],
  }));

  return server;
}
