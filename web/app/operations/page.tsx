import { withWarehouse } from "@/components/NotConnected";
import { AlertTriangle, ArrowDownRight, ArrowRight, ArrowUpRight } from "lucide-react";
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

  const tiles: Tile[] = [
    { label: "Playback error rate", value: `${(k.errorRate * 100).toFixed(2)}%`, cur: k.errorRate, prev: k.errorRatePrev, upIsGood: false, points: true,
      note: "Failed ÷ all sessions, 30 days", c: ["mview", "nonAdditive"] },
    { label: "Startup time", value: `${(k.startup / 1000).toFixed(2)} s`, cur: k.startup, prev: k.startupPrev, upIsGood: false,
      note: "Average time to first frame, 30 days", c: ["mview", "nonAdditive"] },
    { label: "Rebuffering", value: `${k.rebufferPerHour.toFixed(1)} s/h`, cur: k.rebufferPerHour, prev: k.rebufferPerHourPrev, upIsGood: false,
      note: "Seconds of buffering per hour watched", c: ["mview", "nonAdditive"] },
    { label: "CDN availability", value: `${(k.availability * 100).toFixed(3)}%`, cur: k.availability, prev: k.availabilityPrev, upIsGood: true, points: true,
      note: "1 − down minutes ÷ server minutes, 30 days", c: ["mview", "nonAdditive"] },
    { label: "Incidents · 30 days", value: String(k.incidents30), cur: k.incidents30, prev: k.incidentsPrev, upIsGood: false, count: true,
      note: `${incidents.length} since Jan 2024, ${sev1} of them SEV1`, c: ["accumulating"] },
    { label: "Median time to detect / repair", value: `${Math.round(k.mttdMedian)} / ${Math.round(k.mttrMedian)} min`, upIsGood: false,
      note: "MTTD / MTTR over the last 12 months", c: ["accumulating", "rolePlaying"] },
  ];

  return (
    <div className="space-y-8 lg:space-y-10">
      <header className="rise">
        <p className="text-[13px] text-ink-2">Operations · data to {fmtDay(k.asOf)}</p>
        <h1 className="mt-3 max-w-3xl text-[28px] font-normal leading-[1.15] tracking-[-0.015em] sm:text-[36px]">
          Keeping the lights on, every night, across <span className="font-semibold text-amber">24</span> CDN servers.
        </h1>
        <p className="mt-3 max-w-2xl text-[15px] leading-relaxed text-ink-2">
          Stream quality, CDN health and incidents. The worst night so far: {worst.city}, {fmtDay(worst.startedAt.slice(0, 10))}, when{" "}
          {worst.customers.toLocaleString("en-US")} customers lost their stream.
        </p>
      </header>

      <section aria-label="Operations numbers" className="grid grid-cols-2 gap-4 lg:grid-cols-3 xl:grid-cols-6">
        {tiles.map((t, i) => <OpsTile key={t.label} t={t} i={i} />)}
      </section>

      <section className="card p-5 sm:p-6">
        <h2 className="text-[16px] font-semibold">Incidents</h2>
        <p className="mb-4 mt-1 text-[13px] text-ink-2">
          Each incident is one row of an accumulating snapshot fact: it gets its detected and resolved dates as it moves on.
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
        <h2 className="text-[16px] font-semibold">CDN heartbeat</h2>
        <p className="mb-4 mt-1 text-[13px] text-ink-2">Share of failed requests per server per day, last {heat.dates.length} days. Hover a cell for the numbers.</p>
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
          <h2 className="text-[16px] font-semibold">A release that slowed down every Android TV</h2>
          <p className="mb-4 mt-1 text-[13px] text-ink-2">Average startup time on smart TVs, per month. Other TVs never moved.</p>
          <ReleaseChart series={releases.series} />
          <SqlButton doc={{
            title: "A release that slowed down every Android TV",
            concepts: ["mview", "pivot", "slice", "nonAdditive"],
            queries: [{ label: "Startup time per month: Android TV vs other TVs (FILTER pivots the OS into columns)", sql: SQL.releaseSeries }],
          }} />
        </div>
        <div className="card p-5 sm:p-6">
          <h2 className="text-[16px] font-semibold">Android TV app versions</h2>
          <p className="mb-4 mt-1 text-[13px] text-ink-2">Device dimension × month mart. One version stands out.</p>
          <table className="w-full text-[13px]">
            <thead className="text-left text-[11.5px] text-ink-3">
              <tr><th className="pb-2 font-normal">Version</th><th className="pb-2 font-normal">In use</th><th className="pb-2 text-right font-normal">Startup</th><th className="pb-2 text-right font-normal">p95</th><th className="pb-2 text-right font-normal">Finished</th></tr>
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
          <p className="mt-3 text-[12px] text-ink-3">The warning icon marks a version whose average startup time is above 3 s. p95 is the highest monthly 95th percentile.</p>
          <SqlButton doc={{
            title: "Android TV app versions",
            concepts: ["mview", "slice", "rollup"],
            queries: [{ label: "One row per app version, rolled up over months", sql: SQL.releaseVersions }],
          }} />
        </div>
      </section>

      <section className="card p-5 sm:p-6">
        <h2 className="text-[16px] font-semibold">Incident log</h2>
        <p className="mb-4 mt-1 text-[13px] text-ink-2">Ordered by customers affected.</p>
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

type Tile = { label: string; value: string; cur?: number; prev?: number; upIsGood: boolean; note: string; points?: boolean; count?: boolean; c: ConceptKey[] };

function OpsTile({ t, i }: { t: Tile; i: number }) {
  let delta: string | null = null;
  let good: boolean | null = null;
  let Arrow = ArrowRight;
  if (t.cur != null && t.prev != null) {
    const d = t.count ? t.cur - t.prev : t.points ? (t.cur - t.prev) * 100 : t.prev ? (t.cur / t.prev - 1) * 100 : 0;
    const flat = t.count ? d === 0 : Math.abs(d) < (t.points ? 0.02 : 1);
    delta = t.count ? `${d >= 0 ? "+" : "−"}${Math.abs(d)}` : `${d >= 0 ? "+" : "−"}${Math.abs(d).toFixed(t.points ? 3 : 1)}${t.points ? " pts" : "%"}`;
    good = flat ? null : d > 0 === t.upIsGood;
    Arrow = flat ? ArrowRight : d > 0 ? ArrowUpRight : ArrowDownRight;
  }
  return (
    <div className="card rise flex flex-col p-4 sm:p-5" style={{ animationDelay: `${i * 35}ms` }}>
      <div className="text-[12.5px] leading-snug text-ink-2">{t.label}</div>
      <div className="mt-2 text-[22px] font-medium leading-none tracking-[-0.01em] tabular sm:text-[24px]">{t.value}</div>
      {delta && (
        <div className={`mt-2 flex items-center gap-1 text-[12px] font-medium tabular ${good === null ? "text-ink-2" : good ? "text-good" : "text-critical"}`}>
          <Arrow size={13} strokeWidth={2.25} aria-hidden /> {delta}
          <span className="font-normal">{good === null ? "flat" : good ? "better" : "worse"}</span>
        </div>
      )}
      <div className="mt-auto pt-3 text-[11px] leading-snug text-ink-3">{t.note}</div>
      <SqlButton doc={{ title: t.label, concepts: t.c, queries: [{ label: "All six operations numbers come from this one query", sql: SQL.kpis }] }} />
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
        <td className="hidden py-2 pr-3 text-right tabular lg:table-cell">{i.mttd} min</td>
        <td className="hidden py-2 pr-3 text-right tabular lg:table-cell">{i.mttr} min</td>
        <td className="py-2 text-right tabular">{i.customers.toLocaleString("en-US")}</td>
      </tr>
    );
  };
  const head = (
    <thead className="text-left text-[11.5px] text-ink-3">
      <tr>
        <th className="pb-2 font-normal">Incident</th><th className="pb-2 font-normal">Severity</th>
        <th className="hidden pb-2 font-normal sm:table-cell">Date</th><th className="pb-2 font-normal">Server</th>
        <th className="hidden pb-2 font-normal md:table-cell">Cause</th>
        <th className="hidden pb-2 text-right font-normal lg:table-cell">MTTD</th><th className="hidden pb-2 text-right font-normal lg:table-cell">MTTR</th>
        <th className="pb-2 text-right font-normal">Customers</th>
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
        <span className="group-has-[:checked]/log:hidden">Show all {rows.length} incidents</span>
        <span className="hidden group-has-[:checked]/log:inline">Show fewer</span>
      </label>
    </div>
  );
}

function fmtDay(d: string) {
  return new Date(d.slice(0, 10) + "T00:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}
function mShort(m: string) {
  return new Date(m + "-01T00:00:00Z").toLocaleDateString("en-GB", { month: "short", year: "2-digit", timeZone: "UTC" });
}

export default withWarehouse(OperationsPage);
