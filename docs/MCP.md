# Sahra MCP server

Sahra's warehouse is also a remote **MCP server**, so any MCP client (Claude Desktop, Claude Code, claude.ai, Cursor) can query it directly.

- **URL:** `https://sahra-seen-chart.vercel.app/api/mcp` (Streamable HTTP, stateless)
- **Auth:** the `MCP_TOKEN` from `sahra/.env`, sent as `Authorization: Bearer <token>` or `?key=<token>`. The key is shown on the public **/connect** page so anyone can connect; rotate it after the defense (new value in `.env` and on Vercel, then redeploy).
- **No AI runs on the server.** The client's model writes the SQL; the warehouse checks it and runs it read-only.

## Tools (all read-only)

| Tool | What it does | Course idea |
|---|---|---|
| `describe_warehouse` | Marts and facts, grain, columns, data coverage, measure rules | Semantic layer, grain |
| `run_sql` | One guarded SELECT in a `READ ONLY` transaction, 8 s timeout, up to 500 rows | OLAP queries |
| `explain_sql` | `EXPLAIN (ANALYZE, BUFFERS)`: nodes, indexes, time, partitions scanned | Partitioning, indexes |
| `get_kpis` | The 8 Overview KPIs vs the 30 days before, with their SQL | Additive vs semi-additive |
| `get_alerts` | Same alert rules as the Telegram bot | Dice, windows |
| `measure_catalog` | `dw.measure_catalog`: additivity of every measure | Measure additivity |
| `check_hierarchies` | `dw.check_hierarchies()`: members and violations per level | Dimension hierarchies |
| `compare_mart_vs_fact` | X-Ray: the same question on a mart and on the fact table | Materialized views, pruning |

It also has two prompts: `morning_briefing` and `investigate` (with a `question` argument).

**Guard:** `run_sql` and `explain_sql` reject a query before it runs if it:
- is anything other than a single SELECT;
- reads anything outside the `dw` and `mart` relations of the semantic layer;
- calls system functions;
- breaks additivity: SUM or AVG of a rate, or SUM of subscribers or MRR across days.

The rejection explains why, so the model fixes the query itself.

## Connect

In each example below, replace `TOKEN` with the value of `MCP_TOKEN` in `sahra/.env`.

**Claude Code**
```powershell
claude mcp add --transport http sahra https://sahra-seen-chart.vercel.app/api/mcp --header "Authorization: Bearer TOKEN"
```

**Claude Desktop**: add to `claude_desktop_config.json` (Settings → Developer → Edit config), then restart:
```json
{
  "mcpServers": {
    "sahra": {
      "command": "npx",
      "args": ["-y", "mcp-remote", "https://sahra-seen-chart.vercel.app/api/mcp", "--header", "Authorization:Bearer TOKEN"]
    }
  }
}
```

**claude.ai** (Settings → Connectors → Add custom connector): URL `https://sahra-seen-chart.vercel.app/api/mcp?key=TOKEN`.

**MCP Inspector** (to show the tools on screen):
```powershell
npx @modelcontextprotocol/inspector
```
Choose "Streamable HTTP", paste the URL, and add the `Authorization` header.

## Demo questions

- "What were Sahra's 5 biggest countries by watch hours in 2025? Then show me the query plan."
- "Why is the Libya carrier billing alert firing?"
- "Add up active subscribers over all of November." The guard refuses, and the model switches to the month-end value.
- "Prove that partitioning matters." The client calls `compare_mart_vs_fact` with `pruning`: 1 partition against 44.
