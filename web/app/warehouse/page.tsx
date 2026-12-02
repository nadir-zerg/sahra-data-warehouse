import { withWarehouse } from "@/components/NotConnected";
import { ArrowRight } from "lucide-react";
import { getWarehouse, XRAY } from "@/lib/warehouse";
import { Constellation } from "@/components/warehouse/Constellation";
import { EtlRun } from "@/components/warehouse/EtlRun";
import { DataQuality } from "@/components/warehouse/DataQuality";
import { Partitions } from "@/components/warehouse/Partitions";
import { XRay } from "@/components/warehouse/XRay";

export const metadata = { title: "Under the hood" };

const n = (v: number) => Math.round(v).toLocaleString("en-US");
const size = (b: number) => (b >= 1 << 30 ? `${(b / (1 << 30)).toFixed(2)} GB` : b >= 1 << 20 ? `${(b / (1 << 20)).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} kB`);
const millions = (v: number) => `${(v / 1e6).toFixed(1)} million`;

const MV_SOURCE: Record<string, string> = {
  mv_daily_kpi: "All four facts, one row per day",
  mv_country_month: "Month × country: subscribers at month end, viewing, payments",
  mv_content_performance: "One row per title, with cost per hour and the zombie flag",
  mv_viewing_heatmap: "Country × Ramadan × weekday × local hour",
  mv_server_daily: "CDN server × day, with incidents",
  mv_device_quality: "Month × device × OS × app version",
  mv_payment_health: "Month × country × payment method",
  mv_geo_rollup: "ROLLUP over city → country → region, per year",
};

async function WarehousePage() {
  const w = await getWarehouse();
  const by = (s: string) => w.rels.filter((r) => r.schema === s);
  const sum = (rs: { rows: number }[]) => rs.reduce((a, r) => a + r.rows, 0);
  const dw = by("dw").filter((r) => r.name !== "measure_catalog");
  const facts = dw.filter((r) => r.name.startsWith("fact_"));
  const dims = dw.filter((r) => r.name.startsWith("dim_"));
  const marts = by("mart");
  const staging = by("staging");
  const rejected = w.rejects.reduce((a, r) => a + r.n, 0);
  const viewingRead = w.steps.find((s) => s.step === "fact_viewing")?.read ?? 0;
  const dwBytes = dw.reduce((a, r) => a + r.bytes, 0);
  const dwIndexes = w.indexes.filter((i) => !i.table.startsWith("mv_"));
  // the indexes designed for queries (keys and constraint indexes are counted separately)

  const tiles = [
    { label: "Rows in the warehouse", value: n(sum(dw)), note: `${facts.length} facts + ${dims.length} dimensions · ${size(dwBytes)}` },
    { label: "Raw rows staged", value: n(sum(staging)), note: `${staging.length} source tables, all text` },
    { label: "Rows rejected", value: n(rejected), note: "Last run · kept in etl.rejects" },
    { label: "Monthly partitions", value: String(w.partitions.length), note: "fact_viewing, by date_key" },
    { label: "Indexes", value: String(dwIndexes.filter((i) => i.name.startsWith("ix_")).length), note: `${dwIndexes.filter((i) => i.method === "brin").length} BRIN · ${dwIndexes.filter((i) => i.partial).length} partial` },
    { label: "Materialized views", value: String(marts.length), note: `${n(sum(marts))} rows serve every page` },
  ];

  const stages = [
    { name: "Sources", detail: "CRM, billing, player, CDN, ops, catalogue", rows: null as number | null, unit: "CSV files" },
    { name: "staging", detail: "Raw copies, every column as text", rows: sum(staging), unit: "rows" },
    { name: "etl", detail: "PL/pgSQL: type, clean, map, reject, log", rows: rejected, unit: "rows rejected" },
    { name: "dw", detail: "Constellation: 5 facts, 10 dimensions", rows: sum(dw), unit: "rows" },
    { name: "mart", detail: "8 materialized views", rows: sum(marts), unit: "rows" },
    { name: "Sahra", detail: "This dashboard, chatbot, MCP, Telegram", rows: null, unit: "" },
  ];

  return (
    <div className="space-y-8 lg:space-y-10">
      <header className="rise">
        <p className="text-[13px] text-ink-2">Under the hood · PostgreSQL warehouse</p>
        <h1 className="mt-3 max-w-3xl text-[30px] font-light leading-[1.15] tracking-[-0.01em] sm:text-[38px]">
          <span className="font-medium text-amber">{millions(sum(staging))}</span> raw rows in,{" "}
          <span className="font-medium text-amber">{millions(sum(dw))}</span> warehouse rows out.
        </h1>
        <p className="mt-3 max-w-2xl text-[15px] leading-relaxed text-ink-2">
          How the numbers on every other page are made: the model, the load, the rows we refused, and what makes the queries fast.
          More rows come out than go in because the daily subscription snapshot is built from events.
        </p>
      </header>

      <section aria-label="Warehouse numbers" className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        {tiles.map((t, i) => (
          <div key={t.label} className="card rise flex flex-col p-4" style={{ animationDelay: `${i * 35}ms` }}>
            <div className="text-[12.5px] leading-snug text-ink-2">{t.label}</div>
            <div className="mt-2 text-[22px] font-medium leading-none tracking-[-0.01em] tabular">{t.value}</div>
            <div className="mt-auto pt-3 text-[11px] leading-snug text-ink-3">{t.note}</div>
          </div>
        ))}
      </section>

      <section className="card p-4 sm:p-6">
        <h2 className="text-[17px] font-medium">The pipeline</h2>
        <p className="mb-5 mt-1 text-[13px] text-ink-2">Four schemas in one PostgreSQL database. Data only moves to the right.</p>
        <ol className="grid gap-2 sm:grid-cols-3 xl:grid-cols-6">
          {stages.map((s, i) => (
            <li key={s.name} className="relative flex flex-col rounded-xl bg-bg p-3">
              <span className={`font-mono text-[13px] ${i === 0 || i === stages.length - 1 ? "text-ink-2" : "text-amber"}`}>{s.name}</span>
              <span className="mt-1 text-[12px] leading-snug text-ink-2">{s.detail}</span>
              <span className="mt-auto pt-3 text-[12px] tabular">
                {s.rows != null ? <><b className="font-medium">{n(s.rows)}</b> <span className="text-ink-3">{s.unit}</span></> : <span className="text-ink-3">{s.unit}</span>}
              </span>
              {i < stages.length - 1 && (
                <ArrowRight size={14} className="absolute -right-[11px] top-1/2 z-10 hidden -translate-y-1/2 text-ink-3 xl:block" aria-hidden />
              )}
            </li>
          ))}
        </ol>
      </section>

      <section className="card p-4 sm:p-6">
        <h2 className="text-[17px] font-medium">The constellation</h2>
        <p className="mb-4 mt-1 text-[13px] text-ink-2">
          Five fact tables of three kinds (transaction, periodic snapshot, accumulating snapshot) share ten conformed dimensions.
        </p>
        <Constellation rels={w.rels} measures={w.measures} />
      </section>

      <section className="card p-4 sm:p-6">
        <h2 className="text-[17px] font-medium">The last load</h2>
        <p className="mb-4 mt-1 text-[13px] text-ink-2">Dimensions first, then facts that look up their surrogate keys, then indexes and views.</p>
        <EtlRun runs={w.runs} steps={w.steps} />
      </section>

      <section className="card p-4 sm:p-6">
        <h2 className="text-[17px] font-medium">Dirty data, cleaned or refused</h2>
        <p className="mb-4 mt-1 text-[13px] text-ink-2">
          The sources were generated with the mistakes real systems make. Some are fixed on the way in: {n(w.commaAmounts)} payment amounts written with a
          decimal comma and {n(w.messyCities)} city names with stray spaces or capitals. The rest are refused.
        </p>
        <DataQuality spellings={w.spellings} rejects={w.rejects} read={viewingRead} names={w.names} />
      </section>

      <section className="card p-4 sm:p-6">
        <h2 className="text-[17px] font-medium">X-Ray: why the pages are fast</h2>
        <p className="mb-4 mt-1 text-[13px] text-ink-2">The same question asked two ways, timed live on the warehouse.</p>
        <XRay questions={Object.entries(XRAY).map(([key, x]) => ({ key, question: x.question }))} />
      </section>

      <section className="card p-4 sm:p-6">
        <h2 className="text-[17px] font-medium">Physical design</h2>
        <div className="mt-4 grid gap-8 xl:grid-cols-2">
          <div className="min-w-0">
            <h3 className="text-[14px] font-medium">fact_viewing, one partition per month</h3>
            <p className="mb-3 mt-1 text-[12.5px] text-ink-2">Range partitioning on date_key: a query for one day reads one month, and old months can be archived by detaching them.</p>
            <Partitions partitions={w.partitions} />

            <h3 className="mt-7 text-[14px] font-medium">Materialized views</h3>
            <div className="mt-2 overflow-x-auto">
              <table className="w-full text-[12.5px]">
                <thead className="text-left text-[11.5px] text-ink-3">
                  <tr><th className="pb-2 font-normal">View</th><th className="pb-2 font-normal">Grain</th><th className="pb-2 text-right font-normal">Rows</th><th className="pb-2 text-right font-normal">Size</th></tr>
                </thead>
                <tbody className="tabular">
                  {marts.map((m) => (
                    <tr key={m.name} className="border-t border-line align-top">
                      <td className="py-1.5 pr-2 font-mono text-[11.5px]">{m.name}</td>
                      <td className="py-1.5 pr-2 text-ink-2">{MV_SOURCE[m.name] ?? ""}</td>
                      <td className="py-1.5 text-right">{n(m.rows)}</td>
                      <td className="py-1.5 pl-2 text-right text-ink-2">{size(m.bytes)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-2 text-[11.5px] text-ink-3">Refreshed with <span className="font-mono">REFRESH MATERIALIZED VIEW CONCURRENTLY</span> after every load, so pages never see an empty view.</p>
          </div>

          <div className="min-w-0">
            <h3 className="text-[14px] font-medium">Indexes</h3>
            <p className="mt-1 text-[12.5px] text-ink-2">
              BRIN on date keys (rows arrive in date order, so a few kB summarise millions of rows), B-tree on join keys, and partial indexes on the rare rows
              people look for. PostgreSQL has no stored bitmap index; it combines these into bitmap scans at query time.
            </p>
            <div className="mt-2 overflow-x-auto">
              <table className="w-full text-[12.5px]">
                <thead className="text-left text-[11.5px] text-ink-3">
                  <tr><th className="pb-2 font-normal">Index</th><th className="pb-2 font-normal">Kind</th><th className="pb-2 text-right font-normal">Size</th></tr>
                </thead>
                <tbody className="tabular">
                  {dwIndexes.filter((i) => i.name.startsWith("ix_")).map((i) => (
                    <tr key={i.name} className="border-t border-line align-top" title={i.def}>
                      <td className="py-1.5 pr-2">
                        <div className="font-mono text-[11.5px]">{i.name}</div>
                        <div className="text-[11px] text-ink-3">on {i.table}</div>
                      </td>
                      <td className="py-1.5 pr-2 text-ink-2">
                        {i.method === "brin" ? <span className="text-amber">BRIN</span> : "B-tree"}{i.partial ? " · partial" : ""}
                      </td>
                      <td className="py-1.5 text-right">{size(i.bytes)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-2 text-[11.5px] text-ink-3">
              Plus {dwIndexes.filter((i) => i.name.endsWith("_pkey")).length} primary keys and {dwIndexes.filter((i) => !i.name.startsWith("ix_") && !i.name.endsWith("_pkey")).length} unique
              keys on natural keys, created by their constraints. Hover a row for its definition.
            </p>
          </div>
        </div>
      </section>

      <section className="card p-4 sm:p-6">
        <h2 className="text-[17px] font-medium">The measure catalogue</h2>
        <p className="mb-4 mt-1 text-[13px] text-ink-2">
          <span className="font-mono">dw.measure_catalog</span> says how every measure may be added up. The chatbot and the MCP server read it and refuse a
          wrong aggregation, such as adding up subscribers across days.
        </p>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-[12.5px]">
            <thead className="text-left text-[11.5px] text-ink-3">
              <tr>
                <th className="pb-2 font-normal">Measure</th><th className="pb-2 font-normal">Fact</th><th className="pb-2 font-normal">Additivity</th>
                <th className="pb-2 font-normal">Never add over</th><th className="pb-2 font-normal">Aggregate with</th>
              </tr>
            </thead>
            <tbody>
              {w.measures.map((m) => (
                <tr key={m.fact + m.measure} className="border-t border-line align-top">
                  <td className="py-1.5 pr-3"><span className="font-mono">{m.measure}</span><div className="text-[11px] text-ink-3">{m.description}</div></td>
                  <td className="py-1.5 pr-3 font-mono text-[11.5px] text-ink-2">{m.fact}</td>
                  <td className="py-1.5 pr-3">
                    <span className="flex items-center gap-1.5 whitespace-nowrap">
                      <span className="h-2 w-2 rounded-full" style={{ background: m.additivity === "additive" ? "var(--series-3)" : m.additivity === "semi-additive" ? "var(--series-1)" : "var(--series-5)" }} />
                      {m.additivity}
                    </span>
                  </td>
                  <td className="py-1.5 pr-3 text-ink-2">{m.notOver?.join(", ") ?? "–"}</td>
                  <td className="py-1.5 font-mono text-[11.5px] text-ink-2">{m.agg}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

export default withWarehouse(WarehousePage);
