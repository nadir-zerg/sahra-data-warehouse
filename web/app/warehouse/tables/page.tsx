import { Database, Rows3, Server, Table2 } from "lucide-react";
import { withWarehouse } from "@/components/NotConnected";
import { T } from "@/components/i18n/Lang";
import { Hi, PageHeader, SectionHead, StatTile } from "@/components/layout/Page";
import { SqlButton } from "@/components/SqlButton";
import { TableExplorer, type ExplorerTable } from "@/components/warehouse/TableExplorer";
import { getTables, monthsOf, orderOf, pageSql, TABLES_SQL } from "@/lib/tables";

export const metadata = { title: "All the tables" };

const n = (v: number) => Math.round(v).toLocaleString("en-US");

const COUNT_SQL = `-- the exact number of rows of every fact table
SELECT 'fact_viewing' AS fact, count(*) FROM dw.fact_viewing
UNION ALL SELECT 'fact_payment', count(*) FROM dw.fact_payment
UNION ALL SELECT 'fact_server_health', count(*) FROM dw.fact_server_health
UNION ALL SELECT 'fact_subscription_daily', count(*) FROM dw.fact_subscription_daily
UNION ALL SELECT 'fact_incident', count(*) FROM dw.fact_incident;`;

async function TablesPage() {
  const tables = await getTables();
  // the facts read day by day need their months (for the download) and their day counts warm (for paging)
  const explorer: ExplorerTable[] = await Promise.all(
    tables.map(async (t) => ({ ...t, order: orderOf(t.name), months: t.byDay ? await monthsOf(t.name) : [] })),
  );
  const facts = tables.filter((t) => t.kind === "fact");
  const factRows = facts.reduce((s, t) => s + t.rows, 0);
  const allRows = tables.reduce((s, t) => s + t.rows, 0);
  const biggest = tables.reduce((a, b) => (b.rows > a.rows ? b : a));
  const dw = tables.filter((t) => t.name.startsWith("dw.")).length;

  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Under the hood · every table" icon={Table2} title="All the tables, every row"
        lead={<T v={{ n: <Hi>{n(factRows)}</Hi> }}>{"The five fact tables hold {n} rows. Pick any table below and read it from its first row to its last, with every column exactly as PostgreSQL stores it."}</T>}
        actions={[{ href: "/warehouse/rows", label: "The biggest table", icon: Rows3 }, { href: "/warehouse", label: "How the warehouse is built", icon: Server }]} />

      <section aria-label="Table numbers" className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatTile i={0} hero label="Rows in the five fact tables" value={n(factRows)}
          note={<T v={{ n: n(allRows) }}>{"{n} rows with the dimensions and marts"}</T>}
          doc={{ title: "Rows in the five fact tables", queries: [{ label: "Exact count of every fact", sql: COUNT_SQL }], concepts: ["transaction", "periodicSnapshot", "accumulating"] }} />
        <StatTile i={1} label="Biggest table" value={n(biggest.rows)}
          note={<span className="font-mono">{biggest.name}</span>}
          doc={{ title: "Biggest table", queries: [{ label: "Exact count", sql: TABLES_SQL.count(biggest.name) }], concepts: ["partition"] }} />
        <StatTile i={2} label="Tables you can open" value={String(tables.length)}
          note={<T v={{ a: dw, b: tables.length - dw }}>{"{a} in the dw star schema · {b} marts"}</T>}
          doc={{ title: "Tables you can open", queries: [{ label: "Every column of every table (system catalogue)", sql: TABLES_SQL.columns }], concepts: ["catalog"] }} />
        <StatTile i={3} label="Where the rows come from" value="CSV → dw"
          note={<T>Generated sources, loaded by the ETL, then one new day every night</T>}
          doc={{ title: "Where the rows come from", queries: [{ label: "The runs that loaded the warehouse", sql: "SELECT run_id, run_type, status, started_at, finished_at\nFROM etl.load_run\nORDER BY run_id;" }], concepts: ["etl"],
                 note: "warehouse/generator/generate.py writes the operational sources of a fictional platform as CSV files (about 2.5 million playback sessions over 2024-2026). load.py copies them into the staging schema; etl.run_full_load() cleans them, maps them to surrogate keys and fills the dw star schema; pg_cron then runs etl.run_incremental_load() every day at 05:00 UTC and adds one day." }} />
      </section>

      <section className="card relative p-5 pb-14 sm:p-6 sm:pb-14">
        <SectionHead title="Read any table"
          lead={<T>Every column of the table, with its PostgreSQL type, and every row: page by page, jump to a row number or a date, or download it as CSV. Nothing is sampled or aggregated.</T>}
          right={<span className="flex items-center gap-1.5 text-[12px] text-ink-3"><Database size={13} aria-hidden /><T>Read-only</T></span>} />
        <TableExplorer tables={explorer} />
        <SqlButton doc={{ title: "Read any table", queries: [
          { label: "One page of a fact (read by day, never sorted whole)", sql: pageSql("dw.fact_viewing", true, orderOf("dw.fact_viewing")) },
          { label: "One page of a dimension", sql: pageSql("dw.dim_customer", false, orderOf("dw.dim_customer")) },
          { label: "Rows per day (turns a row number into a day and an offset)", sql: TABLES_SQL.days("dw.fact_viewing") },
        ], concepts: ["partition", "brin", "catalog"],
          note: "Sorting all 2.4 million rows of dw.fact_viewing at once would need more memory than the database plan has. So a row number is first turned into a day with the cached count per day, and only that day (one partition slice of about 2,300 rows) is read and sorted." }} />
      </section>
    </div>
  );
}

export default withWarehouse(TablesPage);
