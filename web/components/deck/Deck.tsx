"use client";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { ScrollToPlugin } from "gsap/ScrollToPlugin";
import { DrawSVGPlugin } from "gsap/DrawSVGPlugin";
import { ACTS, STEPS, TEAM } from "./steps";
import { buildLayouts, N, type P } from "./layouts";
import {
  CONST_LINKS, CORAL, DIM_POS, DRAWER, FACT_POS, GOLD, GREEN, H, HOUR_X, MAP, MIST, PIPE, PIPE_X, SOURCE_COLORS, SOURCES, W, WEEK_X,
} from "./geometry";

gsap.registerPlugin(ScrollTrigger, ScrollToPlugin, DrawSVGPlugin);

export type DeckData = {
  asOf: string; subscribers: number; mrr: number; sessions: number; staging: number; warehouseRows: number;
  facts: { name: string; rows: number }[]; dims: { name: string; rows: number }[];
  marts: number; mvRows: number; partitions: number; rejected: number; reasons: { reason: string; n: number }[];
  spellingCount: number; dzSpellings: string[]; commaAmounts: number; messyCities: number;
  weeks: { d: string; s: number; r: boolean }[];
  hours: { h: number; ram: number; normal: number }[];
  eid: { off: number; churn: number; ramadan: boolean }[]; eidYear: number;
  stories: Record<string, { figure: string; v: Record<string, string | number>; date: string | null }>;
  shapes: { code: string | null; d: string; cx: number; cy: number }[]; mapW: number; mapH: number;
};

const LAST = STEPS.length - 1;
const fmt = (n: number) => Math.round(n).toLocaleString("en-US");
const millions = (n: number) => `${(n / 1e6).toFixed(1)}M`;

/** A scene layer: visible from step `from` to step `to` (inclusive). Children with `rise` come in one after another. */
function S({ from, to = from, className = "", children }: { from: number; to?: number; className?: string; children: React.ReactNode }) {
  return <div data-from={from} data-to={to} className={`absolute ${className}`}>{children}</div>;
}
function G({ from, to = from, children, className }: { from: number; to?: number; children: React.ReactNode; className?: string }) {
  return <g data-from={from} data-to={to} className={className}>{children}</g>;
}
/** A number that counts up when its scene arrives. */
function Num({ v, f = "int" }: { v: number; f?: "int" | "m" | "x" }) {
  const text = f === "m" ? millions(v) : f === "x" ? `×${v.toFixed(1)}` : fmt(v);
  return <span data-count={v} data-fmt={f} className="tabular-nums">{text}</span>;
}
function Term({ children }: { children: React.ReactNode }) {
  return (
    <span className="rise inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/[0.06] px-4 py-1.5 text-[17px] text-[#b9d4cc]">
      <span className="text-[#f5b82e]">In the textbook</span> {children}
    </span>
  );
}
function Kicker({ children }: { children: React.ReactNode }) {
  return <p className="rise mb-4 font-mono text-[18px] text-[#4ade80]">{children}</p>;
}

export function Deck({ data }: { data: DeckData }) {
  const stageRef = useRef<HTMLDivElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.5);
  const [step, setStep] = useState(0);
  const [notes, setNotes] = useState(false);
  const stRef = useRef<ScrollTrigger | null>(null);

  const st = data.stories;
  const ram = st.ramadan, eid = st.eid, out = st.outage, car = st.carrier, tv = st.tv, zom = st.zombie;

  // the stage is a 1600×900 canvas scaled to the screen, so the projector shows exactly what we designed
  useLayoutEffect(() => {
    const fit = () => setScale(Math.min(window.innerWidth / W, window.innerHeight / H));
    fit();
    window.addEventListener("resize", fit);
    const html = document.documentElement;
    const prev = { dir: html.dir, lang: html.lang };
    html.dir = "ltr"; html.lang = "en"; html.classList.add("deck-mode");
    return () => { window.removeEventListener("resize", fit); html.dir = prev.dir; html.lang = prev.lang; html.classList.remove("deck-mode"); };
  }, []);

  useEffect(() => {
    const root = rootRef.current!;
    const layouts = buildLayouts(data);
    const dots = Array.from(root.querySelectorAll<SVGCircleElement>("circle.p"));
    const ctx = gsap.context(() => {
      const tl = gsap.timeline({ paused: true, defaults: { ease: "power2.inOut" } });
      STEPS.forEach((_, i) => tl.addLabel(`s${i}`, i));

      // the particles: the same 160 dots travel through every scene (stars, markets, rows, a schema, a chart, the logo)
      const set = (p: P) => ({ attr: { cx: p.x, cy: p.y, r: p.r }, fill: p.c, opacity: p.o });
      dots.forEach((d, i) => gsap.set(d, set(layouts[0][i])));
      for (let k = 1; k <= LAST; k++) {
        dots.forEach((d, i) => tl.to(d, { ...set(layouts[k][i]), duration: 0.8 }, k - 0.92 + (i % 40) * 0.002));
      }

      // the scene layers
      root.querySelectorAll<HTMLElement>("[data-from]").forEach((el) => {
        const a = Number(el.dataset.from), b = Number(el.dataset.to);
        const rise = el.querySelectorAll(".rise");
        if (a > 0) {
          tl.fromTo(el, { autoAlpha: 0, y: 26 }, { autoAlpha: 1, y: 0, duration: 0.45, ease: "power2.out" }, a - 0.5);
          if (rise.length) tl.fromTo(rise, { autoAlpha: 0, y: 22 }, { autoAlpha: 1, y: 0, duration: 0.32, stagger: { amount: Math.min(0.12, 0.05 * (rise.length - 1)) }, ease: "power2.out" }, a - 0.48);
        } else gsap.set(el, { autoAlpha: 1 });
        if (b < LAST) tl.to(el, { autoAlpha: 0, y: -18, duration: 0.32, ease: "power2.in" }, b + 0.06);

        el.querySelectorAll<HTMLElement>("[data-count]").forEach((c) => {
          const target = Number(c.dataset.count), f = c.dataset.fmt;
          const show = (v: number) => (c.textContent = f === "m" ? millions(v) : f === "x" ? `×${v.toFixed(1)}` : fmt(v));
          const o = { v: 0 };
          if (a > 0) { show(0); tl.to(o, { v: target, duration: 0.42, ease: "power1.out", onUpdate: () => show(o.v) }, a - 0.46); }
        });
        const lines = el.querySelectorAll(".draw");
        if (lines.length) tl.fromTo(lines, { drawSVG: "0%" }, { drawSVG: "100%", duration: 0.32, stagger: { amount: 0.12 }, ease: "power1.inOut" }, Math.max(0, a - 0.48));
        const bars = el.querySelectorAll(".grow");
        if (bars.length) tl.fromTo(bars, { scaleY: 0, transformOrigin: "50% 100%" }, { scaleY: 1, transformOrigin: "50% 100%", duration: 0.3, stagger: { amount: 0.14 }, ease: "power2.out" }, Math.max(0, a - 0.48));
      });
      tl.set({}, {}, LAST); // the timeline ends exactly on the last scene

      stRef.current = ScrollTrigger.create({
        trigger: "#deck-track", start: "top top", end: "bottom bottom", animation: tl, scrub: 0.6,
        onUpdate: (self) => setStep(Math.round(self.progress * LAST)),
      });
    }, root);
    return () => { ctx.revert(); stRef.current = null; };
  }, [data]);

  // clicker, keyboard and space bar: one press, one scene. The wheel settles on the nearest scene when it stops.
  useEffect(() => {
    let target = -1; // the scene a key press is travelling to, or -1 when idle
    const go = (i: number) => {
      const t = stRef.current; if (!t) return;
      const k = Math.max(0, Math.min(LAST, i));
      target = k;
      gsap.to(window, {
        scrollTo: t.start + ((t.end - t.start) * k) / LAST, duration: 1.1, ease: "power2.inOut", overwrite: true,
        onComplete: () => { target = -1; }, onInterrupt: () => { target = -1; },
      });
    };
    const now = () => (target >= 0 ? target : Math.round((stRef.current?.progress ?? 0) * LAST));
    const settle = () => {
      const t = stRef.current; if (!t || target >= 0) return;
      const exact = t.progress * LAST;
      if (Math.abs(exact - Math.round(exact)) > 0.004) go(Math.round(exact));
    };
    ScrollTrigger.addEventListener("scrollEnd", settle);
    const key = (e: KeyboardEvent) => {
      if (["ArrowRight", "ArrowDown", "PageDown", " ", "Enter"].includes(e.key)) { e.preventDefault(); go(now() + 1); }
      else if (["ArrowLeft", "ArrowUp", "PageUp", "Backspace"].includes(e.key)) { e.preventDefault(); go(now() - 1); }
      else if (e.key === "Home") { e.preventDefault(); go(0); }
      else if (e.key === "End") { e.preventDefault(); go(LAST); }
      else if (e.key.toLowerCase() === "n") setNotes((x) => !x);
      else if (e.key.toLowerCase() === "f") { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen(); }
    };
    window.addEventListener("keydown", key);
    return () => { window.removeEventListener("keydown", key); ScrollTrigger.removeEventListener("scrollEnd", settle); };
  }, []);

  const cur = STEPS[step], act = ACTS[cur.act];
  const facts = Object.fromEntries(data.facts.map((f) => [f.name, f.rows]));
  const reasons = data.reasons.slice(0, 3);

  // charts drawn in stage coordinates
  const maxEid = Math.max(...data.eid.map((e) => e.churn), 1);
  const eidW = 1280 / Math.max(1, data.eid.length);
  const hx = HOUR_X;
  const yearLabels = ramadanLabels(data.weeks);

  return (
    <div ref={rootRef} dir="ltr" lang="en" className="deck" style={{ fontFamily: "var(--font-outfit), system-ui, sans-serif" }}>
      <div id="deck-track" style={{ height: `${STEPS.length * 100}vh` }} aria-hidden />

      <div className="fixed inset-0 overflow-hidden bg-[#041a17]">
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_72%_18%,#0f4a41_0%,#072b26_42%,#041a17_100%)]" />
        <div ref={stageRef} className="absolute left-1/2 top-1/2 text-white" style={{ width: W, height: H, transform: `translate(-50%, -50%) scale(${scale})` }}>

          {/* ───────────── drawings behind the particles ───────────── */}
          <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} className="absolute inset-0 overflow-visible">
            {/* the Arab world, for the market and the outage */}
            <G from={2} to={2}>
              <MapShapes data={data} />
            </G>
            <G from={14} to={14}>
              <MapShapes data={data} dim />
            </G>

            {/* the filter line of the ETL */}
            <G from={5}>
              <line className="draw" x1={800} y1={200} x2={800} y2={700} stroke={GREEN} strokeWidth={3} strokeLinecap="round" />
              <line x1={800} y1={200} x2={800} y2={700} stroke={GREEN} strokeWidth={22} opacity={0.12} />
              <rect x={670} y={745} width={260} height={110} rx={18} fill="none" stroke={CORAL} strokeOpacity={0.6} strokeDasharray="6 6" />
            </G>

            {/* the pipeline arrows */}
            <G from={6}>
              {[0, 1, 2, 3, 4].map((i) => (
                <path key={i} className="draw" d={`M${PIPE_X(i) + 222} 530 L${PIPE_X(i + 1) - 6} 530`} stroke={GOLD} strokeWidth={2.5} markerEnd="url(#arrow)" />
              ))}
            </G>

            {/* the constellation: lines from facts to the dimensions they share */}
            <G from={7}>
              {CONST_LINKS.map(([f, d], i) => {
                const a = FACT_POS[f], b = DIM_POS[d];
                return <line key={i} className="draw" x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="#ffffff" strokeOpacity={0.22} strokeWidth={1.5} />;
              })}
              {Object.entries(DIM_POS).map(([d, p]) => (
                <g key={d}>
                  <circle cx={p.x} cy={p.y} r={30} fill="#0b3b34" stroke={MIST} strokeOpacity={0.5} />
                  <text x={p.x} y={p.y + 52} textAnchor="middle" fontSize={17} fill={MIST}>{d.replace("_", " ")}</text>
                </g>
              ))}
            </G>

            {/* everything a query would read without a prepared answer */}
            <G from={8}>
              {Array.from({ length: 22 * 14 }, (_, i) => (
                <rect key={i} x={130 + (i % 22) * 26} y={300 + Math.floor(i / 22) * 26} width={18} height={18} rx={4} fill="#ffffff" opacity={0.08} />
              ))}
            </G>

            {/* the drawers: one per month */}
            <G from={9}>
              {Array.from({ length: data.partitions || 44 }, (_, i) => {
                const lit = i === (data.partitions || 44) - 9, r = DRAWER(i);
                return (
                  <g key={i}>
                    <rect x={r.x} y={r.y} width={r.w} height={r.h} rx={10}
                      fill={lit ? "rgba(74,222,128,0.14)" : "rgba(255,255,255,0.04)"} stroke={lit ? GREEN : "rgba(255,255,255,0.16)"} strokeWidth={lit ? 2.5 : 1} />
                    <rect x={r.x + 38} y={r.y + 12} width={24} height={5} rx={2.5} fill={lit ? GREEN : "rgba(255,255,255,0.25)"} />
                  </g>
                );
              })}
            </G>

            {/* weekly viewing, three Ramadans */}
            <G from={11}>
              <line x1={120} y1={812} x2={1480} y2={812} stroke="#ffffff" strokeOpacity={0.2} />
              {yearLabels.map((l) => (
                <text key={l.label} x={WEEK_X(l.t)} y={300} textAnchor="middle" fontSize={20} fill={GOLD}>{l.label}</text>
              ))}
            </G>

            {/* sessions per hour */}
            <G from={12}>
              <line x1={200} y1={812} x2={1400} y2={812} stroke="#ffffff" strokeOpacity={0.2} />
              {[0, 3, 6, 9, 12, 15, 18, 21].map((h) => (
                <text key={h} x={hx(h)} y={846} textAnchor="middle" fontSize={17} fill={MIST}>{String(h).padStart(2, "0")}:00</text>
              ))}
              <rect x={hx(17.6)} y={330} width={hx(19.4) - hx(17.6)} height={482} fill={CORAL} opacity={0.1} />
              <text x={hx(18.5)} y={318} textAnchor="middle" fontSize={20} fill={CORAL}>Iftar</text>
              <rect x={hx(20.6)} y={330} width={hx(23) - hx(20.6)} height={482} fill={GOLD} opacity={0.1} />
              <text x={hx(21.8)} y={318} textAnchor="middle" fontSize={20} fill={GOLD}>After Taraweeh</text>
            </G>

            {/* cancellations around Eid */}
            <G from={13}>
              <line x1={160} y1={800} x2={1440} y2={800} stroke="#ffffff" strokeOpacity={0.2} />
              {data.eid.map((e, i) => {
                const h = (e.churn / maxEid) * 400;
                const after = e.off >= 0 && e.off <= 6;
                return <rect key={e.off} className="grow" x={160 + i * eidW + 2} y={800 - h} width={eidW - 4} height={h} rx={3}
                  fill={after ? CORAL : e.ramadan ? GOLD : MIST} opacity={after ? 1 : e.ramadan ? 0.75 : 0.35} />;
              })}
              {(() => { const i = data.eid.findIndex((e) => e.off === 0); return i < 0 ? null : (
                <g>
                  <line x1={160 + i * eidW} y1={360} x2={160 + i * eidW} y2={800} stroke={CORAL} strokeDasharray="5 6" />
                  <text x={160 + i * eidW + 10} y={378} fontSize={20} fill={CORAL}>Eid al-Fitr</text>
                </g>
              ); })()}
              {(() => { const i = data.eid.findIndex((e) => e.ramadan); return i < 0 ? null : (
                <text x={160 + i * eidW} y={838} fontSize={18} fill={GOLD}>Last days of Ramadan</text>
              ); })()}
            </G>

            <defs>
              <marker id="arrow" viewBox="0 0 10 10" refX={8} refY={5} markerWidth={7} markerHeight={7} orient="auto-start-reverse">
                <path d="M0 0 L10 5 L0 10 z" fill={GOLD} />
              </marker>
              <radialGradient id="glow"><stop offset="0%" stopColor="#fff" stopOpacity={0.9} /><stop offset="100%" stopColor="#fff" stopOpacity={0} /></radialGradient>
            </defs>
          </svg>

          {/* ───────────── the particles ───────────── */}
          <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} className="pointer-events-none absolute inset-0">
            {Array.from({ length: N }, (_, i) => <circle key={i} className="p" cx={-20} cy={-20} r={2} fill="#fff" />)}
          </svg>

          {/* ───────────── Act I · the call ───────────── */}
          <S from={0} className="inset-0">
            <img src="/brand/sahra-horizontal-reversed.svg" alt="Sahra" className="absolute left-[110px] top-[90px] h-[46px]" />
            <div className="absolute left-[110px] top-[250px] max-w-[1000px]">
              <Kicker>USTHB · Master 1 · Data Warehouse &amp; OLAP</Kicker>
              <h1 className="rise text-[128px] font-medium leading-[0.95] tracking-[-0.035em]">The Sahra case</h1>
              <p className="rise mt-8 max-w-[820px] text-[32px] leading-snug text-[#b9d4cc]">
                A streaming company asked us why its numbers never agreed. This is what we built, and what the data told us.
              </p>
            </div>
            <div className="absolute bottom-[96px] left-[110px] right-[110px] flex items-end justify-between">
              <div className="rise flex gap-10 text-[20px]">
                {TEAM.map((t) => <span key={t.name} className="text-white/90">{t.name}</span>)}
              </div>
              <span className="rise text-[18px] text-white/50">Press → to begin</span>
            </div>
            <Crescent className="absolute right-[160px] top-[110px]" />
          </S>

          <S from={1} className="inset-0">
            <div className="absolute left-[110px] top-[130px] w-[640px]">
              <Kicker>Sunday, 21:40</Kicker>
              <h2 className="rise text-[72px] font-medium leading-[1.02] tracking-[-0.03em]">It started with a message.</h2>
              <p className="rise mt-6 text-[26px] leading-snug text-[#b9d4cc]">
                Sahra is fictional. Its problem is not: most companies have the data. What they lack is one version of the truth.
              </p>
            </div>
            <div className="absolute right-[110px] top-[120px] w-[680px]">
              <div className="rise rounded-[32px] border border-white/12 bg-white/[0.07] p-8 shadow-[0_30px_80px_-30px_rgba(0,0,0,0.6)] backdrop-blur-md">
                <div className="flex items-center gap-3">
                  <span className="grid h-12 w-12 place-items-center rounded-full bg-[#f5b82e]/15"><img src="/brand/sahra-symbol-color.svg" alt="" className="h-8 w-8" /></span>
                  <div><p className="text-[20px] font-medium">Sahra · Head of Strategy</p><p className="text-[16px] text-white/50">to: the data team</p></div>
                </div>
                <p className="mt-6 text-[23px] leading-relaxed text-white/90">
                  We stream films and series to 22 Arab countries. Finance, marketing and operations each have their own numbers, and they never agree. Before the next Ramadan, we need answers we can trust:
                </p>
              </div>
              <div className="mt-5 space-y-3 ps-10">
                {["Why do so many people cancel right after Eid?", "What did the Cairo outage really cost us?", "Which shows are worth what we pay for them?"].map((q) => (
                  <p key={q} className="rise w-fit rounded-[22px] rounded-bl-[6px] bg-[#22c55e] px-6 py-3 text-[22px] font-medium text-[#072b26]">{q}</p>
                ))}
              </div>
            </div>
          </S>

          <S from={2} className="left-[110px] top-[150px] w-[600px]">
            <Kicker>The client</Kicker>
            <h2 className="rise text-[72px] font-medium leading-[1.02] tracking-[-0.03em]">Sahra, in numbers.</h2>
            <dl className="mt-10 space-y-7">
              {[
                { v: <Num v={22} />, l: "markets, from Rabat to Muscat" },
                { v: <Num v={data.subscribers} />, l: "subscribers today" },
                { v: <Num v={data.sessions} f="m" />, l: "viewing sessions recorded" },
                { v: <>3</>, l: "Ramadans of history to compare" },
              ].map((x, i) => (
                <div key={i} className="rise flex items-baseline gap-5">
                  <dt className="min-w-[200px] text-[64px] font-medium leading-none tracking-[-0.02em] text-[#4ade80]">{x.v}</dt>
                  <dd className="text-[24px] text-[#b9d4cc]">{x.l}</dd>
                </div>
              ))}
            </dl>
          </S>

          {/* ───────────── Act II · the mess ───────────── */}
          <S from={3} className="inset-0">
            <div className="absolute left-[110px] top-[90px] max-w-[1100px]">
              <Kicker>Act II · The mess</Kicker>
              <h2 className="rise text-[64px] font-medium leading-[1.02] tracking-[-0.03em]">First, we opened every drawer.</h2>
              <p className="rise mt-4 text-[25px] text-[#b9d4cc]">Six systems, built by six teams, in six formats. Nobody had ever put them side by side.</p>
            </div>
            {SOURCES.map((s, i) => (
              <div key={s.name} className="rise absolute rounded-[26px] border border-white/12 bg-white/[0.05] p-6" style={{ left: s.x, top: s.y, width: 420, height: 240 }}>
                <p className="flex items-center gap-3 text-[26px] font-medium"><span className="h-3 w-3 rounded-full" style={{ background: SOURCE_COLORS[i] }} />{s.name}</p>
                <p className="mt-1 text-[19px] text-[#b9d4cc]">{s.what}</p>
              </div>
            ))}
            <div className="absolute bottom-[34px] left-[110px]"><Term>data sources, copied as-is into a staging area</Term></div>
          </S>

          <S from={4} className="inset-0">
            <div className="absolute left-[110px] top-[90px] w-[760px]">
              <Kicker>What we found inside</Kicker>
              <h2 className="rise text-[64px] font-medium leading-[1.02] tracking-[-0.03em]"><Num v={data.spellingCount} /> ways to write 22 countries.</h2>
              <ul className="mt-10 space-y-5 text-[24px] text-[#b9d4cc]">
                <li className="rise"><b className="font-mono font-normal text-white">12,50</b> instead of <b className="font-mono font-normal text-white">12.50</b> in <Num v={data.commaAmounts} /> payments</li>
                <li className="rise"><b className="font-mono font-normal text-white">&quot;  ALGIERS &quot;</b> instead of <b className="font-mono font-normal text-white">Algiers</b> in <Num v={data.messyCities} /> customer records</li>
                <li className="rise">The same viewing session sent twice</li>
                <li className="rise">A film watched for <b className="font-mono font-normal text-white">−3</b> minutes</li>
              </ul>
              <div className="mt-10"><Term>data quality</Term></div>
            </div>
            <div className="absolute right-[110px] top-[130px] h-[560px] w-[620px]">
              {data.dzSpellings.map((s, i) => {
                const a = (i / Math.max(1, data.dzSpellings.length)) * Math.PI * 2;
                return (
                  <span key={s} className="rise absolute whitespace-nowrap rounded-full border border-white/15 bg-white/[0.06] px-4 py-1.5 text-[22px]"
                    style={{ left: Math.round(290 + Math.cos(a) * 230 - 50), top: Math.round(260 + Math.sin(a) * 210 - 20), transform: `rotate(${((i * 37) % 15) - 7}deg)` }} dir="auto">
                    {s}
                  </span>
                );
              })}
              <span className="rise absolute left-[240px] top-[232px] rounded-full bg-[#22c55e] px-7 py-3 font-mono text-[30px] font-medium text-[#072b26]">DZ</span>
            </div>
          </S>

          <S from={5} className="inset-0">
            <div className="absolute left-[110px] top-[90px] max-w-[1300px]">
              <Kicker>The fix</Kicker>
              <h2 className="rise text-[60px] font-medium leading-[1.04] tracking-[-0.03em]">We built a filter that never throws anything away in silence.</h2>
            </div>
            <div className="absolute left-[110px] top-[330px] w-[520px] space-y-3 text-[22px] text-[#b9d4cc]">
              <p className="rise text-[44px] font-medium text-white"><Num v={data.staging} f="m" /></p>
              <p className="rise">raw rows in, from the staging area</p>
              <p className="rise pt-6 text-[20px]">Each row is typed, cleaned, matched to its country, city, customer and title, or refused.</p>
            </div>
            <p className="rise absolute left-[820px] top-[214px] text-[18px] text-[#4ade80]">ETL, written in PL/pgSQL inside PostgreSQL</p>
            <div className="absolute left-[900px] top-[580px] w-[600px] text-[22px] text-[#b9d4cc]">
              <p className="rise"><b className="text-[44px] font-medium text-white"><Num v={data.warehouseRows} f="m" /></b> clean rows reach the warehouse</p>
            </div>
            <div className="absolute left-[960px] top-[740px] w-[560px]">
              <p className="rise text-[22px]"><b className="text-[#ff8a63]"><Num v={data.rejected} /></b> rows refused, each one kept with its reason:</p>
              <p className="rise mt-1 text-[18px] text-[#b9d4cc]">{reasons.map((r) => `${r.reason} (${fmt(r.n)})`).join(" · ")}</p>
            </div>
            <div className="absolute bottom-[34px] left-[110px]"><Term>ETL: extract, transform, load</Term></div>
          </S>

          {/* ───────────── Act III · the warehouse ───────────── */}
          <S from={6} className="inset-0">
            <div className="absolute left-[70px] top-[90px] max-w-[1300px]">
              <Kicker>Act III · The warehouse</Kicker>
              <h2 className="rise text-[64px] font-medium leading-[1.02] tracking-[-0.03em]">Then we built the house.</h2>
              <p className="rise mt-4 text-[25px] text-[#b9d4cc]">Data moves in one direction only, and every step leaves a trace.</p>
            </div>
            {PIPE.map((p, i) => (
              <div key={p.name} className={`rise absolute rounded-[24px] border p-5 ${i === 3 ? "border-[#4ade80]/60 bg-[#4ade80]/[0.07]" : "border-white/12 bg-white/[0.05]"}`}
                style={{ left: PIPE_X(i), top: 360, width: 222, height: 340 }}>
                <p className="text-[24px] font-medium">{p.name}</p>
                <p className="mt-1 text-[18px] leading-snug text-[#b9d4cc]">{p.what}</p>
              </div>
            ))}
            <div className="absolute bottom-[34px] left-[70px]"><Term>staging → ETL → data warehouse → data marts</Term></div>
          </S>

          <S from={7} className="inset-0">
            <div className="absolute left-[110px] top-[90px] w-[560px]">
              <Kicker>The model</Kicker>
              <h2 className="rise text-[64px] font-medium leading-[1.02] tracking-[-0.03em]">Five facts, ten dimensions.</h2>
              <p className="rise mt-8 text-[23px] leading-relaxed text-[#b9d4cc]"><b className="font-medium text-white">A fact</b> is something that happened: a viewing session, a payment, a server hour, an incident, a day of subscriptions.</p>
              <p className="rise mt-5 text-[23px] leading-relaxed text-[#b9d4cc]"><b className="font-medium text-white">A dimension</b> is how we describe it: when, where, who, what, on which device.</p>
              <p className="rise mt-5 text-[23px] leading-relaxed text-[#b9d4cc]">The facts share their dimensions, so finance and audience finally talk about the same day and the same country.</p>
              <div className="mt-8"><Term>constellation schema</Term></div>
            </div>
            {Object.entries(FACT_POS).map(([f, p]) => (
              <div key={f} className="rise absolute -translate-x-1/2 text-center" style={{ left: p.x, top: p.y + p.r + 10 }}>
                <p className="whitespace-nowrap text-[20px] font-medium">{f.replace("_", " ")}</p>
                <p className="text-[15px] text-white/55">{fmt(facts[`fact_${f}`] ?? 0)} rows</p>
              </div>
            ))}
          </S>

          <S from={8} className="inset-0">
            <div className="absolute left-[110px] top-[90px] max-w-[1300px]">
              <Kicker>Speed</Kicker>
              <h2 className="rise text-[64px] font-medium leading-[1.02] tracking-[-0.03em]">We prepare the answers before anyone asks.</h2>
            </div>
            <p className="rise absolute left-[130px] top-[680px] w-[580px] text-[22px] text-[#b9d4cc]">Without preparation, a monthly chart reads <b className="font-medium text-white"><Num v={data.sessions} f="m" /></b> sessions.</p>
            <div className="absolute left-[980px] top-[640px] w-[520px] text-[22px] text-[#b9d4cc]">
              <p className="rise">A materialized view reads <b className="font-medium text-white"><Num v={data.mvRows} /></b> rows, ready since the last load.</p>
              <p className="rise mt-4 text-[48px] font-medium text-[#4ade80]"><Num v={Math.round(data.sessions / Math.max(1, data.mvRows))} />× less to read</p>
            </div>
            <div className="absolute bottom-[34px] left-[110px]"><Term>materialized views, {data.marts} data marts</Term></div>
          </S>

          <S from={9} className="inset-0">
            <div className="absolute left-[110px] top-[90px] max-w-[1300px]">
              <Kicker>Speed, again</Kicker>
              <h2 className="rise text-[64px] font-medium leading-[1.02] tracking-[-0.03em]">Every month has its own drawer.</h2>
              <p className="rise mt-4 text-[25px] text-[#b9d4cc]">A question about one day opens one drawer out of <Num v={data.partitions} />, not the whole cabinet.</p>
            </div>
            <div className="absolute bottom-[34px] left-[110px]"><Term>range partitioning and BRIN indexes</Term></div>
          </S>

          <S from={10} className="inset-0">
            <div className="absolute left-[110px] top-[90px] max-w-[1300px]">
              <Kicker>The rule people get wrong</Kicker>
              <h2 className="rise text-[64px] font-medium leading-[1.02] tracking-[-0.03em]">Some numbers must never be added.</h2>
            </div>
            {[
              { t: "Hours watched", tag: "Additive", c: GREEN, mark: "✓", body: "Add them any way you like: by day, by country, by film." },
              { t: "Subscribers", tag: "Semi-additive", c: GOLD, mark: "½", body: `Add across countries, never across days. ${fmt(data.subscribers)} on Monday plus ${fmt(data.subscribers + 4)} on Tuesday is not ${fmt(data.subscribers * 2 + 4)} people.` },
              { t: "Completion rate", tag: "Non-additive", c: CORAL, mark: "✕", body: "Never add a percentage. 64% plus 70% is not 134%: recompute it from the sessions." },
            ].map((c, i) => (
              <div key={c.t} className="rise absolute rounded-[28px] border border-white/12 bg-white/[0.05] p-8" style={{ left: 110 + i * 470, top: 300, width: 440, height: 400 }}>
                <span className="grid h-14 w-14 place-items-center rounded-full text-[28px] font-medium text-[#072b26]" style={{ background: c.c }}>{c.mark}</span>
                <p className="mt-6 text-[32px] font-medium">{c.t}</p>
                <p className="text-[18px]" style={{ color: c.c }}>{c.tag}</p>
                <p className="mt-4 text-[21px] leading-relaxed text-[#b9d4cc]">{c.body}</p>
              </div>
            ))}
            <p className="rise absolute left-[110px] top-[740px] max-w-[1300px] text-[23px] text-[#b9d4cc]">The warehouse writes these rules down in a catalogue, so our AI assistant refuses a wrong sum instead of answering it.</p>
          </S>

          {/* ───────────── Act IV · what the data said ───────────── */}
          <S from={11} className="inset-0">
            <div className="absolute left-[110px] top-[80px] w-[900px]">
              <Kicker>Act IV · Finding 1</Kicker>
              <h2 className="rise text-[64px] font-medium leading-[1.02] tracking-[-0.03em]">Ramadan is our Super Bowl.</h2>
              <p className="rise mt-3 text-[24px] text-[#b9d4cc]">Viewing per week over three years. Each gold dot is a week of Ramadan.</p>
            </div>
            <div className="absolute right-[110px] top-[90px] text-right">
              <p className="rise text-[88px] font-medium leading-none text-[#f5b82e]">{ram?.figure}</p>
              <p className="rise mt-2 text-[21px] text-[#b9d4cc]">sessions a day, vs a normal day</p>
            </div>
          </S>

          <S from={12} className="inset-0">
            <div className="absolute left-[110px] top-[80px] max-w-[1380px]">
              <Kicker>Finding 2</Kicker>
              <h2 className="rise text-[64px] font-medium leading-[1.02] tracking-[-0.03em]">At sunset, Sahra goes quiet.</h2>
              <p className="rise mt-3 text-[24px] text-[#b9d4cc]">
                In Ramadan, viewing almost stops at Iftar ({ram?.v.iftar} sessions from 18:00 to 20:00) and explodes after Taraweeh ({ram?.v.other} from 21:00 to midnight).
              </p>
            </div>
            <div className="rise absolute left-[110px] top-[285px] flex gap-6 text-[18px] text-[#b9d4cc]">
              <span className="flex items-center gap-2"><span className="h-3 w-3 rounded-full bg-[#f5b82e]" />Ramadan</span>
              <span className="flex items-center gap-2"><span className="h-3 w-3 rounded-full bg-[#b9d4cc]/60" />Rest of the year</span>
            </div>
          </S>

          <S from={13} className="inset-0">
            <div className="absolute left-[110px] top-[80px] w-[900px]">
              <Kicker>Finding 3 · the first question</Kicker>
              <h2 className="rise text-[64px] font-medium leading-[1.02] tracking-[-0.03em]">They came for Ramadan. They leave with Eid.</h2>
              <p className="rise mt-3 text-[23px] text-[#b9d4cc]">Voluntary cancellations per day around Eid al-Fitr {data.eidYear}.</p>
            </div>
            <div className="absolute right-[110px] top-[90px] w-[440px] text-right">
              <p className="rise text-[88px] font-medium leading-none text-[#ff8a63]">{eid?.figure}</p>
              <p className="rise mt-2 text-[21px] text-[#b9d4cc]">cancellations in Eid week, vs a normal week</p>
            </div>
            <p className="rise absolute right-[110px] top-[268px] rounded-full bg-[#22c55e] px-6 py-2.5 text-[21px] font-medium text-[#072b26]">
              Our advice: make the retention offer on the last night of Ramadan, not after Eid.
            </p>
          </S>

          <S from={14} className="inset-0">
            <div className="absolute left-[110px] top-[120px] w-[620px]">
              <Kicker>Finding 4 · the second question</Kicker>
              <h2 className="rise text-[64px] font-medium leading-[1.02] tracking-[-0.03em]">The night {String(out?.v.server ?? "")} went dark.</h2>
              <p className="rise mt-4 text-[23px] text-[#b9d4cc]">A server in Cairo, during a season finale.</p>
              <dl className="mt-10 grid grid-cols-2 gap-x-8 gap-y-7">
                {[
                  { v: out?.figure, l: "customers hit" },
                  { v: `$${out?.v.risk}`, l: "monthly revenue at risk" },
                  { v: `${out?.v.mttd} min`, l: "before anyone noticed" },
                  { v: `${out?.v.mttr} min`, l: "before it was fixed" },
                ].map((x) => (
                  <div key={x.l} className="rise">
                    <dt className="text-[46px] font-medium leading-none text-[#ff8a63]">{x.v}</dt>
                    <dd className="mt-2 text-[20px] text-[#b9d4cc]">{x.l}</dd>
                  </div>
                ))}
              </dl>
            </div>
          </S>

          <S from={15} className="inset-0">
            <div className="absolute left-[110px] top-[90px] max-w-[1300px]">
              <Kicker>Finding 5 · the third question, and two nobody asked</Kicker>
              <h2 className="rise text-[64px] font-medium leading-[1.02] tracking-[-0.03em]">Three quieter problems.</h2>
            </div>
            {[
              { k: "Payments · Algeria", f: car?.figure, l: `of carrier payments failed at the peak (${car?.v.month})`, b: `Normally ${car?.v.base}. These customers never chose to leave.` },
              { k: "Android TV app 5.2", f: tv?.figure, l: `to start a video, vs ${tv?.v.good} s on other TVs`, b: `Viewers finish ${tv?.v.c} of what they start, vs ${tv?.v.ok} elsewhere.` },
              { k: "Zombie titles", f: zom?.figure, l: `of licences for ${zom?.v.n} titles`, b: `Watched for ${zom?.v.h} hours in total.` },
            ].map((c, i) => (
              <div key={c.k} className="rise absolute rounded-[28px] border border-white/12 bg-white/[0.05] p-8" style={{ left: 110 + i * 470, top: 290, width: 440, height: 440 }}>
                <p className="font-mono text-[18px] text-[#4ade80]">{c.k}</p>
                <p className="mt-6 text-[76px] font-medium leading-none tracking-[-0.02em]">{c.f}</p>
                <p className="mt-3 text-[21px] text-white/85">{c.l}</p>
                <p className="mt-6 text-[20px] leading-relaxed text-[#b9d4cc]">{c.b}</p>
              </div>
            ))}
          </S>

          {/* ───────────── Act V · the hand-over ───────────── */}
          <S from={16} className="inset-0">
            <div className="absolute left-[800px] top-[100px] w-[700px]">
              <Kicker>Act V · The hand-over</Kicker>
              <h2 className="rise text-[60px] font-medium leading-[1.04] tracking-[-0.03em]">Then we gave Sahra its data back.</h2>
              <div className="mt-10 space-y-6">
                {[
                  { t: "A dashboard", b: "Seven pages, one per team. Every number opens the SQL that produced it." },
                  { t: "Ask Sahra", b: "Ask in Arabic, French or English. It writes the SQL, checks it, and answers." },
                  { t: "Connect your AI", b: "Any AI assistant can read the warehouse, read-only, through MCP." },
                  { t: "A Telegram bot", b: "A morning briefing and alerts, before the first meeting." },
                ].map((x) => (
                  <div key={x.t} className="rise border-t border-white/12 pt-4">
                    <p className="text-[26px] font-medium">{x.t}</p>
                    <p className="text-[20px] text-[#b9d4cc]">{x.b}</p>
                  </div>
                ))}
              </div>
            </div>
          </S>

          <S from={17} className="inset-0">
            <div className="absolute left-[800px] top-[230px] w-[700px]">
              <Kicker>Live</Kicker>
              <h2 className="rise text-[96px] font-medium leading-[0.98] tracking-[-0.035em]">Let&apos;s open it.</h2>
              <p className="rise mt-6 text-[25px] text-[#b9d4cc]">The same warehouse produced every number in this presentation.</p>
              <a href="/" target="_blank" rel="noopener" className="rise pointer-events-auto mt-12 inline-flex items-center gap-4 rounded-full bg-[#22c55e] px-9 py-5 text-[28px] font-medium text-[#072b26] transition-transform hover:scale-[1.03]">
                sahra-seen-chart.vercel.app <span aria-hidden>↗</span>
              </a>
            </div>
          </S>

          <S from={18} className="inset-0">
            <div className="absolute left-[110px] top-[90px] max-w-[1300px]">
              <Kicker>Our recommendations</Kicker>
              <h2 className="rise text-[64px] font-medium leading-[1.02] tracking-[-0.03em]">What Sahra can do on Monday.</h2>
            </div>
            <ol className="absolute left-[110px] top-[300px] w-[1380px] space-y-8">
              {[
                { t: "Move the retention offer to the last night of Ramadan.", b: `Cancellations are ${eid?.figure} higher in Eid week.` },
                { t: "Retry failed carrier payments in Algeria before counting them as churn.", b: `${car?.figure} of them failed at the peak; these customers never chose to leave.` },
                { t: "Patch Android TV 5.2, and renegotiate the zombie licences.", b: `${tv?.figure} to start a video; ${zom?.figure} spent on ${zom?.v.n} titles almost nobody watches.` },
              ].map((x, i) => (
                <li key={i} className="rise flex gap-8 border-t border-white/12 pt-6">
                  <span className="text-[56px] font-medium leading-none text-[#4ade80]">{i + 1}</span>
                  <div><p className="text-[32px] font-medium leading-tight">{x.t}</p><p className="mt-2 text-[21px] text-[#b9d4cc]">{x.b}</p></div>
                </li>
              ))}
            </ol>
            <p className="rise absolute bottom-[60px] left-[110px] text-[20px] text-white/55">Every recommendation links back to a query anyone can run again.</p>
          </S>

          <S from={19} className="inset-0">
            <div className="absolute inset-x-0 top-[520px] text-center">
              <h2 className="rise text-[110px] font-medium leading-none tracking-[-0.04em]">Thank you.</h2>
              <p className="rise mt-6 text-[30px] text-[#b9d4cc]">Questions are welcome.</p>
              <p className="rise mt-12 text-[20px] text-white/70">{TEAM.map((t) => t.name).join("  ·  ")}</p>
              <p className="rise mt-3 font-mono text-[18px] text-[#4ade80]">sahra-seen-chart.vercel.app</p>
            </div>
          </S>

          {/* ───────────── the bar at the bottom: act, speaker, progress ───────────── */}
          <div className="pointer-events-none absolute inset-x-[110px] bottom-[0px] flex h-[26px] items-start justify-between text-[15px] text-white/45">
            <span>Act {act.n} · {act.title} · <span className="text-white/75">{TEAM[act.speaker].short}</span></span>
            <span className="tabular-nums">{step + 1} / {STEPS.length}</span>
          </div>
          <div className="absolute inset-x-0 bottom-0 h-[3px] bg-white/8">
            <div className="h-full bg-[#4ade80] transition-[width] duration-500" style={{ width: `${(step / LAST) * 100}%` }} />
          </div>
        </div>
      </div>

      {/* speaker notes, on N */}
      {notes && (
        <aside className="fixed bottom-6 right-6 z-50 w-[420px] rounded-2xl border border-white/15 bg-[#072b26]/95 p-5 text-[15px] leading-relaxed text-white shadow-2xl backdrop-blur">
          <p className="mb-2 font-mono text-[12px] text-[#4ade80]">{TEAM[act.speaker].name} · about {Math.round(cur.secs / 5) * 5} s · N to hide</p>
          <ul className="list-disc space-y-1.5 ps-4">{cur.notes.map((n) => <li key={n}>{n}</li>)}</ul>
        </aside>
      )}
    </div>
  );
}

function MapShapes({ data, dim = false }: { data: DeckData; dim?: boolean }) {
  return (
    <g transform={`translate(${MAP.x} ${MAP.y}) scale(${MAP.s})`}>
      {data.shapes.map((s, i) => (
        <path key={i} d={s.d} fill={s.code ? (dim ? "rgba(255,255,255,0.05)" : "rgba(74,222,128,0.10)") : "rgba(255,255,255,0.025)"}
          stroke="rgba(185,212,204,0.35)" strokeWidth={0.6 / MAP.s} />
      ))}
    </g>
  );
}

function Crescent({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 120 120" width={150} height={150} className={className} aria-hidden>
      <defs>
        <mask id="cres"><rect width="120" height="120" fill="#fff" /><circle cx="78" cy="48" r="44" fill="#000" /></mask>
        <radialGradient id="moonglow"><stop offset="0%" stopColor="#f5b82e" stopOpacity="0.35" /><stop offset="100%" stopColor="#f5b82e" stopOpacity="0" /></radialGradient>
      </defs>
      <circle cx="60" cy="60" r="60" fill="url(#moonglow)" />
      <circle cx="60" cy="60" r="40" fill="#f5b82e" mask="url(#cres)" />
    </svg>
  );
}

/** Where each Ramadan starts on the weekly chart, as a share of its width. */
function ramadanLabels(weeks: DeckData["weeks"]) {
  const out: { label: string; t: number }[] = [];
  weeks.forEach((w, i) => {
    if (w.r && !weeks[i - 1]?.r) out.push({ label: `Ramadan ${w.d.slice(0, 4)}`, t: (i + 2) / Math.max(1, weeks.length - 1) });
  });
  return out;
}
