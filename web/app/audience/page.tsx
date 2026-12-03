import { withWarehouse } from "@/components/NotConnected";
import { Film, Globe2, Sparkles } from "lucide-react";
import { T } from "@/components/i18n/Lang";
import { getDaily } from "@/lib/queries";
import { delta, Hi, PageHeader, StatPill, StatTile } from "@/components/layout/Page";
import { getAudienceKpis, getClock, getEidWave, getTitles, SQL } from "@/lib/audience";
import { SqlButton } from "@/components/SqlButton";
import type { ConceptKey } from "@/components/concepts";
import { RamadanClock } from "@/components/audience/RamadanClock";
import { EidWave } from "@/components/audience/EidWave";
import { ContentValue } from "@/components/audience/ContentValue";

export const metadata = { title: "Audience & Content" };

async function AudiencePage() {
  const [k, clock, eid, titles, daily] = await Promise.all([getAudienceKpis(), getClock(), getEidWave(), getTitles(), getDaily()]);
  const lift = k.ramadanHours / k.beforeHours;
  const wave = k.eidChurn / k.normalChurn;
  const n = (v: number) => Math.round(v).toLocaleString("en-US");

  const asOf = new Date(k.asOf + "T00:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  // hours watched per week, last 8 weeks (additive: a week is the sum of its days)
  const weeks = Array.from({ length: 8 }, (_, w) => daily.slice(daily.length - (8 - w) * 7, daily.length - (7 - w) * 7).reduce((a, r) => a + r.watchHours, 0));
  const kd = (label: string, c: ConceptKey[]) => ({ title: label, concepts: ["mview" as ConceptKey, ...c], queries: [{ label: "All the audience numbers come from this one query", sql: SQL.kpis }] });

  return (
    <div className="space-y-6">
      <PageHeader eyebrow={<T v={{ d: asOf }}>{"Audience & Content · data to {d}"}</T>} icon={Film} title="Audience & Content"
        lead={<T v={{ a: <Hi>{lift.toFixed(1)}×</Hi>, b: <Hi bad>{wave.toFixed(1)}×</Hi> }}>{"Ramadan brings {a} the watching. Eid takes {b} the cancellations. When people watch, why they leave, and which titles never earned what they cost."}</T>}
        actions={[{ href: "/map", label: "Open the map", icon: Globe2 }, { href: "/ask", label: "Ask Sahra", icon: Sparkles, dark: true }]} />

      <section aria-label="Audience numbers" className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatTile i={0} hero label="Hours watched a day" value={n(k.hours30)} d={delta(k.hours30, k.hoursPrev, true)} vs="vs the 30 days before"
          note="Sum of session minutes ÷ 60 · additive" bars={weeks} doc={kd("Hours watched a day", ["additive"])} />
        <StatTile i={1} label="Viewers a day" value={n(k.viewers30)} d={delta(k.viewers30, k.viewersPrev, true)} vs="vs the 30 days before"
          note="Distinct count · never add days together" doc={kd("Viewers a day", ["nonAdditive"])} />
        <StatTile i={2} label="Completion rate" value={`${(k.completion30 * 100).toFixed(1)}%`} d={delta(k.completion30, k.completionPrev, true, "pts", 1)} vs="vs the 30 days before"
          note="Finished ÷ started, weighted by sessions · non-additive" doc={kd("Completion rate", ["nonAdditive"])} />
        <StatTile i={3} label="Arabic content" value={`${(k.arabicShare * 100).toFixed(0)}%`} vs="of all hours ever watched"
          note="Language family of the title" doc={kd("Arabic content", ["slice", "additive"])} />
      </section>

      <section className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <StatPill dark figure={`${lift.toFixed(1)}×`} title={`The Ramadan ${k.ramadanYear} lift`}
          body="Hours watched a day during Ramadan, against the 60 days before it" doc={kd(`Ramadan ${k.ramadanYear} lift`, ["slice"])} />
        <StatPill figure={`${wave.toFixed(1)}×`} title="Cancellations after Eid"
          body="Voluntary cancellations a day in the 12 days from Eid, against an ordinary day" doc={kd("Cancellations after Eid", ["periodicSnapshot"])} />
      </section>

      <section className="card p-5 sm:p-6">
        <h2 className="text-[16px] font-semibold"><T>The Ramadan clock</T></h2>
        <p className="mb-4 mt-1 text-[13px] text-ink-2"><T>Sessions a day by the viewer&apos;s local hour, from the viewing fact and its hour dimension.</T></p>
        <RamadanClock hours={clock.hours} week={clock.week} countries={clock.countries} days={clock.days} />
        <SqlButton doc={{
          title: "The Ramadan clock",
          concepts: ["mview", "rollup", "slice", "pivot"],
          queries: [
            { label: "1 · Sessions per country × Ramadan × local hour (rolled up from the heatmap mart)", sql: SQL.clockHours },
            { label: "2 · Sessions per weekday × hour, every country", sql: SQL.clockWeek },
            { label: "3 · How many days of each kind, to turn totals into per-day averages", sql: SQL.dayCounts },
            { label: "4 · Countries for the filter", sql: SQL.countries },
          ],
          note: "Choosing a country is a slice; Ramadan vs the rest of the year is a second slice drawn side by side.",
        }} />
      </section>

      <section className="card p-5 sm:p-6">
        <h2 className="text-[16px] font-semibold"><T>After Eid, they leave</T></h2>
        <p className="mb-4 mt-1 text-[13px] text-ink-2">
          Each year lined up on the first day of Eid al-Fitr, so three Ramadans that fell on different Gregorian dates can be compared day for day.
          People stay for the last episode, then cancel at their next renewal: one wave right after Eid, a second one billing cycle later from those who joined just before Ramadan.
        </p>
        <EidWave days={eid} />
        <SqlButton doc={{
          title: "After Eid, they leave",
          concepts: ["mview", "periodicSnapshot", "drillDown"],
          queries: [{ label: "Each year's days aligned on 1 Shawwal (offset 0)", sql: SQL.eidWave }],
          note: "The Hijri calendar lives in dim_date (hijri_label), so three Ramadans on different Gregorian dates line up on the same offset.",
        }} />
      </section>

      <section className="card p-5 sm:p-6">
        <h2 className="text-[16px] font-semibold"><T>Which titles earn their cost</T></h2>
        <p className="mb-4 mt-1 text-[13px] text-ink-2"><T>Every title in the catalogue: what it cost against how long people watched it. Click a point or a row.</T></p>
        <ContentValue titles={titles} />
        <SqlButton doc={{
          title: "Which titles earn their cost",
          concepts: ["mview", "star", "nonAdditive"],
          queries: [{ label: "One row per title from the content mart", sql: SQL.titles }],
          note: "cost per hour watched is a ratio: recomputed from license cost and hours, never averaged across titles.",
        }} />
      </section>
    </div>
  );
}

export default withWarehouse(AudiencePage);
