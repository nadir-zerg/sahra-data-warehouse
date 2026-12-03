import { withWarehouse } from "@/components/NotConnected";
import { Deck, type DeckData } from "@/components/deck/Deck";
import { getAsOf, getDaily, getStories } from "@/lib/queries";
import { getClock, getEidWave } from "@/lib/audience";
import { getWarehouse } from "@/lib/warehouse";
import { arabWorldShapes, MAP_H, MAP_W } from "@/lib/geo";
import { Instrument_Sans, Newsreader } from "next/font/google";

// a newspaper serif for the headlines, a warm sans for the rest: both keep sturdy strokes on a projector
const serif = Newsreader({ variable: "--font-deck-serif", subsets: ["latin"], weight: ["400", "500"], style: ["normal"] });
const sans = Instrument_Sans({ variable: "--font-deck-sans", subsets: ["latin"], weight: ["400", "500", "600"] });

export const metadata = { title: "The Sahra case · Presentation" };

/** Every number on the slides is read from the warehouse, so the deck and the dashboard always agree. */
async function PresentationPage() {
  const [asOf, daily, stories, clock, eid, w] = await Promise.all([getAsOf(), getDaily(), getStories(), getClock(), getEidWave(), getWarehouse()]);

  const rel = (name: string) => w.rels.find((r) => r.name === name)?.rows ?? 0;
  const dw = w.rels.filter((r) => r.schema === "dw" && r.name !== "measure_catalog" && r.name !== "dim_hierarchy");
  const facts = dw.filter((r) => r.name.startsWith("fact_"));
  const dims = dw.filter((r) => r.name.startsWith("dim_"));
  const staging = w.rels.filter((r) => r.schema === "staging").reduce((a, r) => a + r.rows, 0);
  const last = daily[daily.length - 1];

  // one point per week across the whole history: the shape of three Ramadans
  const weeks: DeckData["weeks"] = [];
  for (let i = 0; i + 7 <= daily.length; i += 7) {
    const wk = daily.slice(i, i + 7);
    weeks.push({ d: wk[0].date, s: wk.reduce((a, r) => a + r.sessions, 0) / 7, r: wk.filter((r) => r.isRamadan).length >= 4 });
  }

  // sessions per local hour, averaged per day, Ramadan vs the rest of the year
  const days = (r: boolean) => clock.days.filter((d) => d.r === r).reduce((a, d) => a + d.n, 0) || 1;
  const hours = Array.from({ length: 24 }, (_, h) => {
    const s = (r: boolean) => clock.hours.filter((x) => x.h === h && x.r === r).reduce((a, x) => a + x.s, 0) / days(r);
    return { h, ram: s(true), normal: s(false) };
  });

  // voluntary cancellations around Eid al-Fitr, for the most recent full year
  const years = [...new Set(eid.map((e) => e.yr))].sort();
  const yr = years.length > 1 ? years[years.length - 2] : years[0];
  const eidDays = eid.filter((e) => e.yr === yr && e.off >= -21 && e.off <= 21).map((e) => ({ off: e.off, churn: e.churn, ramadan: e.ramadan }));

  const spellings = [...w.spellings].filter((s) => s.code).sort((a, b) => b.n - a.n);
  const dz = spellings.filter((s) => s.code === "DZ" && s.raw.trim().toUpperCase() !== "DZ").map((s) => s.raw);

  const data: DeckData = {
    asOf: asOf.date,
    subscribers: last?.active ?? 0,
    mrr: last?.mrr ?? 0,
    sessions: rel("fact_viewing"),
    staging,
    warehouseRows: dw.reduce((a, r) => a + r.rows, 0),
    facts: facts.map((f) => ({ name: f.name, rows: f.rows })),
    dims: dims.map((d) => ({ name: d.name, rows: d.rows })),
    marts: w.rels.filter((r) => r.schema === "mart").length,
    mvRows: rel("mv_country_month"),
    partitions: w.partitions.length,
    rejected: w.rejects.reduce((a, r) => a + r.n, 0),
    reasons: w.rejects.slice().sort((a, b) => b.n - a.n).slice(0, 4).map((r) => ({ reason: r.reason, n: r.n })),
    spellingCount: spellings.length,
    dzSpellings: dz.slice(0, 9),
    commaAmounts: w.commaAmounts,
    messyCities: w.messyCities,
    weeks,
    hours,
    eid: eidDays,
    eidYear: yr,
    stories: Object.fromEntries(stories.map((s) => [s.id, { figure: s.figure, v: s.v, date: s.date ?? null }])),
    shapes: arabWorldShapes().map((s) => ({ code: s.code, d: s.d, cx: s.cx, cy: s.cy })),
    mapW: MAP_W,
    mapH: MAP_H,
  };
  return <div className={`${serif.variable} ${sans.variable}`}><Deck data={data} /></div>;
}

export default withWarehouse(PresentationPage);
