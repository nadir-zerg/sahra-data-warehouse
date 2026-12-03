import { withWarehouse } from "@/components/NotConnected";
import Link from "next/link";
import { ArrowDownRight, ArrowUpRight, ArrowRight, AlertOctagon, AlertTriangle, Eye, Moon as MoonIcon, Info } from "lucide-react";
import { getAsOf, getCountryRevenue, getDaily, getStories, SQL, type Story } from "@/lib/queries";
import { computeKpis, trendSeries, KPI_CONCEPTS, KPI_SQL, TREND_WINDOW_SQL, type Kpi } from "@/lib/kpi";
import { SqlButton } from "@/components/SqlButton";
import type { SqlDoc } from "@/components/concepts";
import { Sparkline } from "@/components/charts/Sparkline";
import { TrendChart } from "@/components/charts/TrendChart";
import { Moon } from "@/components/Moon";

async function Overview() {
  const [rows, asOf, stories, countries] = await Promise.all([getDaily(), getAsOf(), getStories(), getCountryRevenue()]);
  const kpis = computeKpis(rows);
  const { points, ramadan } = trendSeries(rows);
  const last = rows[rows.length - 1];
  const yearAgo = rows[rows.length - 366];
  const growth = last.active / yearAgo.active - 1;
  const hijriDay = parseInt(asOf.hijri, 10);
  const gDate = new Date(asOf.date + "T00:00:00Z").toLocaleDateString("en-GB", {
    weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC",
  });

  return (
    <div className="space-y-8 lg:space-y-10">
      {/* briefing header */}
      <header className="rise">
        <div className="flex items-center gap-3 text-[13px] text-ink-2">
          <Moon hijriDay={hijriDay} size={26} />
          <span>
            {gDate} <span className="text-ink-3">·</span> {asOf.hijri}
          </span>
        </div>
        <h1 className="mt-4 max-w-3xl text-[28px] font-normal leading-[1.15] tracking-[-0.015em] sm:text-[36px]">
          Sahra ends the night with <span className="font-semibold text-amber tabular">{last.active.toLocaleString("en-US")}</span> subscribers,{" "}
          <span className="font-medium">{growth >= 0 ? "up" : "down"} {Math.abs(growth * 100).toFixed(0)}%</span> on a year ago.
        </h1>
        <p className="mt-3 max-w-2xl text-[15px] leading-relaxed text-ink-2">
          The morning briefing for the CEO. Every figure below is read from the warehouse marts and shows how it is
          aggregated, because a subscriber count cannot be added up like revenue.
        </p>
      </header>

      {/* KPI grid */}
      <section aria-label="Key numbers" className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {kpis.map((k, i) => (
          <KpiTile key={k.id} k={k} i={i} />
        ))}
      </section>

      {/* trend */}
      <section className="card p-5 sm:p-6">
        <div className="mb-4">
          <h2 className="text-[16px] font-semibold">Three years of nights</h2>
          <p className="mt-1 text-[13px] text-ink-2">Each Ramadan lifts the curve. Watch what happens right after it ends.</p>
        </div>
        <TrendChart points={points} ramadan={ramadan} />
        <SqlButton doc={{
          title: "Three years of nights",
          concepts: ["mview", "semiAdditive", "window"],
          queries: [
            { label: "What the page reads: one row per day from the daily mart", sql: SQL.daily },
            { label: "The smoothing, written as analytic functions", sql: TREND_WINDOW_SQL },
          ],
          note: "Subscribers and MRR are stocks, drawn day by day. Hours watched is smoothed over 7 days and revenue summed over 30, because both are flows.",
        }} />
      </section>

      {/* stories */}
      <section>
        <div className="mb-4 flex items-end justify-between gap-4">
          <div>
            <h2 className="text-[16px] font-semibold">What the data is telling us</h2>
            <p className="mt-1 text-[13px] text-ink-2">Six findings from the warehouse, each one computed live and linked to its evidence.</p>
          </div>
        </div>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {stories.map((s, i) => (
            <StoryCard key={s.id} s={s} i={i} />
          ))}
        </div>
      </section>

      {/* revenue by country */}
      <section className="card p-5 sm:p-6">
        <div className="mb-5 flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="text-[16px] font-semibold">Where the money comes from</h2>
            <p className="mt-1 text-[13px] text-ink-2">
              Revenue collected in {monthName(countries.month)}, by country (USD). Subscribers are counted on the last day of the month.
            </p>
          </div>
          <Link href="/map" className="flex items-center gap-1 text-[13px] text-amber hover:underline">
            Open the 3D map <ArrowRight size={14} />
          </Link>
        </div>
        <CountryBars rows={countries.rows} />
        <SqlButton doc={{
          title: "Where the money comes from",
          concepts: ["mview", "drillAcross", "slice", "semiAdditive"],
          queries: [
            { label: "1 · The last complete month", sql: SQL.lastFullMonth },
            { label: "2 · Revenue and month-end subscribers per country ($1 = that month)", sql: SQL.countryRevenue },
          ],
          note: "mv_country_month is a drill-across: payments, viewing and subscriptions are each aggregated to month × country, then joined. The page keeps the top 8 countries and folds the rest into one bar.",
        }} />
      </section>
    </div>
  );
}

const STORY_SQL: Record<string, Pick<SqlDoc, "queries" | "concepts">> = {
  outage: { queries: [{ label: "The incident with the most customers hit", sql: SQL.storyOutage }], concepts: ["accumulating", "star", "rolePlaying"] },
  carrier: { queries: [{ label: "Carrier billing failures in Algeria (a dice: country × method)", sql: SQL.storyCarrier }], concepts: ["mview", "dice", "nonAdditive"] },
  ramadan: { queries: [{ label: "Daily sessions in and out of Ramadan, and the Iftar dip", sql: SQL.storyRamadan }], concepts: ["mview", "slice", "pivot"] },
  eid: { queries: [{ label: "Voluntary cancellations in the week after Eid vs ordinary days", sql: SQL.storyEid }], concepts: ["mview", "periodicSnapshot"] },
  tv: { queries: [{ label: "Startup time of Android TV 5.2 vs every other TV", sql: SQL.storyTv }], concepts: ["mview", "pivot", "nonAdditive"] },
  zombie: { queries: [{ label: "Titles flagged as zombies (high cost, little watching)", sql: SQL.storyZombie }], concepts: ["mview", "additive"] },
};

/** The first two tiles take the reference's hero colours: mustard, then deep teal. */
const VARIANT = ["hero", "dark"] as const;

function KpiTile({ k, i }: { k: Kpi; i: number }) {
  const v = (VARIANT[i] as string | undefined) ?? "plain";
  // under 0.5% (or 0.05 pts) of change reads as flat, not as better or worse
  const flat = k.delta === null || Math.abs(k.delta) < (k.deltaText.includes("pts") ? 0.0005 : 0.005);
  const good = flat ? null : (k.delta! > 0) === k.upIsGood;
  const Arrow = flat ? ArrowRight : k.delta! > 0 ? ArrowUpRight : ArrowDownRight;
  return (
    <div
      className={`card rise flex flex-col p-5 ${v === "hero" ? "border-transparent! bg-accent!" : v === "dark" ? "border-transparent! bg-side! text-side-ink" : ""}`}
      style={{ animationDelay: `${i * 35}ms` }}
    >
      <div className={`text-[13px] ${v === "hero" ? "text-ink" : v === "dark" ? "text-side-ink-2" : "text-ink-2"}`}>{k.label}</div>
      <div className="mt-2 flex items-end justify-between gap-3">
        <div className="text-[28px] font-semibold leading-none tracking-[-0.01em] tabular">{k.value}</div>
        <Sparkline values={k.spark} color={v === "hero" ? "var(--ink)" : v === "dark" ? "#ffffff" : undefined} ring={v === "hero" ? "var(--accent)" : v === "dark" ? "var(--side)" : undefined} />
      </div>
      <div className="mt-3 flex items-center justify-between gap-2 whitespace-nowrap text-[12.5px]">
        {v === "plain" ? (
          <span className={`flex items-center gap-1 font-medium tabular ${good === null ? "text-ink-2" : good ? "text-good" : "text-critical"}`}>
            <Arrow size={14} strokeWidth={2.25} aria-hidden />
            {k.deltaText}
            <span className="font-normal">{good === null ? "flat" : good ? "better" : "worse"}</span>
          </span>
        ) : (
          <span className={`flex items-center gap-1 rounded-full px-2 py-0.5 font-medium tabular ${v === "hero" ? "bg-white/55 text-ink" : "bg-white/15 text-side-ink"}`}>
            <Arrow size={14} strokeWidth={2.25} aria-hidden />
            {k.deltaText}
            <span className="font-normal">{good === null ? "flat" : good ? "better" : "worse"}</span>
          </span>
        )}
        <span className={v === "hero" ? "text-ink-2" : v === "dark" ? "text-side-ink-2" : "text-ink-3"}>vs prior 30 days</span>
      </div>
      <div className={`mt-3 border-t pt-2.5 text-[11.5px] leading-snug ${v === "hero" ? "border-ink/15 text-ink-2" : v === "dark" ? "border-white/15 text-side-ink-2" : "border-line text-ink-3"}`}>{k.note}</div>
      <SqlButton tone={v === "dark" ? "dark" : "light"} doc={{
        title: k.label,
        concepts: ["mview", KPI_CONCEPTS[k.id]],
        queries: [{ label: "The same number in one statement", sql: KPI_SQL[k.id] }, { label: "What the page reads (all KPIs come from this one query)", sql: SQL.daily }],
        note: "The comparison is the same calculation on the 30 days before; the sparkline is the last 26 weeks.",
      }} />
    </div>
  );
}

const TONE: Record<Story["tone"], { icon: typeof Info; color: string; label: string }> = {
  critical: { icon: AlertOctagon, color: "var(--critical-ink)", label: "Critical" },
  serious: { icon: AlertTriangle, color: "var(--serious)", label: "Needs action" },
  warning: { icon: Eye, color: "var(--warning)", label: "Watch" },
  good: { icon: Info, color: "var(--good-ink)", label: "Good" },
  info: { icon: MoonIcon, color: "var(--amber)", label: "Insight" },
};

function StoryCard({ s, i }: { s: Story; i: number }) {
  const t = TONE[s.tone];
  const Icon = t.icon;
  return (
    <div className="card rise group flex flex-col p-5 transition-colors hover:border-accent" style={{ animationDelay: `${120 + i * 40}ms` }}>
      <div className="flex items-center gap-2 text-[12px]">
        <span className="flex items-center gap-1 font-medium" style={{ color: t.color }}>
          <Icon size={14} strokeWidth={2} aria-hidden /> {t.label}
        </span>
        <span className="text-ink-3">· {s.kicker}</span>
      </div>
      <h3 className="mt-3 text-[17px] font-medium leading-snug">{s.title}</h3>
      <div className="mt-4 flex items-baseline gap-2">
        <span className="text-[32px] font-medium leading-none tracking-[-0.01em] tabular">{s.figure}</span>
        <span className="text-[12.5px] text-ink-2">{s.figureLabel}</span>
      </div>
      <p className="mt-3 text-[13.5px] leading-relaxed text-ink-2">{s.body}</p>
      <Link href={s.href} className="mt-auto flex w-fit items-center gap-1 pt-4 text-[13px] text-amber hover:underline">
        See the evidence <ArrowRight size={14} />
      </Link>
      <SqlButton doc={{ title: s.title, ...STORY_SQL[s.id] }} />
    </div>
  );
}

function CountryBars({ rows }: { rows: { code: string; name: string; revenue: number; active: number }[] }) {
  const top = rows.slice(0, 8);
  const rest = rows.slice(8);
  const list = rest.length
    ? [...top, { code: "··", name: `${rest.length} other countries`, revenue: rest.reduce((s, r) => s + r.revenue, 0), active: rest.reduce((s, r) => s + r.active, 0) }]
    : top;
  const max = Math.max(...list.map((r) => r.revenue));
  const total = rows.reduce((s, r) => s + r.revenue, 0);
  return (
    <ul className="space-y-2.5">
      {list.map((r) => (
        <li key={r.code} className="grid grid-cols-[minmax(90px,150px)_1fr_auto] items-center gap-3 text-[13px]">
          <span className={r.code === "··" ? "text-ink-3" : "text-ink"}>{r.name}</span>
          <span className="relative h-[14px]" title={`${r.name}: $${Math.round(r.revenue).toLocaleString("en-US")} · ${r.active.toLocaleString("en-US")} subscribers`}>
            <span
              className="absolute inset-y-0 left-0 rounded-r-[4px]"
              style={{ width: `${Math.max(1, (r.revenue / max) * 100)}%`, background: r.code === "··" ? "var(--ink-3)" : "var(--series-1)" }}
            />
          </span>
          <span className="w-[120px] text-right tabular text-ink-2">
            <span className="text-ink">${(r.revenue / 1000).toFixed(1)}k</span> · {((r.revenue / total) * 100).toFixed(0)}%
          </span>
        </li>
      ))}
    </ul>
  );
}

function monthName(ym: string) {
  return new Date(ym + "-01T00:00:00Z").toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
}

export default withWarehouse(Overview);
