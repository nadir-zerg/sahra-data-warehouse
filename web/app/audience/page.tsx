import { withWarehouse } from "@/components/NotConnected";
import { ArrowDownRight, ArrowRight, ArrowUpRight } from "lucide-react";
import { getAudienceKpis, getClock, getEidWave, getTitles, SQL } from "@/lib/audience";
import { SqlButton } from "@/components/SqlButton";
import type { ConceptKey } from "@/components/concepts";
import { RamadanClock } from "@/components/audience/RamadanClock";
import { EidWave } from "@/components/audience/EidWave";
import { ContentValue } from "@/components/audience/ContentValue";

export const metadata = { title: "Audience & Content" };

async function AudiencePage() {
  const [k, clock, eid, titles] = await Promise.all([getAudienceKpis(), getClock(), getEidWave(), getTitles()]);
  const lift = k.ramadanHours / k.beforeHours;
  const wave = k.eidChurn / k.normalChurn;
  const n = (v: number) => Math.round(v).toLocaleString("en-US");

  const tiles: Tile[] = [
    { label: "Hours watched a day", value: n(k.hours30), cur: k.hours30, prev: k.hoursPrev, vs: "last 30 days vs the 30 before", note: "Sum of minutes · additive", c: ["additive"] },
    { label: "Viewers a day", value: n(k.viewers30), cur: k.viewers30, prev: k.viewersPrev, vs: "last 30 days vs the 30 before", note: "Distinct count · never add days together", c: ["nonAdditive"] },
    { label: "Completion rate", value: `${(k.completion30 * 100).toFixed(1)}%`, cur: k.completion30, prev: k.completionPrev, points: true, vs: "last 30 days vs the 30 before", note: "Finished ÷ started, weighted · non-additive", c: ["nonAdditive"] },
    { label: `Ramadan ${k.ramadanYear} lift`, value: `${lift.toFixed(1)}×`, vs: "hours a day vs the 60 days before", note: "Ratio of two daily averages", c: ["slice"] },
    { label: "Cancellations after Eid", value: `${wave.toFixed(1)}×`, vs: "12 days from Eid vs an ordinary day", note: "Voluntary cancellations a day", c: ["periodicSnapshot"] },
    { label: "Arabic content", value: `${(k.arabicShare * 100).toFixed(0)}%`, vs: "of all hours ever watched", note: "Language family of the title", c: ["slice", "additive"] },
  ];

  return (
    <div className="space-y-8 lg:space-y-10">
      <header className="rise">
        <p className="text-[13px] text-ink-2">
          Audience &amp; Content · data to {new Date(k.asOf + "T00:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })}
        </p>
        <h1 className="mt-3 max-w-3xl text-[28px] font-normal leading-[1.15] tracking-[-0.015em] sm:text-[36px]">
          Ramadan brings <span className="font-semibold text-amber">{lift.toFixed(1)}×</span> the watching. Eid takes{" "}
          <span className="font-semibold text-amber">{wave.toFixed(1)}×</span> the cancellations.
        </h1>
        <p className="mt-3 max-w-2xl text-[15px] leading-relaxed text-ink-2">
          When people watch, why they leave, and which titles never earned what they cost.
        </p>
      </header>

      <section aria-label="Audience numbers" className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-6">
        {tiles.map((t, i) => <AudTile key={t.label} t={t} i={i} />)}
      </section>

      <section className="card p-5 sm:p-6">
        <h2 className="text-[16px] font-semibold">The Ramadan clock</h2>
        <p className="mb-4 mt-1 text-[13px] text-ink-2">Sessions a day by the viewer&apos;s local hour, from the viewing fact and its hour dimension.</p>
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
        <h2 className="text-[16px] font-semibold">After Eid, they leave</h2>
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
        <h2 className="text-[16px] font-semibold">Which titles earn their cost</h2>
        <p className="mb-4 mt-1 text-[13px] text-ink-2">Every title in the catalogue: what it cost against how long people watched it. Click a point or a row.</p>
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

type Tile = { label: string; value: string; vs: string; note: string; cur?: number; prev?: number; points?: boolean; c: ConceptKey[] };

function AudTile({ t, i }: { t: Tile; i: number }) {
  const has = t.cur != null && t.prev != null;
  const d = !has ? 0 : t.points ? (t.cur! - t.prev!) * 100 : (t.cur! / t.prev! - 1) * 100;
  const flat = Math.abs(d) < (t.points ? 0.1 : 1);
  const good = flat ? null : d > 0;
  const Arrow = flat ? ArrowRight : d > 0 ? ArrowUpRight : ArrowDownRight;
  return (
    <div className="card rise flex flex-col p-4 sm:p-5" style={{ animationDelay: `${i * 35}ms` }}>
      <div className="text-[12.5px] leading-snug text-ink-2">{t.label}</div>
      <div className="mt-2 text-[22px] font-medium leading-none tracking-[-0.01em] tabular">{t.value}</div>
      {has && (
        <div className={`mt-2 flex flex-wrap items-center gap-1 text-[12px] font-medium tabular ${good === null ? "text-ink-2" : good ? "text-good" : "text-critical"}`}>
          <Arrow size={13} strokeWidth={2.25} aria-hidden />
          {d >= 0 ? "+" : "−"}{Math.abs(d).toFixed(1)}{t.points ? " pts" : "%"}
          <span className="font-normal">{good === null ? "flat" : good ? "better" : "worse"}</span>
        </div>
      )}
      <div className={`text-[11px] text-ink-3 ${has ? "" : "mt-2"}`}>{t.vs}</div>
      <div className="mt-auto pt-3 text-[11px] leading-snug text-ink-3">{t.note}</div>
      <SqlButton doc={{ title: t.label, concepts: ["mview", ...t.c], queries: [{ label: "All six audience numbers come from this one query", sql: SQL.kpis }] }} />
    </div>
  );
}

export default withWarehouse(AudiencePage);
