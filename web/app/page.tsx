import { withWarehouse } from "@/components/NotConnected";
import Link from "next/link";
import { D, T } from "@/components/i18n/Lang";
import { ArrowDownRight, ArrowUpRight, ArrowRight, AlertOctagon, AlertTriangle, Eye, Moon as MoonIcon, Info, Plug, Sparkles } from "lucide-react";
import { getAudienceKpis, SQL as AUD_SQL } from "@/lib/audience";
import { getMrrByPlan, SQL as FIN_SQL } from "@/lib/finance";
import { ArabMap, Gauge, MAP_RAMP, MiniBars, Ring } from "@/components/overview/Widgets";
import { getAsOf, getCountryRevenue, getDaily, getStories, SQL, type Story } from "@/lib/queries";
import { computeKpis, trendSeries, KPI_CONCEPTS, KPI_SQL, TREND_WINDOW_SQL, type Kpi } from "@/lib/kpi";
import { SqlButton } from "@/components/SqlButton";
import type { SqlDoc } from "@/components/concepts";
import { TrendChart } from "@/components/charts/TrendChart";
import { Moon } from "@/components/Moon";

async function Overview() {
  const [rows, asOf, stories, countries, aud, plans] = await Promise.all([
    getDaily(), getAsOf(), getStories(), getCountryRevenue(), getAudienceKpis(), getMrrByPlan(),
  ]);
  const kpis = computeKpis(rows);
  const K = Object.fromEntries(kpis.map((k) => [k.id, k])) as Record<string, Kpi>;
  const { points, ramadan } = trendSeries(rows);
  const last = rows[rows.length - 1];
  const yearAgo = rows[rows.length - 366];
  const growth = last.active / yearAgo.active - 1;
  const hijriDay = parseInt(asOf.hijri, 10);

  // plan mix at the last month end (a stock: read one month, never add months)
  const lastPlan = plans[plans.length - 1];
  const planTotal = Object.values(lastPlan.subs).reduce((a, b) => a + b, 0);
  const planRows = (["PREMIUM", "STANDARD", "BASIC", "MOBILE"] as const).map((p, i) => ({
    p, n: lastPlan.subs[p] ?? 0, share: (lastPlan.subs[p] ?? 0) / planTotal, mrr: lastPlan[p], color: PLAN_COLOR[i],
  }));
  const paidUp = (planRows[0].n + planRows[1].n) / planTotal;

  const revTotal = countries.rows.reduce((s, r) => s + r.revenue, 0);
  const shares = Object.fromEntries(countries.rows.map((r) => [r.code, r.revenue / revTotal]));
  const top = countries.rows[0];

  const errors = K.errors, payfail = K.payfail;
  const errRate = parseFloat(errors.value) / 100;
  const failRate = parseFloat(payfail.value) / 100;

  return (
    <div className="space-y-6">
      {/* header */}
      <header className="rise flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5 text-[13px] text-ink-2">
            <Moon hijriDay={hijriDay} size={22} />
            <span><D date={asOf.date} opts={{ weekday: "long", day: "numeric", month: "long", year: "numeric" }} /> <span className="text-ink-3">·</span> <Hijri s={asOf.hijri} /></span>
          </div>
          <h1 className="mt-3 text-[30px] font-semibold leading-[1.1] tracking-[-0.02em] sm:text-[38px]"><T>Dashboard</T></h1>
          <p className="mt-2 max-w-xl text-[14.5px] leading-relaxed text-ink-2">
            <T v={{ n: <span className="font-semibold text-ink tabular">{last.active.toLocaleString("en-US")}</span>,
              g: <span className={`font-medium ${growth >= 0 ? "text-amber" : "text-critical"}`}><T v={{ p: Math.abs(growth * 100).toFixed(0) }}>{growth >= 0 ? "up {p}%" : "down {p}%"}</T></span> }}>
              {"Sahra ends the night with {n} subscribers, {g} on a year ago."}
            </T>
          </p>
        </div>
        <div className="flex gap-2">
          <Link href="/connect" className="card lift flex items-center gap-2 rounded-full! px-4 py-2.5 text-[13.5px] font-medium">
            <Plug size={15} aria-hidden /> <T>Connect your AI</T>
          </Link>
          <Link href="/ask" className="lift flex items-center gap-2 rounded-full bg-side px-4 py-2.5 text-[13.5px] font-medium text-white shadow-[0_10px_24px_-10px_rgba(6,40,34,0.6)] hover:bg-side-2">
            <Sparkles size={15} className="text-accent" aria-hidden /> <T>Ask Sahra</T>
          </Link>
        </div>
      </header>

      {/* headline numbers */}
      <section aria-label="Key numbers" className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {(["active", "mrr", "watch", "churn"] as const).map((id, i) => (
          <KpiTile key={id} k={K[id]} i={i} hero={i === 0} />
        ))}
      </section>

      {/* middle row: gauge, plan mix, map */}
      <section className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-12">
        <div className="card rise flex flex-col items-center p-5 text-center xl:col-span-3" style={{ animationDelay: "140ms" }}>
          <h2 className="text-[14.5px] font-semibold"><T>Completion rate</T></h2>
          <p className="mt-0.5 text-[12px] text-ink-3"><T>Sessions watched to the end · 30 days</T></p>
          <div className="mt-4 text-[48px] font-semibold leading-none tracking-[-0.02em] tabular">
            {(aud.completion30 * 100).toFixed(0)}<span className="text-[26px] font-normal text-ink-3">%</span>
          </div>
          <div className="mt-3"><Gauge value={aud.completion30} size={190} /></div>
          <p className="mt-1 text-[12px] text-ink-2">
            {delta(aud.completion30 - aud.completionPrev, true)} <T>vs the 30 days before</T>
          </p>
          <SqlButton doc={{
            title: "Completion rate",
            concepts: ["mview", "nonAdditive"],
            queries: [{ label: "Weighted by sessions, because a rate cannot be averaged across days", sql: AUD_SQL.kpis }],
            note: "completion_rate is non-additive: the 30-day value is sum(rate × sessions) ÷ sum(sessions), never avg(rate).",
          }} />
        </div>

        <div className="card rise flex flex-col p-5 xl:col-span-3" style={{ animationDelay: "180ms" }}>
          <h2 className="text-center text-[14.5px] font-semibold"><T>Premium and Standard</T></h2>
          <p className="mt-0.5 text-center text-[12px] text-ink-3"><T>Share of subscribers on the two top plans</T></p>
          <div className="mt-4 text-center text-[48px] font-semibold leading-none tracking-[-0.02em] tabular">
            {(paidUp * 100).toFixed(0)}<span className="text-[26px] font-normal text-ink-3">%</span>
          </div>
          <ul className="mt-5 space-y-2.5">
            {planRows.map((r) => (
              <li key={r.p} className="flex items-center gap-2.5 text-[13px]">
                <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: r.color }} />
                <span className="flex-1 capitalize">{r.p.toLowerCase()}</span>
                <span className="tabular text-ink-2">{r.n.toLocaleString("en-US")}</span>
                <span className="w-10 text-right font-medium tabular">{(r.share * 100).toFixed(0)}%</span>
              </li>
            ))}
          </ul>
          <Link href="/finance" className="mt-5 rounded-xl border border-ink/15 bg-white/50 py-2 text-center text-[13px] font-medium hover:bg-white">
            <T>View finance</T>
          </Link>
          <SqlButton doc={{
            title: "Plan mix",
            concepts: ["mview", "semiAdditive", "slice"],
            queries: [{ label: "Subscribers and MRR per plan at each month end", sql: FIN_SQL.mrrByPlan }],
            note: `Subscribers are a stock: the card reads the last month (${monthName(lastPlan.m)}) and never adds months together.`,
          }} />
        </div>

        <div className="card rise flex flex-col p-5 md:col-span-2 xl:col-span-6" style={{ animationDelay: "220ms" }}>
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="text-[14.5px] font-semibold"><T>Where the money comes from</T></h2>
              <p className="mt-0.5 text-[12px] text-ink-3"><T v={{ m: <D date={countries.month} opts={{ month: "long", year: "numeric" }} />, t: `$${(revTotal / 1000).toFixed(1)}k` }}>{"Revenue collected in {m} · {t} in total"}</T></p>
            </div>
            <Link href="/map" className="flex items-center gap-1 text-[12.5px] font-medium text-amber hover:underline">
              3D map <ArrowUpRight size={14} />
            </Link>
          </div>
          <div className="mt-3 grid flex-1 grid-cols-1 items-center gap-3 sm:grid-cols-[minmax(130px,170px)_1fr]">
            <ul className="space-y-2">
              {countries.rows.slice(0, 6).map((r) => (
                <li key={r.code} className="flex items-center gap-2 text-[12.5px]">
                  <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: MAP_RAMP[Math.min(5, Math.floor(Math.sqrt(shares[r.code] / shares[top.code]) * 6))] }} />
                  <span className="flex-1 truncate">{r.name}</span>
                  <span className="font-medium tabular">{(shares[r.code] * 100).toFixed(0)}%</span>
                </li>
              ))}
            </ul>
            <ArabMap values={shares} highlight={top.code} label={(c) => `${((shares[c] ?? 0) * 100).toFixed(1)}% · $${(((shares[c] ?? 0) * revTotal) / 1000).toFixed(1)}k`} />
          </div>
          <SqlButton doc={{
            title: "Where the money comes from",
            concepts: ["mview", "drillAcross", "slice", "semiAdditive"],
            queries: [
              { label: "1 · The last complete month", sql: SQL.lastFullMonth },
              { label: "2 · Revenue and month-end subscribers per country", sql: SQL.countryRevenue },
            ],
            note: "mv_country_month is a drill-across: payments, viewing and subscriptions are each aggregated to month × country, then joined.",
          }} />
        </div>
      </section>

      {/* health pills and the call to action */}
      <section className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <div className="flex flex-col gap-4">
          <HealthPill dark k={errors} ring={errRate / 0.03} ringLabel={errors.value} title="Playback error rate"
            body="Failed sessions out of all sessions · 30 days" href="/operations" />
          <HealthPill k={payfail} ring={failRate / 0.15} ringLabel={payfail.value} title="Payment failure rate"
            body="Failed out of attempted payments · 30 days" href="/finance" />
        </div>

        <Link href="/ask" className="glass-vivid rise lift group flex min-h-[220px] flex-col overflow-hidden rounded-[28px] p-6" style={{ animationDelay: "300ms" }}>
          <span aria-hidden className="pointer-events-none absolute -right-6 -top-10 select-none text-[220px] font-semibold leading-none text-white/12">س</span>
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-2 text-[14px] font-medium"><Sparkles size={16} aria-hidden /> <T>Ask Sahra</T></span>
            <ArrowUpRight size={20} className="transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" aria-hidden />
          </div>
          <p className="mt-auto max-w-sm text-[26px] font-semibold leading-[1.15] tracking-[-0.01em] sm:text-[30px]">
            <T>Ask the warehouse anything, in Arabic or English.</T>
          </p>
          <div className="mt-4 flex flex-wrap gap-2 text-[12px]">
            <span className="glass-chip rounded-full px-3 py-1"><T>2.4 M sessions</T></span>
            <span className="glass-chip rounded-full px-3 py-1"><T>22 countries</T></span>
            <span className="glass-chip rounded-full px-3 py-1"><T>SQL you can read</T></span>
          </div>
        </Link>
      </section>

      {/* trend */}
      <section className="card rise p-5 sm:p-6" style={{ animationDelay: "340ms" }}>
        <div className="mb-4">
          <h2 className="text-[16px] font-semibold"><T>Three years of nights</T></h2>
          <p className="mt-1 text-[13px] text-ink-2"><T>Each Ramadan lifts the curve. Watch what happens right after it ends.</T></p>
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
        <div className="mb-4">
          <h2 className="text-[16px] font-semibold"><T>What the data is telling us</T></h2>
          <p className="mt-1 text-[13px] text-ink-2"><T>Six findings from the warehouse, each one computed live and linked to its evidence.</T></p>
        </div>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {stories.map((s, i) => (
            <StoryCard key={s.id} s={s} i={i} />
          ))}
        </div>
      </section>
    </div>
  );
}

const PLAN_COLOR = ["var(--series-1)", "var(--series-2)", "var(--series-3)", "var(--series-4)"];

function delta(x: number, upIsGood: boolean) {
  const good = (x > 0) === upIsGood;
  return (
    <span className={`font-medium tabular ${Math.abs(x) < 0.0005 ? "text-ink-2" : good ? "text-good" : "text-critical"}`}>
      {x >= 0 ? "+" : "−"}{Math.abs(x * 100).toFixed(1)} <T>pts</T>
    </span>
  );
}

function HealthPill({ k, dark = false, ring, ringLabel, title, body, href }: { k: Kpi; dark?: boolean; ring: number; ringLabel: string; title: string; body: string; href: string }) {
  const flat = k.delta === null || Math.abs(k.delta) < 0.0005;
  const good = flat ? null : (k.delta! > 0) === k.upIsGood;
  return (
    <div className={`${dark ? "glass-dark" : "card"} rise flex items-center gap-4 rounded-full! py-3 pb-3! pl-3 pr-14 sm:pr-16`}>
      <Ring value={ring} label={ringLabel.replace("%", "")} color={dark ? "var(--hot)" : "var(--accent)"} track={dark ? "rgba(255,255,255,0.14)" : "rgba(11,43,38,0.08)"} text={dark ? "#fff" : "var(--ink)"} />
      <Link href={href} className="min-w-0 flex-1">
        <p className="text-[15px] font-semibold"><T>{title}</T> <span className="font-normal tabular">{k.value}</span></p>
        <p className={`mt-0.5 text-[12.5px] ${dark ? "text-side-ink-2" : "text-ink-2"}`}>
          <T>{body}</T> ·{" "}
          <span className={good === null ? "" : good ? (dark ? "text-accent" : "text-good") : dark ? "text-[#ff9b7a]" : "text-critical"}>
            <Pts s={k.deltaText} /> <T>{good === null ? "flat" : good ? "better" : "worse"}</T>
          </span>
        </p>
      </Link>
      <SqlButton tone={dark ? "dark" : "light"} doc={{
        title: k.label,
        concepts: ["mview", KPI_CONCEPTS[k.id]],
        queries: [{ label: "The same number in one statement", sql: KPI_SQL[k.id] }],
        note: "A rate is recomputed from its additive parts (failed ÷ total) over the whole window.",
      }} />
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

function KpiTile({ k, i, hero }: { k: Kpi; i: number; hero: boolean }) {
  // under 0.5% (or 0.05 pts) of change reads as flat, not as better or worse
  const flat = k.delta === null || Math.abs(k.delta) < (k.deltaText.includes("pts") ? 0.0005 : 0.005);
  const good = flat ? null : (k.delta! > 0) === k.upIsGood;
  const Arrow = flat ? ArrowRight : k.delta! > 0 ? ArrowUpRight : ArrowDownRight;
  const barColor = hero ? "#ffffff" : good === false ? "var(--hot)" : "var(--accent)";
  return (
    <div className={`${hero ? "glass-vivid" : "card"} rise lift flex flex-col rounded-[24px] p-5`} style={{ animationDelay: `${i * 45}ms` }}>
      <div className={`text-[13px] ${hero ? "text-white/85" : "text-ink-2"}`}><T>{k.label}</T></div>
      <div className="mt-2 flex items-end justify-between gap-3">
        <div className="text-[30px] font-semibold leading-none tracking-[-0.02em] tabular">{k.value}</div>
        <MiniBars values={k.spark} color={barColor} muted={hero ? "rgba(255,255,255,0.3)" : undefined} />
      </div>
      <div className="mt-3 flex items-center gap-1.5 whitespace-nowrap text-[12.5px]">
        <span className={`flex items-center gap-0.5 rounded-full px-2 py-0.5 font-medium tabular ${
          hero ? "bg-white/20 text-white" : good === null ? "bg-ink/5 text-ink-2" : good ? "bg-accent-soft text-good" : "bg-[#ffe4da] text-critical"}`}>
          <Arrow size={13} strokeWidth={2.4} aria-hidden />
          <Pts s={k.deltaText} />
        </span>
        <span className={hero ? "text-white/75" : "text-ink-3"}><T>vs prior 30 days</T></span>
      </div>
      <p className={`mt-3 text-[11.5px] leading-snug ${hero ? "text-white/70" : "text-ink-3"}`}><T>{k.note}</T></p>
      <SqlButton tone={hero ? "dark" : "light"} doc={{
        title: k.label,
        concepts: ["mview", KPI_CONCEPTS[k.id]],
        queries: [{ label: "The same number in one statement", sql: KPI_SQL[k.id] }, { label: "What the page reads (all KPIs come from this one query)", sql: SQL.daily }],
        note: "The comparison is the same calculation on the 30 days before; the bars are the last 8 weeks.",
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
    <div className="card rise lift group flex flex-col p-5" style={{ animationDelay: `${120 + i * 40}ms` }}>
      <div className="flex items-center gap-2 text-[12px]">
        <span className="flex items-center gap-1 font-medium" style={{ color: t.color }}>
          <Icon size={14} strokeWidth={2} aria-hidden /> <T>{t.label}</T>
        </span>
        <span className="text-ink-3">· <T>{s.kicker}</T>{s.date && <> · <D date={s.date} opts={{ day: "numeric", month: "short", year: "numeric" }} /></>}</span>
      </div>
      <h3 className="mt-3 text-[17px] font-medium leading-snug"><T v={s.v}>{s.title}</T></h3>
      <div className="mt-4 flex items-baseline gap-2">
        <span className="text-[32px] font-medium leading-none tracking-[-0.01em] tabular">{s.figure}</span>
        <span className="text-[12.5px] text-ink-2"><T v={s.v}>{s.figureLabel}</T></span>
      </div>
      <p className="mt-3 text-[13.5px] leading-relaxed text-ink-2"><T v={s.v}>{s.body}</T></p>
      <Link href={s.href} className="mt-auto flex w-fit items-center gap-1 pt-4 text-[13px] text-amber hover:underline">
        <T>See the evidence</T> <ArrowRight size={14} className="rtl:rotate-180" />
      </Link>
      <SqlButton doc={{ title: s.title.replace(/\{(\w+)\}/g, (_, k) => String(s.v[k] ?? "")), ...STORY_SQL[s.id] }} />
    </div>
  );
}

/** "20 Jumada al-Akhirah 1448" from dim_date, with the month name in the reader's language */
function Hijri({ s }: { s: string }) {
  const parts = s.split(" ");
  const day = parts[0], year = parts[parts.length - 1], month = parts.slice(1, -1).join(" ");
  return <>{day} <T>{month}</T> {year}</>;
}

function monthName(ym: string) {
  return new Date(ym + "-01T00:00:00Z").toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
}

export default withWarehouse(Overview);

/** "+0.02 pts" with the unit in the reader's language */
function Pts({ s }: { s: string }) {
  return s.endsWith(" pts") ? <>{s.slice(0, -4)} <T>pts</T></> : <>{s}</>;
}
