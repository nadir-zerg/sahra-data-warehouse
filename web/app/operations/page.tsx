import { withWarehouse } from "@/components/NotConnected";
import { AlertTriangle, Globe2, Server, Sparkles } from "lucide-react";
import { D, T } from "@/components/i18n/Lang";
import { delta, Hi, PageHeader, StatPill, StatTile } from "@/components/layout/Page";
import { getIncidents, getOpsKpis, getReleases, getServerHeat, SQL, type Incident } from "@/lib/ops";
import { SqlButton } from "@/components/SqlButton";
import type { ConceptKey } from "@/components/concepts";
import { IncidentExplorer } from "@/components/ops/IncidentExplorer";
import { SEV } from "@/components/ops/severity";
import { Heartbeat } from "@/components/ops/Heartbeat";
import { ReleaseChart } from "@/components/ops/ReleaseChart";

export const metadata = { title: "Operations" };

async function OperationsPage() {
  const [k, incidents, heat, releases] = await Promise.all([getOpsKpis(), getIncidents(), getServerHeat(120), getReleases()]);
  const worst = [...incidents].sort((a, b) => b.customers - a.customers)[0];
  const sev1 = incidents.filter((i) => i.severity === "SEV1").length;

  const kd = (label: string, c: ConceptKey[]) => ({ title: label, concepts: c, queries: [{ label: "All the operations numbers come from this one query", sql: SQL.kpis }] });
  return (
    <div className="space-y-6">
      <PageHeader eyebrow={<T v={{ d: fmtDay(k.asOf) }}>{"Operations · data to {d}"}</T>} icon={Server} title="Operations"
        lead={<T v={{ s: <Hi>24</Hi>, c: worst.city, d: fmtDay(worst.startedAt.slice(0, 10)), n: <Hi bad>{worst.customers.toLocaleString("en-US")}</Hi> }}>{"Keeping the lights on, every night, across {s} CDN servers. The worst night so far: {c}, {d}, when {n} customers lost their stream."}</T>}
        actions={[{ href: "/map", label: "Servers on the map", icon: Globe2 }, { href: "/ask", label: "Ask Sahra", icon: Sparkles, dark: true }]} />

      <section aria-label="Operations numbers" className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatTile i={0} hero label="CDN availability" value={`${(k.availability * 100).toFixed(3)}%`} d={delta(k.availability, k.availabilityPrev, true, "pts", 3)}
          vs="vs prior 30 days" note="1 − down minutes ÷ server minutes" doc={kd("CDN availability", ["mview", "nonAdditive"])} />
        <StatTile i={1} label="Playback error rate" value={`${(k.errorRate * 100).toFixed(2)}%`} d={delta(k.errorRate, k.errorRatePrev, false, "pts", 3)}
          vs="vs prior 30 days" note="Failed ÷ all sessions · non-additive" doc={kd("Playback error rate", ["mview", "nonAdditive"])} />
        <StatTile i={2} label="Startup time" value={`${(k.startup / 1000).toFixed(2)} s`} d={delta(k.startup, k.startupPrev, false)}
          vs="vs prior 30 days" note="Average time to first frame" doc={kd("Startup time", ["mview", "nonAdditive"])} />
        <StatTile i={3} label="Rebuffering" value={`${k.rebufferPerHour.toFixed(1)} s/h`} d={delta(k.rebufferPerHour, k.rebufferPerHourPrev, false)}
          vs="vs prior 30 days" note="Seconds of buffering per hour watched" doc={kd("Rebuffering", ["mview", "nonAdditive"])} />
      </section>

      <section className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <StatPill dark figure={String(k.incidents30)} title="Incidents in the last 30 days" d={delta(k.incidents30, k.incidentsPrev, false, "count")}
          body={<T v={{ n: incidents.length, s: sev1 }}>{"{n} since January 2024, {s} of them SEV1"}</T>} doc={kd("Incidents · 30 days", ["accumulating"])} />
        <StatPill figure={`${Math.round(k.mttdMedian)}/${Math.round(k.mttrMedian)}`} title="Minutes to detect / repair"
          body="Median MTTD and MTTR over the last 12 months, from the accumulating snapshot" doc={kd("Median time to detect / repair", ["accumulating", "rolePlaying"])} />
      </section>

      <section className="card p-5 sm:p-6">
        <h2 className="text-[16px] font-semibold"><T>Incidents</T></h2>
        <p className="mb-4 mt-1 text-[13px] text-ink-2">
          <T>Each incident is one row of an accumulating snapshot fact: it gets its detected and resolved dates as it moves on.</T>
        </p>
        <IncidentExplorer incidents={incidents} initial={worst.id} />
        <SqlButton doc={{
          title: "Incidents",
          concepts: ["accumulating", "rolePlaying", "star", "drillDown", "partition"],
          queries: [
            { label: "1 · Every incident, with its server, city and error", sql: SQL.incidents },
            { label: "2 · Drill-through: the chosen incident's time window ($1 = incident id)", sql: SQL.incident },
            { label: "3 · 10-minute buckets of the viewing fact around it (date_key bounds prune the partitions)", sql: SQL.timeline },
          ],
        }} />
      </section>

      <section className="card p-5 sm:p-6">
        <h2 className="text-[16px] font-semibold"><T>CDN heartbeat</T></h2>
        <p className="mb-4 mt-1 text-[13px] text-ink-2"><T v={{ n: heat.dates.length }}>{"Share of failed requests per server per day, last {n} days. Hover a cell for the numbers."}</T></p>
        <Heartbeat servers={heat.servers} cells={heat.cells} dates={heat.dates} />
        <SqlButton doc={{
          title: "CDN heartbeat",
          concepts: ["mview", "nonAdditive", "brin"],
          queries: [
            { label: "1 · Servers (rows of the heatmap)", sql: SQL.servers },
            { label: "2 · Daily error rate per server, last $1 days", sql: SQL.heat },
          ],
        }} />
      </section>

      <section className="grid gap-4 xl:grid-cols-[1.4fr_1fr]">
        <div className="card p-5 sm:p-6">
          <h2 className="text-[16px] font-semibold"><T>A release that slowed down every Android TV</T></h2>
          <p className="mb-4 mt-1 text-[13px] text-ink-2"><T>Average startup time on smart TVs, per month. Other TVs never moved.</T></p>
          <ReleaseChart series={releases.series} />
          <SqlButton doc={{
            title: "A release that slowed down every Android TV",
            concepts: ["mview", "pivot", "slice", "nonAdditive"],
            queries: [{ label: "Startup time per month: Android TV vs other TVs (FILTER pivots the OS into columns)", sql: SQL.releaseSeries }],
          }} />
        </div>
        <div className="card p-5 sm:p-6">
          <h2 className="text-[16px] font-semibold"><T>Android TV app versions</T></h2>
          <p className="mb-4 mt-1 text-[13px] text-ink-2"><T>Device dimension × month mart. One version stands out.</T></p>
          <table className="w-full text-[13px]">
            <thead className="text-left text-[11.5px] text-ink-3">
              <tr><th className="pb-2 font-normal"><T>Version</T></th><th className="pb-2 font-normal"><T>In use</T></th><th className="pb-2 text-right font-normal"><T>Startup</T></th><th className="pb-2 text-right font-normal">p95</th><th className="pb-2 text-right font-normal"><T>Finished</T></th></tr>
            </thead>
            <tbody className="tabular">
              {releases.versions.map((v) => {
                const bad = v.startup > 3000;
                return (
                  <tr key={v.version} className="border-t border-line">
                    <td className={`py-2 font-mono ${bad ? "text-serious" : ""}`}><span className="flex items-center gap-1.5">{v.version}{bad && <AlertTriangle size={13} aria-label="slow" />}</span></td>
                    <td className="py-2 text-ink-2">{mShort(v.first)} – {mShort(v.last)}</td>
                    <td className={`py-2 text-right ${bad ? "text-serious" : ""}`}>{(v.startup / 1000).toFixed(2)} s</td>
                    <td className="py-2 text-right text-ink-2">{(v.p95 / 1000).toFixed(1)} s</td>
                    <td className="py-2 text-right text-ink-2">{Math.round(v.completion * 100)}%</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p className="mt-3 text-[12px] text-ink-3"><T>The warning icon marks a version whose average startup time is above 3 s. p95 is the highest monthly 95th percentile.</T></p>
          <SqlButton doc={{
            title: "Android TV app versions",
            concepts: ["mview", "slice", "rollup"],
            queries: [{ label: "One row per app version, rolled up over months", sql: SQL.releaseVersions }],
          }} />
        </div>
      </section>

      <section className="card p-5 sm:p-6">
        <h2 className="text-[16px] font-semibold"><T>Incident log</T></h2>
        <p className="mb-4 mt-1 text-[13px] text-ink-2"><T>Ordered by customers affected.</T></p>
        <IncidentTable rows={[...incidents].sort((a, b) => b.customers - a.customers || b.startedAt.localeCompare(a.startedAt))} />
        <SqlButton doc={{
          title: "Incident log",
          concepts: ["accumulating", "rolePlaying", "star"],
          queries: [{ label: "The accumulating snapshot joined to its dimensions", sql: SQL.incidents }],
          note: "The page sorts by customers affected.",
        }} />
      </section>
    </div>
  );
}

function IncidentTable({ rows }: { rows: Incident[] }) {
  const Row = ({ i, extra }: { i: Incident; extra?: boolean }) => {
    const s = SEV[i.severity as keyof typeof SEV];
    const Icon = s.icon;
    return (
      <tr className={`border-t border-line align-top ${extra ? "hidden group-has-[:checked]/log:table-row" : ""}`}>
        <td className="whitespace-nowrap py-2 pr-3 font-mono text-[12px]">{i.id}</td>
        <td className="py-2 pr-3"><span className="flex items-center gap-1 whitespace-nowrap" style={{ color: s.ink }}><Icon size={13} /> {i.severity}</span></td>
        <td className="hidden py-2 pr-3 text-ink-2 sm:table-cell">{fmtDay(i.startedAt.slice(0, 10))}</td>
        <td className="whitespace-nowrap py-2 pr-3 font-mono text-[12px] text-ink-2">{i.server}</td>
        <td className="hidden py-2 pr-3 text-ink-2 md:table-cell">{i.category} · {i.errorCode}</td>
        <td className="hidden py-2 pr-3 text-right tabular lg:table-cell"><T v={{ n: i.mttd }}>{"{n} min"}</T></td>
        <td className="hidden py-2 pr-3 text-right tabular lg:table-cell"><T v={{ n: i.mttr }}>{"{n} min"}</T></td>
        <td className="py-2 text-right tabular">{i.customers.toLocaleString("en-US")}</td>
      </tr>
    );
  };
  const head = (
    <thead className="text-left text-[11.5px] text-ink-3">
      <tr>
        <th className="pb-2 font-normal"><T>Incident</T></th><th className="pb-2 font-normal"><T>Severity</T></th>
        <th className="hidden pb-2 font-normal sm:table-cell"><T>Date</T></th><th className="pb-2 font-normal"><T>Server</T></th>
        <th className="hidden pb-2 font-normal md:table-cell"><T>Cause</T></th>
        <th className="hidden pb-2 text-right font-normal lg:table-cell">MTTD</th><th className="hidden pb-2 text-right font-normal lg:table-cell">MTTR</th>
        <th className="pb-2 text-right font-normal"><T>Customers</T></th>
      </tr>
    </thead>
  );
  return (
    <div className="group/log overflow-x-auto">
      <table className="w-full text-[13px]">
        {head}
        <tbody>{rows.map((i, n) => <Row key={i.id} i={i} extra={n >= 8} />)}</tbody>
      </table>
      <label className="mt-2 inline-block cursor-pointer py-2 text-[13px] text-amber hover:underline">
        <input type="checkbox" className="sr-only" />
        <span className="group-has-[:checked]/log:hidden"><T v={{ n: rows.length }}>{"Show all {n} incidents"}</T></span>
        <span className="hidden group-has-[:checked]/log:inline"><T>Show fewer</T></span>
      </label>
    </div>
  );
}

/** A day in the reader's language (the server does not know it, so the browser formats it). */
function fmtDay(d: string) {
  return <D date={d.slice(0, 10)} opts={{ day: "numeric", month: "short", year: "numeric" }} />;
}
function mShort(m: string) {
  return <D date={m} opts={{ month: "short", year: "2-digit" }} />;
}

export default withWarehouse(OperationsPage);
