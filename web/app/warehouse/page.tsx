import { withWarehouse } from "@/components/NotConnected";
import { ArrowRight, Check, Database, Plug, Sparkles, TriangleAlert } from "lucide-react";
import { T } from "@/components/i18n/Lang";
import { Hi, PageHeader, SectionHead, StatTile } from "@/components/layout/Page";
import type { HierarchyLevel } from "@/lib/warehouse";
import { getWarehouse, SQL, XRAY } from "@/lib/warehouse";
import { SqlButton } from "@/components/SqlButton";
import type { SqlDoc } from "@/components/concepts";
import { Constellation } from "@/components/warehouse/Constellation";
import { EtlRun } from "@/components/warehouse/EtlRun";
import { DataQuality } from "@/components/warehouse/DataQuality";
import { Partitions } from "@/components/warehouse/Partitions";
import { XRay } from "@/components/warehouse/XRay";

export const metadata = { title: "Under the hood" };

const n = (v: number) => Math.round(v).toLocaleString("en-US");
const size = (b: number) => (b >= 1 << 30 ? `${(b / (1 << 30)).toFixed(2)} GB` : b >= 1 << 20 ? `${(b / (1 << 20)).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} kB`);
const millions = (v: number) => <T v={{ n: (v / 1e6).toFixed(1) }}>{"{n} million"}</T>;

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
  const dw = by("dw").filter((r) => r.name !== "measure_catalog" && r.name !== "dim_hierarchy"); // metadata, not model
  const facts = dw.filter((r) => r.name.startsWith("fact_"));
  const dims = dw.filter((r) => r.name.startsWith("dim_"));
  const marts = by("mart");
  const staging = by("staging");
  const rejected = w.rejects.reduce((a, r) => a + r.n, 0);
  const viewingRead = w.steps.find((s) => s.step === "fact_viewing")?.read ?? 0;
  const dwBytes = dw.reduce((a, r) => a + r.bytes, 0);
  const dwIndexes = w.indexes.filter((i) => !i.table.startsWith("mv_"));
  // the indexes designed for queries (keys and constraint indexes are counted separately)

  const rel: SqlDoc["queries"] = [{ label: "Every table, partitioned table and materialized view, with exact row counts and sizes (system catalogue)", sql: SQL.relations }];
  const tiles: { label: string; value: string; note: React.ReactNode; doc: Omit<SqlDoc, "title"> }[] = [
    { label: "Rows in the warehouse", value: n(sum(dw)), note: <T v={{ a: facts.length, b: dims.length, s: size(dwBytes) }}>{"{a} facts + {b} dimensions · {s}"}</T>, doc: { queries: rel, concepts: ["catalog", "constellation"] } },
    { label: "Raw rows staged", value: n(sum(staging)), note: <T v={{ n: staging.length }}>{"{n} source tables, all text"}</T>, doc: { queries: rel, concepts: ["etl", "catalog"], note: "Staging counts come from etl.source_profile, a snapshot taken at load time (the online copy ships without the raw staging rows)." } },
    { label: "Rows rejected", value: n(rejected), note: "Last run · kept in etl.rejects", doc: { queries: [{ label: "Rejected rows of the last run, by reason", sql: SQL.rejects }], concepts: ["etl", "dataQuality"] } },
    { label: "Monthly partitions", value: String(w.partitions.length), note: "fact_viewing, by date_key", doc: { queries: [{ label: "The partitions of fact_viewing and their bounds", sql: SQL.partitions }], concepts: ["partition", "catalog"] } },
    { label: "Indexes", value: String(dwIndexes.filter((i) => i.name.startsWith("ix_")).length), note: <T v={{ a: dwIndexes.filter((i) => i.method === "brin").length, b: dwIndexes.filter((i) => i.partial).length }}>{"{a} BRIN · {b} partial"}</T>, doc: { queries: [{ label: "Every index of dw and mart with its access method", sql: SQL.indexes }], concepts: ["brin", "catalog"] } },
    { label: "Materialized views", value: String(marts.length), note: <T v={{ n: n(sum(marts)) }}>{"{n} rows serve every page"}</T>, doc: { queries: rel, concepts: ["mview", "catalog"] } },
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
    <div className="space-y-6">
      <PageHeader eyebrow="Under the hood · PostgreSQL warehouse" icon={Database} title="Under the hood"
        lead={<T v={{ a: <Hi>{millions(sum(staging))}</Hi>, b: <Hi>{millions(sum(dw))}</Hi> }}>{"{a} raw rows loaded from staging, {b} rows in the warehouse today. How the numbers on every other page are made: the model, the load, the rows we refused, and what makes the queries fast."}</T>}
        actions={[{ href: "/connect", label: "Connect your AI", icon: Plug }, { href: "/ask", label: "Ask Sahra", icon: Sparkles, dark: true }]} />

      <section aria-label="Warehouse numbers" className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {tiles.map((t, i) => (
          <StatTile key={t.label} i={i} hero={i === 0} label={t.label} value={t.value} note={t.note} doc={{ title: t.label, ...t.doc }} />
        ))}
      </section>

      <section className="card p-5 sm:p-6">
        <SectionHead title="The pipeline" lead="Four schemas in one PostgreSQL database. Data only moves to the right." />
        <ol className="grid gap-3 sm:grid-cols-3 xl:grid-cols-6">
          {stages.map((s, i) => {
            const edge = i === 0 || i === stages.length - 1;
            return (
              <li key={s.name} className={`relative flex flex-col rounded-2xl p-4 ${edge ? "glass-dark" : "border border-white/80 bg-white/60 shadow-[inset_0_1px_0_rgba(255,255,255,0.9)]"}`}>
                <span className="flex items-center gap-2">
                  <span className={`grid h-6 w-6 place-items-center rounded-full text-[11.5px] font-semibold ${edge ? "bg-white/15 text-white" : "bg-accent text-frame"}`}>{i + 1}</span>
                  <span className={`font-mono text-[13.5px] font-medium ${edge ? "text-white" : "text-ink"}`}>{s.name}</span>
                </span>
                <span className={`mt-2 text-[12px] leading-snug ${edge ? "text-side-ink-2" : "text-ink-2"}`}><T>{s.detail}</T></span>
                <span className="mt-auto pt-3 text-[12.5px] tabular">
                  {s.rows != null ? <><b className="font-semibold">{n(s.rows)}</b> <span className="text-ink-3"><T>{s.unit}</T></span></> : <span className={edge ? "text-side-ink-2" : "text-ink-3"}>{s.unit && <T>{s.unit}</T>}</span>}
                </span>
                {i < stages.length - 1 && (
                  <ArrowRight size={15} className="absolute -right-[14px] top-1/2 z-10 hidden -translate-y-1/2 text-amber xl:block" aria-hidden />
                )}
              </li>
            );
          })}
        </ol>
        <SqlButton doc={{ title: "The pipeline", concepts: ["etl", "catalog"], queries: [...rel, { label: "Rejected rows of the last run", sql: SQL.rejects }] }} />
      </section>

      <section className="card p-5 sm:p-6">
        <h2 className="text-[16px] font-semibold"><T>The constellation</T></h2>
        <p className="mb-4 mt-1 text-[13px] text-ink-2">
          <T>Five fact tables of three kinds (transaction, periodic snapshot, accumulating snapshot) share ten conformed dimensions.</T>
        </p>
        <Constellation rels={w.rels} measures={w.measures} />
        <SqlButton doc={{ title: "The constellation", concepts: ["constellation", "periodicSnapshot", "accumulating", "transaction", "catalog"], queries: [...rel, { label: "The measure catalogue (additivity of every measure)", sql: SQL.measures }] }} />
      </section>

      <section className="card p-5 sm:p-6">
        <h2 className="text-[16px] font-semibold"><T>Hierarchies, checked</T></h2>
        <p className="mb-4 mt-1 text-[13px] text-ink-2">
          <T v={{ h: <span className="font-mono">dw.dim_hierarchy</span>, c: <span className="font-mono">dw.check_hierarchies()</span> }}>{"Each dimension declares its levels in {h}. A roll-up is only safe if every member of a level has exactly one parent; {c} tests that on the live data."}</T>
        </p>
        <Hierarchies levels={w.hierarchies} />
        <SqlButton doc={{
          title: "Hierarchies, checked",
          concepts: ["rollup", "drillDown", "catalog", "scd2"],
          queries: [{ label: "Every level, its member count and the members with more than one parent", sql: SQL.hierarchies }],
          note: "Inside the function, each level is tested with: SELECT level, count(DISTINCT parent) FROM dimension GROUP BY level HAVING count(DISTINCT parent) > 1.",
        }} />
      </section>

      <section className="card p-5 sm:p-6">
        <h2 className="text-[16px] font-semibold"><T>The last load</T></h2>
        <p className="mb-4 mt-1 text-[13px] text-ink-2"><T>Dimensions first, then facts that look up their surrogate keys, then indexes and views.</T></p>
        <EtlRun runs={w.runs} steps={w.steps} />
        <SqlButton doc={{ title: "The last load", concepts: ["etl"], queries: [{ label: "1 · Every load run", sql: SQL.runs }, { label: "2 · The steps of the last successful run", sql: SQL.steps }] }} />
      </section>

      <section className="card p-5 sm:p-6">
        <h2 className="text-[16px] font-semibold"><T>Dirty data, cleaned or refused</T></h2>
        <p className="mb-4 mt-1 text-[13px] text-ink-2">
          <T v={{ a: n(w.commaAmounts), b: n(w.messyCities) }}>{"The sources were generated with the mistakes real systems make. Some are fixed on the way in: {a} payment amounts written with a decimal comma and {b} city names with stray spaces or capitals. The rest are refused."}</T>
        </p>
        <DataQuality spellings={w.spellings} rejects={w.rejects} read={viewingRead} names={w.names} />
        <SqlButton doc={{ title: "Dirty data, cleaned or refused", concepts: ["dataQuality", "etl"], queries: [{ label: "1 · How the CRM spells countries, and the code the ETL resolved", sql: SQL.spellings }, { label: "2 · Quirks fixed on the way in", sql: SQL.quirks }, { label: "3 · Rejected rows by reason", sql: SQL.rejects }, { label: "4 · Country names", sql: SQL.countryNames }] }} />
      </section>

      <section className="card p-5 sm:p-6">
        <h2 className="text-[16px] font-semibold"><T>X-Ray: why the pages are fast</T></h2>
        <p className="mb-4 mt-1 text-[13px] text-ink-2"><T>The same question asked two ways, timed live on the warehouse.</T></p>
        <XRay questions={Object.entries(XRAY).map(([key, x]) => ({ key, question: x.question }))} />
        <SqlButton doc={{
          title: "X-Ray: why the pages are fast",
          concepts: ["explain", "mview", "partition", "rollup"],
          queries: Object.values(XRAY).flatMap((x) => [
            { label: `${x.question} · ${x.a.label}`, sql: `EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)
${x.a.sql}` },
            { label: `${x.question} · ${x.b.label}`, sql: `EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)
${x.b.sql}` },
          ]),
        }} />
      </section>

      <section className="card p-5 sm:p-6">
        <h2 className="text-[16px] font-semibold"><T>Physical design</T></h2>
        <div className="mt-4 grid gap-8 xl:grid-cols-2">
          <div className="min-w-0">
            <h3 className="text-[14px] font-medium"><T>fact_viewing, one partition per month</T></h3>
            <p className="mb-3 mt-1 text-[12.5px] text-ink-2"><T>Range partitioning on date_key: a query for one day reads one month, and old months can be archived by detaching them.</T></p>
            <Partitions partitions={w.partitions} />

            <h3 className="mt-7 text-[14px] font-medium"><T>Materialized views</T></h3>
            <div className="mt-2 overflow-x-auto">
              <table className="w-full text-[12.5px]">
                <thead className="text-left text-[11.5px] text-ink-3">
                  <tr><th className="pb-2 font-normal"><T>View</T></th><th className="pb-2 font-normal"><T>Grain</T></th><th className="pb-2 text-right font-normal"><T>Rows</T></th><th className="pb-2 text-right font-normal">Size</th></tr>
                </thead>
                <tbody className="tabular">
                  {marts.map((m) => (
                    <tr key={m.name} className="border-t border-line align-top">
                      <td className="py-1.5 pr-2 font-mono text-[11.5px]">{m.name}</td>
                      <td className="py-1.5 pr-2 text-ink-2">{MV_SOURCE[m.name] ? <T>{MV_SOURCE[m.name]}</T> : ""}</td>
                      <td className="py-1.5 text-right">{n(m.rows)}</td>
                      <td className="py-1.5 pl-2 text-right text-ink-2">{size(m.bytes)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-2 text-[11.5px] text-ink-3"><T v={{ r: <span className="font-mono">REFRESH MATERIALIZED VIEW CONCURRENTLY</span> }}>{"Refreshed with {r} after every load, so pages never see an empty view."}</T></p>
          </div>

          <div className="min-w-0">
            <h3 className="text-[14px] font-medium"><T>Indexes</T></h3>
            <p className="mt-1 text-[12.5px] text-ink-2">
              <T>{"BRIN on date keys (rows arrive in date order, so a few kB summarise millions of rows), B-tree on join keys, and partial indexes on the rare rows people look for. PostgreSQL has no stored bitmap index; it combines these into bitmap scans at query time."}</T>
            </p>
            <div className="mt-2 overflow-x-auto">
              <table className="w-full text-[12.5px]">
                <thead className="text-left text-[11.5px] text-ink-3">
                  <tr><th className="pb-2 font-normal"><T>Index</T></th><th className="pb-2 font-normal"><T>Kind</T></th><th className="pb-2 text-right font-normal">Size</th></tr>
                </thead>
                <tbody className="tabular">
                  {dwIndexes.filter((i) => i.name.startsWith("ix_")).map((i) => (
                    <tr key={i.name} className="border-t border-line align-top" title={i.def}>
                      <td className="py-1.5 pr-2">
                        <div className="font-mono text-[11.5px]">{i.name}</div>
                        <div className="text-[11px] text-ink-3"><T v={{ t: i.table }}>{"on {t}"}</T></div>
                      </td>
                      <td className="py-1.5 pr-2 text-ink-2">
                        {i.method === "brin" ? <span className="text-amber"><T>BRIN</T></span> : "B-tree"}{i.partial ? <> · <T>partial</T></> : ""}
                      </td>
                      <td className="py-1.5 text-right">{size(i.bytes)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-2 text-[11.5px] text-ink-3">
              <T v={{ p: dwIndexes.filter((i) => i.name.endsWith("_pkey")).length, u: dwIndexes.filter((i) => !i.name.startsWith("ix_") && !i.name.endsWith("_pkey")).length }}>{"Plus {p} primary keys and {u} unique keys on natural keys, created by their constraints. Hover a row for its definition."}</T>
            </p>
          </div>
        </div>
        <SqlButton doc={{ title: "Physical design", concepts: ["partition", "brin", "mview", "catalog"], queries: [{ label: "1 · Partitions of fact_viewing", sql: SQL.partitions }, { label: "2 · Indexes", sql: SQL.indexes }, { label: "3 · Materialized views and their sizes", sql: SQL.relations }] }} />
      </section>

      <section className="card p-5 sm:p-6">
        <h2 className="text-[16px] font-semibold"><T>The measure catalogue</T></h2>
        <p className="mb-4 mt-1 text-[13px] text-ink-2">
          <T v={{ m: <span className="font-mono">dw.measure_catalog</span> }}>{"{m} says how every measure may be added up. The chatbot and the MCP server read it and refuse a wrong aggregation, such as adding up subscribers across days."}</T>
        </p>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-[12.5px]">
            <thead className="text-left text-[11.5px] text-ink-3">
              <tr>
                <th className="pb-2 font-normal"><T>Measure</T></th><th className="pb-2 font-normal"><T>Fact</T></th><th className="pb-2 font-normal"><T>Additivity</T></th>
                <th className="pb-2 font-normal"><T>Never add over</T></th><th className="pb-2 font-normal"><T>Aggregate with</T></th>
              </tr>
            </thead>
            <tbody>
              {w.measures.map((m) => (
                <tr key={m.fact + m.measure} className="border-t border-line align-top">
                  <td className="py-1.5 pr-3"><span className="font-mono">{m.measure}</span><div className="text-[11px] text-ink-3"><T>{m.description}</T></div></td>
                  <td className="py-1.5 pr-3 font-mono text-[11.5px] text-ink-2">{m.fact}</td>
                  <td className="py-1.5 pr-3">
                    <span className="flex items-center gap-1.5 whitespace-nowrap">
                      <span className="h-2 w-2 rounded-full" style={{ background: m.additivity === "additive" ? "var(--series-3)" : m.additivity === "semi-additive" ? "var(--series-1)" : "var(--series-5)" }} />
                      <T>{m.additivity}</T>
                    </span>
                  </td>
                  <td className="py-1.5 pr-3 text-ink-2">{m.notOver?.join(", ") ?? "–"}</td>
                  <td className="py-1.5 font-mono text-[11.5px] text-ink-2">{m.agg}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <SqlButton doc={{ title: "The measure catalogue", concepts: ["additive", "semiAdditive", "nonAdditive", "catalog"], queries: [{ label: "dw.measure_catalog", sql: SQL.measures }] }} />
      </section>
    </div>
  );
}

function Hierarchies({ levels }: { levels: HierarchyLevel[] }) {
  if (!levels.length) return <p className="text-[13px] text-ink-3"><T>The hierarchy metadata is not loaded in this copy of the warehouse yet.</T></p>;
  const groups = new Map<string, HierarchyLevel[]>();
  for (const l of levels) groups.set(`${l.dimension}|${l.hierarchy}`, [...(groups.get(`${l.dimension}|${l.hierarchy}`) ?? []), l]);
  const bad = levels.filter((l) => l.violations > 0);
  return (
    <div>
      <ul className="grid gap-x-8 gap-y-2.5 lg:grid-cols-2">
        {[...groups.values()].map((g) => (
          <li key={g[0].dimension + g[0].hierarchy} className="flex flex-wrap items-center gap-x-1.5 gap-y-1 border-t border-line pt-2.5 text-[12.5px]">
            <span className="w-full font-mono text-[11.5px] text-ink-3 sm:w-[170px] sm:shrink-0">{g[0].dimension} · {g[0].hierarchy}</span>
            {g.map((l, i) => (
              <span key={l.level} className="flex items-center gap-1.5">
                <span className="rounded-full bg-surface-2 px-2 py-0.5" title={l.expr}>
                  {l.name} <span className="tabular text-ink-3">{Number(l.members).toLocaleString("en-US")}</span>
                </span>
                {i < g.length - 1 && (l.violations > 0
                  ? <TriangleAlert size={13} className="text-warning" aria-label={`${l.violations} ${l.name} with several parents`} />
                  : <ArrowRight size={13} className="text-ink-3" aria-label="rolls up to" />)}
              </span>
            ))}
          </li>
        ))}
      </ul>
      <p className="mt-4 flex items-start gap-2 text-[12.5px] leading-relaxed text-ink-2">
        {bad.length === 0 ? <Check size={15} className="mt-0.5 shrink-0 text-good" /> : <TriangleAlert size={15} className="mt-0.5 shrink-0 text-warning" />}
        <span>
          {bad.length === 0
            ? <T>Every level determines its parent: all the roll-ups on the other pages are safe.</T>
            : <>{bad.map((l, k) => <span key={l.dimension + l.name}>{k > 0 && "; "}<T v={{ n: l.violations, l: l.name, d: l.dimension, p: l.parent }}>{l.violations > 1 ? "{n} {l} values of {d} belong to more than one {p}" : "{n} {l} value of {d} belongs to more than one {p}"}</T></span>)}. <T v={{ l: bad.map((l) => l.name).join(", "), p: bad.map((l) => l.parent).join(", ") }}>{"That step is not a strict hierarchy, so no page rolls {l} up to {p}. Every other level is safe."}</T></>}
        </span>
      </p>
    </div>
  );
}

export default withWarehouse(WarehousePage);
