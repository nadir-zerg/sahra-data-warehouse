import { Database, Rows3, Server } from "lucide-react";
import { withWarehouse } from "@/components/NotConnected";
import { T } from "@/components/i18n/Lang";
import { Hi, PageHeader, SectionHead, StatTile } from "@/components/layout/Page";
import { SqlButton } from "@/components/SqlButton";
import { FactBrowser } from "@/components/warehouse/FactBrowser";
import { getFactInfo, ROWS_SQL } from "@/lib/rows";

export const metadata = { title: "The biggest table" };

const n = (v: number) => Math.round(v).toLocaleString("en-US");
const mb = (b: number) => `${(b / (1 << 20)).toFixed(0)} MB`;

async function RowsPage() {
  const f = await getFactInfo();
  const newest = f.days[0];
  const daily = f.days.filter((d) => d.runType === "INCREMENTAL");
  const lastRun = daily[0];

  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Under the hood · dw.fact_viewing" icon={Rows3} title="The biggest table"
        lead={<T v={{ n: <Hi>{n(f.rows)}</Hi> }}>{"One row per playback session: {n} rows. Pick a day and read its rows exactly as the warehouse stores them. Days brought in by the daily load are marked new."}</T>}
        actions={[{ href: "/warehouse", label: "How the warehouse is built", icon: Server }]} />

      <section aria-label="Table numbers" className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatTile i={0} hero label="Rows in dw.fact_viewing" value={n(f.rows)}
          note={<T v={{ s: mb(f.bytes) }}>{"Transaction fact · {s} on disk"}</T>}
          doc={{ title: "Rows in dw.fact_viewing", queries: [{ label: "Row count, size and partitions", sql: ROWS_SQL.info }], concepts: ["transaction", "catalog"] }} />
        <StatTile i={1} label="Monthly partitions" value={String(f.partitions)}
          note="Range on date_key · one day opens one partition"
          doc={{ title: "Monthly partitions", queries: [{ label: "Row count, size and partitions", sql: ROWS_SQL.info }], concepts: ["partition"] }} />
        <StatTile i={2} label="Newest day" value={newest ? newest.date : "–"}
          note={newest ? <T v={{ n: n(newest.rows) }}>{"{n} sessions on that day"}</T> : undefined}
          doc={{ title: "Newest day", queries: [{ label: "Rows per day and the run that loaded them", sql: ROWS_SQL.days }], concepts: ["etl"] }} />
        <StatTile i={3} label="Last daily load" value={lastRun?.run ? `#${lastRun.run}` : "–"}
          note={lastRun ? <T v={{ n: daily.length }}>{"Incremental runs · {n} new days so far"}</T> : "No daily run yet"}
          doc={{ title: "Last daily load", queries: [{ label: "Rows per day and the run that loaded them", sql: ROWS_SQL.days }], concepts: ["etl"],
                 note: "The daily load runs inside PostgreSQL at 05:00 UTC (pg_cron: CALL etl.run_incremental_load()). Its extract step is logged as 'extract YYYY-MM-DD', which links each day to its run." }} />
      </section>

      <section className="card relative p-5 pb-14 sm:p-6 sm:pb-14">
        <SectionHead title="Rows, day by day"
          lead={<T v={{ k: <span className="font-mono">_key</span> }}>{"Each column is a column of the table. Surrogate keys ({k}) are shown as stored, with the dimension member they point to in grey."}</T>}
          right={<span className="flex items-center gap-1.5 text-[12px] text-ink-3"><Database size={13} aria-hidden /><T v={{ a: f.first, b: f.last }}>{"{a} → {b}"}</T></span>} />
        <FactBrowser days={f.days} />
        <SqlButton doc={{ title: "Rows, day by day", queries: [{ label: "One page of one day (50 rows), star-joined to its dimensions", sql: ROWS_SQL.rows }, { label: "Rows in that day", sql: ROWS_SQL.count }], concepts: ["star", "drillDown", "partition"] }} />
      </section>
    </div>
  );
}

export default withWarehouse(RowsPage);
