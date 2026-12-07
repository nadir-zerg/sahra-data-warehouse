"use client";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { ScrollToPlugin } from "gsap/ScrollToPlugin";
import { DrawSVGPlugin } from "gsap/DrawSVGPlugin";
import { SplitText } from "gsap/SplitText";
import { ArrowUpRight, BookOpen, LayoutGrid, X } from "lucide-react";
import { ACTS, STEPS, TEAM } from "./steps";
import { buildLayouts, N, type P } from "./layouts";
import {
  CAPITALS, CONST_LINKS, CORAL, CORAL_TEXT, DIM_POS, DRAWER, FACT_POS, FRAME, FRAME2, GOLD, GOLD_TEXT, GREEN, GREEN_TEXT, H, HOUR_X, INK, INK2, INK3, LINE, MAP, MIST, MOON, PANEL, PIPE, PIPE_X, project, RAISED, SIDE_INK2, SOURCES, VIVID, W, WEEK_X,
} from "./geometry";

gsap.registerPlugin(ScrollTrigger, ScrollToPlugin, DrawSVGPlugin, SplitText);

export type DeckData = {
  asOf: string; subscribers: number; mrr: number; sessions: number; etlIn: number; etlOut: number; warehouseRows: number;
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
const SERIF = "var(--font-outfit), system-ui, sans-serif";
const HAIR = "rgba(11,43,38,0.12)";
const SOFT = "#d6f6e2"; // accent-soft
/** Scenes set directly on the emerald frame; every other scene sits on the light panel. */
const DARK = new Set([0, 17, 19]);

/** A scene layer: visible from step `from` to step `to` (inclusive). */
function S({ from, to = from, className = "", children }: { from: number; to?: number; className?: string; children: React.ReactNode }) {
  return <div data-from={from} data-to={to} className={`absolute ${className}`}>{children}</div>;
}
function G({ from, to = from, children }: { from: number; to?: number; children: React.ReactNode }) {
  return <g data-from={from} data-to={to}>{children}</g>;
}
/** A number that counts up when its scene arrives. */
function Num({ v, f = "int" }: { v: number; f?: "int" | "m" }) {
  return <span data-count={v} data-fmt={f} className="tabular-nums">{f === "m" ? millions(v) : fmt(v)}</span>;
}
/** A headline: serif, revealed word by word. */
function Head({ children, size = 72, className = "" }: { children: React.ReactNode; size?: number; className?: string }) {
  return <h2 className={`split font-semibold ${className}`} style={{ fontSize: size, lineHeight: 1.05, letterSpacing: "-0.025em" }}>{children}</h2>;
}
function Kicker({ children }: { children: React.ReactNode }) {
  return <p className="rv mb-4 text-[20px]" style={{ color: INK3 }}>{children}</p>;
}
/** The course term behind a scene, set like a footnote. */
function Term({ children }: { children: React.ReactNode }) {
  return (
    <p className="rv inline-flex items-center gap-2.5 rounded-full px-4 py-2 text-[18px] font-medium" style={{ background: SOFT, color: GREEN_TEXT }}>
      <BookOpen size={19} strokeWidth={2} aria-hidden />
      <span>Course term: {children}</span>
    </p>
  );
}

export function Deck({ data }: { data: DeckData }) {
  const rootRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.5);
  const [step, setStep] = useState(0);
  const [notes, setNotes] = useState(false);
  const [nav, setNav] = useState(false);
  const stRef = useRef<ScrollTrigger | null>(null);
  const goRef = useRef<(i: number) => void>(() => {});
  const arriveRef = useRef<(i: number) => void>(() => {});

  const st = data.stories;
  const ram = st.ramadan, eid = st.eid, out = st.outage, car = st.carrier, tv = st.tv, zom = st.zombie;

  // the stage is a 1600×900 canvas scaled to the screen, so the projector shows exactly what we designed
  useLayoutEffect(() => {
    const fit = () => setScale(Math.min(window.innerWidth / W, window.innerHeight / H));
    fit();
    window.addEventListener("resize", fit);
    const html = document.documentElement;
    html.classList.add("deck-mode");
    return () => { window.removeEventListener("resize", fit); html.classList.remove("deck-mode"); };
  }, []);

  // the scroll-driven story, built once the fonts are in (word splitting needs the final metrics)
  useEffect(() => {
    let ctx: gsap.Context | null = null, dead = false;
    document.fonts.ready.then(() => {
      if (dead) return;
      const root = rootRef.current!;
      const layouts = buildLayouts(data);
      const dots = Array.from(root.querySelectorAll<SVGCircleElement>("circle.p"));
      ctx = gsap.context(() => {
        const tl = gsap.timeline({ paused: true, defaults: { ease: "power2.inOut" } });
        STEPS.forEach((_, i) => tl.addLabel(`s${i}`, i));

        // the dots: the same 160 travel through every scene, in a wave from left to right
        const set = (p: P) => ({ attr: { cx: p.x, cy: p.y, r: p.r }, fill: p.c, opacity: p.o });
        dots.forEach((d, i) => gsap.set(d, set(layouts[0][i])));
        for (let k = 1; k <= LAST; k++) {
          dots.forEach((d, i) => tl.to(d, { ...set(layouts[k][i]), duration: 0.72, ease: "power3.inOut" }, k - 0.95 + (Math.max(0, Math.min(W, layouts[k][i].x)) / W) * 0.2));
        }

        root.querySelectorAll<HTMLElement>("[data-from]").forEach((el) => {
          const a = Number(el.dataset.from), b = Number(el.dataset.to);
          const heads = Array.from(el.querySelectorAll<HTMLElement>(".split"));
          const rise = el.querySelectorAll(".rv");
          if (a > 0) {
            tl.fromTo(el, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.18, ease: "none" }, a - 0.55);
            heads.forEach((h) => {
              const words = SplitText.create(h, { type: "words", ignore: "[data-count]" }).words;
              tl.fromTo(words, { autoAlpha: 0, yPercent: 55 }, { autoAlpha: 1, yPercent: 0, duration: 0.36, stagger: { amount: 0.14 }, ease: "power3.out" }, a - 0.52);
            });
            if (rise.length) tl.fromTo(rise, { autoAlpha: 0, y: 24 }, { autoAlpha: 1, y: 0, duration: 0.34, stagger: { amount: Math.min(0.16, 0.04 * (rise.length - 1)) }, ease: "power3.out" }, a - 0.48);
          } else gsap.set(el, { autoAlpha: 1 });
          if (b < LAST) tl.to(el, { autoAlpha: 0, y: -30, duration: 0.3, ease: "power2.in" }, b + 0.05);

          el.querySelectorAll<HTMLElement>("[data-count]").forEach((c) => {
            const target = Number(c.dataset.count), f = c.dataset.fmt;
            const show = (v: number) => (c.textContent = f === "m" ? millions(v) : fmt(v));
            const o = { v: 0 };
            if (a > 0) { show(0); tl.to(o, { v: target, duration: 0.42, ease: "power1.out", onUpdate: () => show(o.v) }, a - 0.46); }
          });
          const lines = el.querySelectorAll(".draw");
          if (lines.length) tl.fromTo(lines, { drawSVG: "0%" }, { drawSVG: "100%", duration: 0.34, stagger: { amount: 0.12 }, ease: "power1.inOut" }, Math.max(0, a - 0.5));
          const bars = el.querySelectorAll(".grow");
          if (bars.length) tl.fromTo(bars, { scaleY: 0, transformOrigin: "50% 100%" }, { scaleY: 1, transformOrigin: "50% 100%", duration: 0.3, stagger: { amount: 0.14 }, ease: "power2.out" }, Math.max(0, a - 0.48));
        });
        // the panel folds away for the scenes set on the frame (title, live, thank you) and opens again after
        const panel = root.querySelector("#deck-panel");
        gsap.set(panel, { autoAlpha: DARK.has(0) ? 0 : 1, scale: DARK.has(0) ? 0.94 : 1 });
        for (let k = 1; k <= LAST; k++) {
          if (DARK.has(k) !== DARK.has(k - 1)) tl.to(panel, { autoAlpha: DARK.has(k) ? 0 : 1, scale: DARK.has(k) ? 0.94 : 1, duration: 0.62, ease: "power3.inOut" }, k - 0.9);
        }
        tl.set({}, {}, LAST);

        stRef.current = ScrollTrigger.create({
          trigger: "#deck-track", start: "top top", end: "bottom bottom", animation: tl, scrub: 0.5,
          onUpdate: (self) => setStep(Math.round(self.progress * LAST)),
        });

        // life: what plays in real time once a scene has landed, so a slide never just sits there
        const lives: Record<number, gsap.core.Timeline> = {};
        const life = makeLife(root);
        arriveRef.current = (k: number) => {
          Object.entries(lives).forEach(([j, t]) => { if (+j !== k) t.pause(); });
          lives[k]?.revert();
          const make = life[k];
          if (make) ctx?.add(() => { lives[k] = make(); });
        };
      }, root);
      arriveRef.current(Math.round((stRef.current?.progress ?? 0) * LAST));
    });
    return () => { dead = true; ctx?.revert(); stRef.current = null; };
  }, [data]);

  // clicker, keyboard and space bar: one press, one scene. The wheel settles on the nearest scene when it stops.
  useEffect(() => {
    let target = -1;
    const go = (i: number) => {
      const t = stRef.current; if (!t) return;
      const k = Math.max(0, Math.min(LAST, i));
      target = k;
      gsap.to(window, {
        scrollTo: t.start + ((t.end - t.start) * k) / LAST, duration: 1.15, ease: "power2.inOut", overwrite: true,
        onComplete: () => { target = -1; arriveRef.current(k); }, onInterrupt: () => { target = -1; },
      });
    };
    goRef.current = go;
    const now = () => (target >= 0 ? target : Math.round((stRef.current?.progress ?? 0) * LAST));
    const settle = () => {
      const t = stRef.current; if (!t || target >= 0) return;
      const exact = t.progress * LAST;
      if (Math.abs(exact - Math.round(exact)) > 0.004) go(Math.round(exact));
      else arriveRef.current(Math.round(exact));
    };
    ScrollTrigger.addEventListener("scrollEnd", settle);
    const key = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const k = e.key.toLowerCase();
      if (["ArrowRight", "ArrowDown", "PageDown", " ", "Enter"].includes(e.key)) { e.preventDefault(); go(now() + 1); }
      else if (["ArrowLeft", "ArrowUp", "PageUp", "Backspace"].includes(e.key)) { e.preventDefault(); go(now() - 1); }
      else if (e.key === "Home") { e.preventDefault(); go(0); }
      else if (e.key === "End") { e.preventDefault(); go(LAST); }
      else if (e.key === "Escape") { setNav(false); setNotes(false); }
      else if (k === "n") setNotes((x) => !x);
      else if (k === "s" || k === "g") setNav((x) => !x);
      else if (k === "f") { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen(); }
    };
    window.addEventListener("keydown", key);
    return () => { window.removeEventListener("keydown", key); ScrollTrigger.removeEventListener("scrollEnd", settle); };
  }, []);

  const cur = STEPS[step], act = ACTS[cur.act];
  const facts = Object.fromEntries(data.facts.map((f) => [f.name, f.rows]));
  const reasons = data.reasons.slice(0, 3);
  const maxEid = Math.max(...data.eid.map((e) => e.churn), 1);
  const eidW = 1280 / Math.max(1, data.eid.length);
  const hx = HOUR_X;
  const yearLabels = ramadanLabels(data.weeks);
  const caps = CAPITALS.map((c) => ({ ...c, ...project(c.lon, c.lat) })).sort((a, b) => a.lon - b.lon);
  const cairo = caps.find((c) => c.code === "EG")!;
  const litDrawer = DRAWER((data.partitions || 44) - 9);
  const rng = seeded(11);

  return (
    <div ref={rootRef} dir="ltr" lang="en" className="deck" style={{ fontFamily: "var(--font-outfit), system-ui, sans-serif", color: INK }}>
      <div id="deck-track" style={{ height: `${STEPS.length * 100}vh` }} aria-hidden />

      <div className="fixed inset-0 overflow-hidden" style={{ background: `radial-gradient(60rem 40rem at -10% -10%, rgba(34,197,94,0.5), transparent 60%), radial-gradient(40rem 30rem at 15% 110%, rgba(245,184,46,0.3), transparent 60%), radial-gradient(50rem 35rem at 110% 0%, rgba(255,107,61,0.25), transparent 60%), linear-gradient(160deg, ${FRAME2}, ${FRAME})` }}>
        <div ref={stageRef} className="absolute left-1/2 top-1/2" style={{ width: W, height: H, transform: `translate(-50%, -50%) scale(${scale})` }}>

          {/* the dashboard's content panel: the light surface every chart scene sits on */}
          <div id="deck-panel" className="isolate absolute left-[20px] right-[20px] top-[20px] bottom-[44px] overflow-hidden rounded-[40px]" style={{ background: PANEL, boxShadow: "inset 0 1px 0 rgba(255,255,255,0.9), 0 30px 60px -30px rgba(0,0,0,0.45)" }}>
            <div className="panel-light"><i style={{ left: -120, top: -140, width: 520, height: 420, background: "#bff0d2" }} /><i style={{ right: -160, top: 80, width: 520, height: 460, background: "#ffe1d2" }} /><i style={{ left: 420, bottom: -220, width: 620, height: 420, background: "#fff0c2" }} /></div>
          </div>

          {/* ───────────── drawings behind the dots ───────────── */}
          <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} className="absolute inset-0" style={{ clipPath: "inset(20px 20px 44px 20px round 40px)" }}>
            <G from={2}><MapShapes data={data} /></G>
            <G from={14}><MapShapes data={data} dim /></G>

            {/* the filter */}
            <G from={5}>
              <line className="draw" x1={800} y1={290} x2={800} y2={660} stroke={VIVID} strokeWidth={5} strokeLinecap="round" />
              <rect x={670} y={690} width={260} height={110} rx={20} fill="none" stroke={CORAL} strokeWidth={2} strokeDasharray="8 7" />
              <text x={800} y={826} textAnchor="middle" fontSize={17} fontWeight={500} fill={CORAL_TEXT}>refused, with a reason</text>
            </G>

            {/* the pipeline arrows */}
            <G from={6}>
              {[0, 1, 2, 3, 4].map((i) => (
                <path key={i} className="draw" d={`M${PIPE_X(i) + 224} 530 L${PIPE_X(i + 1) - 8} 530`} stroke={INK3} strokeWidth={2.5} markerEnd="url(#arrow)" />
              ))}
            </G>

            {/* the constellation */}
            <G from={7}>
              {CONST_LINKS.map(([f, d], i) => {
                const a = FACT_POS[f], b = DIM_POS[d];
                return <line key={i} className="draw" x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={INK} strokeOpacity={0.2} strokeWidth={1.5} />;
              })}
              {Object.entries(DIM_POS).map(([d, p]) => (
                <g key={d}>
                  <circle cx={p.x} cy={p.y} r={28} fill="#ffffff" stroke={INK} strokeOpacity={0.3} strokeWidth={1.5} />
                  <text x={p.x} y={p.y + 50} textAnchor="middle" fontSize={18} fill={INK2}>{d.replace("_", " ")}</text>
                </g>
              ))}
            </G>

            {/* everything a query reads without a prepared answer */}
            <G from={8}>
              {Array.from({ length: 22 * 14 }, (_, i) => (
                <rect key={i} x={130 + (i % 22) * 26} y={300 + Math.floor(i / 22) * 26} width={18} height={18} rx={3} fill={INK} opacity={0.09} />
              ))}
            </G>

            {/* the drawers */}
            <G from={9}>
              {Array.from({ length: data.partitions || 44 }, (_, i) => {
                const lit = i === (data.partitions || 44) - 9, r = DRAWER(i);
                return (
                  <g key={i} className={lit ? "life-drawer" : undefined}>
                    <rect x={r.x} y={r.y} width={r.w} height={r.h} rx={14} fill={lit ? SOFT : "#ffffff"} stroke={lit ? VIVID : INK} strokeOpacity={lit ? 1 : 0.14} strokeWidth={lit ? 3 : 1.25} />
                    <rect x={r.x + 36} y={r.y + 12} width={28} height={6} rx={3} fill={lit ? GREEN : INK} opacity={lit ? 1 : 0.2} />
                  </g>
                );
              })}
            </G>

            {/* weekly viewing */}
            <G from={11}>
              <line x1={120} y1={812} x2={1480} y2={812} stroke={INK} strokeOpacity={0.25} />
              {yearLabels.map((l) => (
                <text key={l.label} x={WEEK_X(l.t)} y={300} textAnchor="middle" fontSize={21} fontWeight={500} fill={GOLD_TEXT}>{l.label}</text>
              ))}
            </G>

            {/* sessions per hour */}
            <G from={12}>
              <line x1={200} y1={812} x2={1400} y2={812} stroke={INK} strokeOpacity={0.25} />
              {[0, 3, 6, 9, 12, 15, 18, 21].map((h) => (
                <text key={h} x={hx(h)} y={840} textAnchor="middle" fontSize={18} fill={INK3} fontFamily="var(--font-jetbrains), monospace">{String(h).padStart(2, "0")}:00</text>
              ))}
              <rect x={hx(17.6)} y={340} width={hx(19.4) - hx(17.6)} height={472} fill={CORAL} opacity={0.08} />
              <text x={hx(18.5)} y={328} textAnchor="middle" fontSize={21} fontWeight={600} fill={CORAL_TEXT}>Iftar</text>
              <rect x={hx(20.6)} y={340} width={hx(23) - hx(20.6)} height={472} fill={GOLD} opacity={0.1} />
              <text x={hx(21.8)} y={328} textAnchor="middle" fontSize={21} fontWeight={500} fill={GOLD_TEXT}>After Taraweeh</text>
              <circle className="life-sun" cx={hx(14)} cy={420} r={18} fill={GOLD} opacity={0} />
              <path className="life-moon" d={moonPath(hx(21.8), 390, 18)} fill={GOLD_TEXT} opacity={0} />
            </G>

            {/* cancellations around Eid */}
            <G from={13}>
              <line x1={160} y1={800} x2={1440} y2={800} stroke={INK} strokeOpacity={0.25} />
              {data.eid.map((e, i) => {
                const h = (e.churn / maxEid) * 400;
                const after = e.off >= 0 && e.off <= 6;
                return <rect key={e.off} className="grow" x={160 + i * eidW + 2} y={800 - h} width={eidW - 4} height={h} rx={3}
                  fill={after ? CORAL : e.ramadan ? GOLD : MIST} opacity={after ? 1 : e.ramadan ? 0.85 : 0.45} />;
              })}
              {(() => { const i = data.eid.findIndex((e) => e.off === 0); return i < 0 ? null : (
                <g>
                  <line x1={160 + i * eidW} y1={372} x2={160 + i * eidW} y2={800} stroke={CORAL} strokeWidth={1.5} strokeDasharray="5 6" />
                  <text x={160 + i * eidW + 10} y={388} fontSize={21} fontWeight={600} fill={CORAL_TEXT}>Eid al-Fitr</text>
                </g>
              ); })()}
              {(() => { const i = data.eid.findIndex((e) => e.ramadan); return i < 0 ? null : (
                <text x={160 + i * eidW} y={836} fontSize={19} fontWeight={500} fill={GOLD_TEXT}>Last days of Ramadan</text>
              ); })()}
            </G>

            <defs>
              <marker id="arrow" viewBox="0 0 10 10" refX={8} refY={5} markerWidth={7} markerHeight={7} orient="auto-start-reverse">
                <path d="M0 0 L10 5 L0 10 z" fill={INK3} />
              </marker>
            </defs>
          </svg>

          {/* ───────────── the dots ───────────── */}
          <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} className="pointer-events-none absolute inset-0">
            {Array.from({ length: N }, (_, i) => <circle key={i} className="p" cx={-20} cy={-20} r={2} fill={INK} />)}
          </svg>

          {/* ───────────── live layers: drawn above the dots, played once a scene lands ───────────── */}
          <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} className="pointer-events-none absolute inset-0">
            <G from={2}>{caps.map((c) => <circle key={c.code} className="life-ring" cx={c.x} cy={c.y} r={7} fill="none" stroke={GREEN} strokeWidth={2} opacity={0} />)}</G>
            <G from={5}>
              {Array.from({ length: 18 }, (_, i) => (
                <circle key={i} className="life-row" data-bad={i % 5 === 2 ? 1 : 0} cx={0} cy={0} r={5}
                  data-y={Math.round(250 + rng() * 420)} data-tx={Math.round(900 + rng() * 460)} data-ty={Math.round(300 + rng() * 210)} data-bx={Math.round(700 + rng() * 200)}
                  fill={i % 5 === 2 ? CORAL : INK} opacity={0} />
              ))}
            </G>
            <G from={6}>{[0, 1, 2].map((i) => <circle key={i} className="life-packet" cx={PIPE_X(0) + 111} cy={530} r={7} fill={GREEN} opacity={0} />)}</G>
            <G from={7}>
              {CONST_LINKS.map(([f, d], i) => {
                const a = FACT_POS[f], b = DIM_POS[d];
                return <line key={i} className="life-pulse" x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={GREEN} strokeWidth={3} strokeLinecap="round" opacity={0} />;
              })}
            </G>
            <G from={14}>{[0, 1, 2].map((i) => <circle key={i} className="life-alarm" cx={cairo.x} cy={cairo.y} r={16} fill="none" stroke={CORAL} strokeWidth={2.5} opacity={0} />)}</G>
          </svg>

          {/* ───────────── Act I · the call ───────────── */}
          <S from={0} className="inset-0">
            <img src="/brand/sahra-horizontal-reversed.svg" alt="Sahra" className="absolute left-[110px] top-[88px] h-[44px]" />
            <div className="absolute left-[110px] top-[236px] w-[1000px] text-white">
              <p className="rv mb-4 text-[20px]" style={{ color: SIDE_INK2 }}>USTHB · Master 1 · Data warehouse and OLAP</p>
              <h1 className="split font-semibold" style={{ fontSize: 140, lineHeight: 0.98, letterSpacing: "-0.035em" }}>The Sahra case</h1>
              <p className="rv mt-8 max-w-[760px] text-[30px] leading-[1.4]" style={{ color: SIDE_INK2 }}>
                A streaming company asked us why its numbers never agreed. This is what we built, and what the data told us.
              </p>
            </div>
            <div className="absolute bottom-[88px] left-[110px] right-[110px] flex items-end justify-between">
              <div className="rv flex gap-10 text-[20px] font-medium text-white">{TEAM.map((t) => <span key={t.name}>{t.name}</span>)}</div>
              <span className="rv flex items-center gap-3 text-[18px]" style={{ color: SIDE_INK2 }}>Press <Keycap>→</Keycap> to begin</span>
            </div>
          </S>

          <S from={1} className="inset-0">
            <div className="absolute left-[110px] top-[150px] w-[600px]">
              <Kicker>Sunday, 21:40</Kicker>
              <Head>It started with a message</Head>
              <p className="rv mt-6 text-[26px] leading-[1.45]" style={{ color: INK2 }}>
                Sahra is fictional. Its problem is not: most companies have the data. What they lack is one version of the truth.
              </p>
            </div>
            <div className="absolute right-[110px] top-[120px] w-[700px]">
              <div className="rv card p-8">
                <div className="flex items-center gap-4">
                  <span className="glass-dark grid h-12 w-12 place-items-center rounded-full"><img src="/brand/sahra-symbol-color.svg" alt="" className="h-8 w-8" /></span>
                  <div><p className="text-[21px] font-medium">Head of Strategy, Sahra</p><p className="text-[17px]" style={{ color: INK3 }}>to the data team</p></div>
                </div>
                <div className="relative mt-6 min-h-[150px]">
                  <span className="life-typing absolute left-0 top-1 flex gap-2" aria-hidden>
                    {[0, 1, 2].map((i) => <span key={i} className="h-3 w-3 rounded-full" style={{ background: INK3 }} />)}
                  </span>
                  <p className="life-msg text-[23px] leading-[1.55] opacity-0">
                    We stream films and series to 22 Arab countries. Finance, marketing and operations each have their own numbers, and they never agree. Before the next Ramadan, we need answers we can trust:
                  </p>
                </div>
              </div>
              <div className="mt-5 space-y-3">
                {["Why do so many people cancel right after Eid?", "What did the Cairo outage really cost us?", "Which shows are worth what we pay for them?"].map((q, i) => (
                  <p key={q} className="life-q flex w-fit items-baseline gap-4 rounded-[22px] rounded-bl-[6px] px-6 py-3 text-[22px] font-medium opacity-0" style={{ background: "#ffffff", boxShadow: "0 1px 2px rgba(6,40,34,0.06)" }}>
                    <span className="tabular-nums" style={{ color: GREEN_TEXT }}>{i + 1}</span>{q}
                  </p>
                ))}
              </div>
            </div>
          </S>

          <S from={2} className="left-[90px] top-[100px] w-[640px]">
            <Kicker>The client</Kicker>
            <Head>Sahra, in numbers</Head>
            <dl className="mt-8 grid grid-cols-2 gap-5">
              {[
                { v: <Num v={22} />, l: "markets, from Rabat to Muscat" },
                { v: <Num v={data.subscribers} />, l: "subscribers today" },
                { v: <Num v={data.sessions} f="m" />, l: "viewing sessions recorded" },
                { v: <>3</>, l: "Ramadans of history to compare" },
              ].map((x, i) => (
                <div key={i} className={`rv ${i === 0 ? "glass-vivid" : "card"} flex h-[190px] flex-col justify-between rounded-[28px] p-6`}>
                  <dd className="text-[20px] leading-snug" style={{ color: i === 0 ? "#ffffff" : INK2 }}>{x.l}</dd>
                  <dt className="text-[58px] font-semibold leading-none tracking-[-0.02em] tabular-nums">{x.v}</dt>
                </div>
              ))}
            </dl>
          </S>

          {/* ───────────── Act II · the mess ───────────── */}
          <S from={3} className="inset-0">
            <div className="absolute left-[110px] top-[88px] w-[1300px]">
              <Kicker>Act II · The mess</Kicker>
              <Head size={68}>First, we opened every drawer</Head>
              <p className="rv mt-4 text-[25px]" style={{ color: INK2 }}>Six systems, built by six teams, in six formats. Nobody had ever put them side by side.</p>
            </div>
            {SOURCES.map((s) => (
              <div key={s.name} className="rv absolute rounded-[24px] border p-6" style={{ left: s.x, top: s.y, width: 420, height: 220, background: "rgba(255,255,255,0.55)", borderColor: "rgba(255,255,255,0.9)", boxShadow: "0 1px 2px rgba(6,40,34,0.05), 0 12px 32px -14px rgba(6,40,34,0.18)" }}>
                <p className="text-[26px] font-medium">{s.name}</p>
                <p className="mt-1 text-[19px]" style={{ color: INK2 }}>{s.what}</p>
              </div>
            ))}
            <div className="absolute bottom-[70px] left-[110px]"><Term>data sources, copied as they are into a staging area</Term></div>
          </S>

          <S from={4} className="inset-0">
            <div className="absolute left-[110px] top-[88px] w-[760px]">
              <Kicker>What we found inside</Kicker>
              <Head size={68}><Num v={data.spellingCount} /> ways to write 22 countries</Head>
              <ul className="mt-10 space-y-5 text-[24px]" style={{ color: INK2 }}>
                <li className="rv"><Mono>12,50</Mono> instead of <Mono>12.50</Mono> in <Num v={data.commaAmounts} /> payments</li>
                <li className="rv"><Mono>&quot;  ALGIERS &quot;</Mono> instead of <Mono>Algiers</Mono> in <Num v={data.messyCities} /> customer records</li>
                <li className="rv">The same viewing session sent twice</li>
                <li className="rv">A film watched for <Mono>−3</Mono> minutes</li>
              </ul>
            </div>
            <div className="absolute right-[110px] top-[150px] h-[560px] w-[620px]">
              {data.dzSpellings.map((s, i) => {
                const a = (i / Math.max(1, data.dzSpellings.length)) * Math.PI * 2;
                return (
                  <span key={s} className="rv absolute" style={{ left: Math.round(290 + Math.cos(a) * 230 - 50), top: Math.round(240 + Math.sin(a) * 210 - 20) }}>
                    <span className="life-chip block whitespace-nowrap rounded-full border px-5 py-1.5 text-[22px]" dir="auto" style={{ background: "#ffffff", borderColor: LINE }}>{s}</span>
                  </span>
                );
              })}
              <span className="life-dz rv glass-dark absolute left-[244px] top-[212px] rounded-full px-8 py-3 font-mono text-[32px] font-medium">DZ</span>
              <p className="life-dz-caption absolute left-0 right-0 top-[300px] text-center text-[21px] opacity-0" style={{ color: INK2 }}>
                {data.dzSpellings.length} spellings, one code
              </p>
            </div>
            <div className="absolute bottom-[70px] left-[110px]"><Term>data quality</Term></div>
          </S>

          <S from={5} className="inset-0">
            <div className="absolute left-[110px] top-[80px] w-[1380px]">
              <Kicker>The fix</Kicker>
              <Head size={58}>A filter that never throws anything away in silence</Head>
            </div>
            <div className="absolute left-[110px] top-[330px] w-[500px] space-y-2 text-[22px]" style={{ color: INK2 }}>
              <p className="rv text-[48px] font-semibold" style={{ color: INK }}><Num v={data.etlIn} f="m" /></p>
              <p className="rv">raw viewing sessions in, from the staging area</p>
              <p className="rv pt-6 text-[20px] leading-[1.5]">Each row is typed, cleaned and matched to its country, city, customer and title, or refused.</p>
            </div>
            <p className="rv absolute left-[822px] top-[262px] text-[19px] font-medium" style={{ color: GREEN_TEXT }}>ETL in PL/pgSQL, inside PostgreSQL</p>
            <div className="absolute left-[900px] top-[540px] w-[600px] text-[22px]" style={{ color: INK2 }}>
              <p className="rv"><b className="text-[48px] font-semibold" style={{ color: GREEN_TEXT }}><Num v={data.etlOut} f="m" /></b> clean sessions reach the warehouse</p>
              <p className="rv mt-2 text-[16px] leading-[1.45]" style={{ color: INK2 }}>The whole warehouse holds <Num v={data.warehouseRows} f="m" /> rows: the ETL also builds rows of its own (daily subscriber snapshot, customer history, calendar) and adds a day every night.</p>
            </div>
            <div className="absolute left-[960px] top-[680px] w-[560px]">
              <p className="rv text-[22px]"><b className="font-semibold" style={{ color: CORAL_TEXT }}><Num v={data.rejected} /></b> sessions refused, each kept with its reason:</p>
              <p className="rv mt-1 text-[18px]" style={{ color: INK2 }}>{reasons.map((r) => `${r.reason} (${fmt(r.n)})`).join(" · ")}</p>
            </div>
            <div className="absolute bottom-[70px] left-[110px]"><Term>ETL: extract, transform, load</Term></div>
          </S>

          {/* ───────────── Act III · the warehouse ───────────── */}
          <S from={6} className="inset-0">
            <div className="absolute left-[70px] top-[88px] w-[1300px]">
              <Kicker>Act III · The warehouse</Kicker>
              <Head size={68}>Then we built the house</Head>
              <p className="rv mt-4 text-[25px]" style={{ color: INK2 }}>Data moves in one direction only, and every step leaves a trace.</p>
            </div>
            {PIPE.map((p, i) => (
              <div key={p.name} className="rv absolute rounded-[24px] border p-5"
                style={{ left: PIPE_X(i), top: 360, width: 224, height: 340, background: i === 3 ? "rgba(34,197,94,0.10)" : "rgba(255,255,255,0.55)", borderColor: i === 3 ? VIVID : "rgba(255,255,255,0.9)", borderWidth: i === 3 ? 2 : 1, boxShadow: "0 1px 2px rgba(6,40,34,0.05), 0 12px 32px -14px rgba(6,40,34,0.18)" }}>
                <p className="text-[24px] font-medium">{p.name}</p>
                <p className="mt-1 text-[18px] leading-[1.4]" style={{ color: INK2 }}>{p.what}</p>
              </div>
            ))}
            <div className="absolute bottom-[70px] left-[70px]"><Term>staging, ETL, data warehouse, data marts</Term></div>
          </S>

          <S from={7} className="inset-0">
            <div className="absolute left-[110px] top-[88px] w-[560px]">
              <Kicker>The model</Kicker>
              <Head size={64}>Five facts, ten dimensions</Head>
              <p className="rv mt-8 text-[23px] leading-[1.5]" style={{ color: INK2 }}><b className="font-semibold" style={{ color: INK }}>A fact</b> is something that happened: a viewing session, a payment, a server hour, an incident, a day of subscriptions.</p>
              <p className="rv mt-5 text-[23px] leading-[1.5]" style={{ color: INK2 }}><b className="font-semibold" style={{ color: INK }}>A dimension</b> describes it: when, where, who, what, on which device.</p>
              <p className="rv mt-5 text-[23px] leading-[1.5]" style={{ color: INK2 }}>The facts share their dimensions, so finance and audience finally talk about the same day and the same country.</p>
              <div className="mt-8"><Term>constellation schema</Term></div>
            </div>
            {Object.entries(FACT_POS).map(([f, p]) => (
              <div key={f} className="rv absolute -translate-x-1/2 text-center" style={{ left: p.x, top: p.y + p.r + 10 }}>
                <p className="whitespace-nowrap text-[20px] font-semibold">{f.replace("_", " ")}</p>
                <p className="text-[16px] tabular-nums" style={{ color: INK3 }}>{fmt(facts[`fact_${f}`] ?? 0)} rows</p>
              </div>
            ))}
          </S>

          <S from={8} className="inset-0">
            <div className="absolute left-[110px] top-[88px] w-[1300px]">
              <Kicker>Speed</Kicker>
              <Head size={68}>We prepare the answers before anyone asks</Head>
            </div>
            <p className="rv absolute left-[130px] top-[690px] w-[580px] text-[22px]" style={{ color: INK2 }}>Without preparation, a monthly chart reads <b className="font-semibold" style={{ color: INK }}><Num v={data.sessions} f="m" /></b> sessions.</p>
            <div className="absolute left-[980px] top-[620px] w-[520px] text-[22px]" style={{ color: INK2 }}>
              <p className="rv">A materialized view reads <b className="font-semibold" style={{ color: INK }}><Num v={data.mvRows} /></b> rows, ready since the last load.</p>
              <p className="rv mt-4 text-[54px] font-semibold" style={{ color: GREEN_TEXT }}><Num v={Math.round(data.sessions / Math.max(1, data.mvRows))} />× less to read</p>
            </div>
            <div className="absolute bottom-[70px] left-[110px]"><Term>materialized views, {data.marts} data marts</Term></div>
          </S>

          <S from={9} className="inset-0">
            <div className="absolute left-[110px] top-[88px] w-[1300px]">
              <Kicker>Speed, again</Kicker>
              <Head size={68}>Every month has its own drawer</Head>
              <p className="rv mt-4 text-[25px]" style={{ color: INK2 }}>A question about one day opens one drawer out of <Num v={data.partitions} />, not the whole cabinet.</p>
            </div>
            <p className="life-drawer-label absolute text-[19px] font-medium opacity-0" style={{ left: litDrawer.x - 20, top: litDrawer.y + litDrawer.h + 10, color: GREEN_TEXT }}>one month, opened</p>
            <div className="absolute bottom-[70px] left-[110px]"><Term>range partitioning and BRIN indexes</Term></div>
          </S>

          <S from={10} className="inset-0">
            <div className="absolute left-[110px] top-[88px] w-[1300px]">
              <Kicker>The rule people get wrong</Kicker>
              <Head size={68}>Some numbers must never be added</Head>
            </div>
            <div className="absolute left-[110px] top-[300px] grid w-[1380px] grid-cols-3">
              {[
                { t: "Hours watched", tag: "Additive", c: GREEN_TEXT, body: "Add them any way you like: by day, by country, by film." },
                { t: "Subscribers", tag: "Semi-additive", c: GOLD_TEXT, body: `Add across countries, never across days. ${fmt(data.subscribers)} on Monday plus ${fmt(data.subscribers + 4)} on Tuesday is not ${fmt(data.subscribers * 2 + 4)} people.` },
                { t: "Completion rate", tag: "Non-additive", c: CORAL_TEXT, body: "Never add a percentage. 64% plus 70% is not 134%: recompute it from the sessions." },
              ].map((c, i) => (
                <div key={c.t} className={`rv ${i ? "border-l pl-10" : ""} pr-10`} style={{ borderColor: HAIR }}>
                  <p className="border-t-[4px] pt-5 text-[19px] font-semibold" style={{ borderColor: c.c, color: c.c }}>{c.tag}</p>
                  <p className="mt-3 text-[38px] font-semibold leading-tight">{c.t}</p>
                  <p className="mt-4 text-[22px] leading-[1.5]" style={{ color: INK2 }}>{c.body}</p>
                </div>
              ))}
            </div>
            <p className="rv absolute left-[110px] top-[720px] w-[1300px] text-[23px]" style={{ color: INK2 }}>The warehouse writes these rules down in a catalogue, so our AI assistant refuses a wrong sum instead of answering it.</p>
          </S>

          {/* ───────────── Act IV · what the data said ───────────── */}
          <S from={11} className="inset-0">
            <div className="absolute left-[110px] top-[80px] w-[1000px]">
              <Kicker>Act IV · Finding 1</Kicker>
              <Head size={68}>Ramadan is Sahra&apos;s prime time</Head>
              <p className="rv mt-3 text-[24px]" style={{ color: INK2 }}>Viewing per week over three years. Each gold dot is a week of Ramadan.</p>
            </div>
            <div className="absolute right-[110px] top-[86px] text-right">
              <p className="rv text-[96px] font-semibold leading-none" style={{ color: GOLD_TEXT }}>{ram?.figure}</p>
              <p className="rv mt-2 text-[21px]" style={{ color: INK2 }}>sessions a day, vs a normal day</p>
            </div>
          </S>

          <S from={12} className="inset-0">
            <div className="absolute left-[110px] top-[80px] w-[1380px]">
              <Kicker>Finding 2</Kicker>
              <Head size={68}>At sunset, Sahra goes quiet</Head>
              <p className="rv mt-3 max-w-[1200px] text-[24px]" style={{ color: INK2 }}>
                In Ramadan, viewing almost stops at Iftar ({ram?.v.iftar} sessions from 18:00 to 20:00) and explodes after Taraweeh ({ram?.v.other} from 21:00 to midnight).
              </p>
            </div>
            <div className="rv absolute left-[110px] top-[312px] flex gap-8 text-[19px]" style={{ color: INK2 }}>
              <span className="flex items-center gap-2"><span className="h-3.5 w-3.5 rounded-full" style={{ background: GOLD }} />Ramadan</span>
              <span className="flex items-center gap-2"><span className="h-3.5 w-3.5 rounded-full" style={{ background: MIST }} />Rest of the year</span>
            </div>
          </S>

          <S from={13} className="inset-0">
            <div className="absolute left-[110px] top-[80px] w-[880px]">
              <Kicker>Finding 3 · the first question</Kicker>
              <Head size={64}>They came for Ramadan. They leave with Eid</Head>
              <p className="rv mt-3 text-[23px]" style={{ color: INK2 }}>Voluntary cancellations per day around Eid al-Fitr {data.eidYear}.</p>
            </div>
            <div className="absolute right-[110px] top-[86px] w-[460px] text-right">
              <p className="rv text-[96px] font-semibold leading-none" style={{ color: CORAL_TEXT }}>{eid?.figure}</p>
              <p className="rv mt-2 text-[21px]" style={{ color: INK2 }}>cancellations in Eid week, vs a normal week</p>
            </div>
            <p className="rv absolute right-[110px] top-[262px] w-[460px] border-l-[4px] pl-5 text-[21px] font-medium leading-[1.4]" style={{ borderColor: VIVID }}>
              Our advice: make the retention offer on the last night of Ramadan, not after Eid
            </p>
          </S>

          <S from={14} className="inset-0">
            <div className="absolute left-[110px] top-[110px] w-[620px]">
              <Kicker>Finding 4 · the second question</Kicker>
              <Head size={64}>The night {String(out?.v.server ?? "")} went dark</Head>
              <p className="rv mt-4 text-[23px]" style={{ color: INK2 }}>A server in Cairo, during a season finale.</p>
              <dl className="mt-8 grid grid-cols-2 gap-5">
                {[
                  { v: out?.figure, l: "customers hit" },
                  { v: `$${out?.v.risk}`, l: "monthly revenue at risk" },
                  { v: `${out?.v.mttd} min`, l: "before anyone noticed" },
                  { v: `${out?.v.mttr} min`, l: "before it was fixed" },
                ].map((x) => (
                  <div key={x.l} className="rv card rounded-[28px] p-6">
                    <dd className="text-[19px]" style={{ color: INK2 }}>{x.l}</dd>
                    <dt className="mt-3 text-[48px] font-semibold leading-none tracking-[-0.02em] tabular-nums" style={{ color: CORAL_TEXT }}>{x.v}</dt>
                  </div>
                ))}
              </dl>
            </div>
          </S>

          <S from={15} className="inset-0">
            <div className="absolute left-[110px] top-[88px] w-[1300px]">
              <Kicker>Finding 5 · the third question, and two nobody asked</Kicker>
              <Head size={68}>Three quieter problems</Head>
            </div>
            <div className="absolute left-[110px] top-[290px] grid w-[1380px] grid-cols-3 gap-6">
              {[
                { k: "Payments in Algeria", f: car?.figure, l: `of carrier payments failed at the peak (${car?.v.month})`, b: `Normally ${car?.v.base}. These customers never chose to leave.` },
                { k: "Android TV app 5.2", f: tv?.figure, l: `to start a video, vs ${tv?.v.good} s on other TVs`, b: `Viewers finish ${tv?.v.c} of what they start, vs ${tv?.v.ok} elsewhere.` },
                { k: "Zombie titles", f: zom?.figure, l: `of licences for ${zom?.v.n} titles`, b: `Watched for ${zom?.v.h} hours in total.` },
              ].map((c, i) => (
                <div key={c.k} className="rv card rounded-[28px] p-8">
                  <p className="text-[20px] font-semibold" style={{ color: GREEN_TEXT }}>{c.k}</p>
                  <p className="mt-5 text-[80px] font-semibold leading-none tracking-[-0.02em] tabular-nums">{c.f}</p>
                  <p className="mt-4 text-[22px] font-medium">{c.l}</p>
                  <p className="mt-4 text-[21px] leading-[1.5]" style={{ color: INK2 }}>{c.b}</p>
                </div>
              ))}
            </div>
          </S>

          {/* ───────────── Act V · the hand-over ───────────── */}
          <S from={16} className="inset-0">
            <div className="absolute left-[800px] top-[96px] w-[700px]">
              <Kicker>Act V · The hand-over</Kicker>
              <Head size={64}>Then we gave Sahra its data back</Head>
              <div className="mt-10 space-y-5">
                {[
                  { t: "A dashboard", b: "Seven pages, one per team. Every number opens the SQL that produced it." },
                  { t: "Ask Sahra", b: "Ask in Arabic, French or English. It writes the SQL, checks it, and answers." },
                  { t: "Connect your AI", b: "Any AI assistant can read the warehouse, read-only, through MCP." },
                  { t: "A Telegram bot", b: "A morning briefing and alerts, before the first meeting." },
                ].map((x) => (
                  <div key={x.t} className="rv border-t pt-4" style={{ borderColor: HAIR }}>
                    <p className="text-[26px] font-semibold">{x.t}</p>
                    <p className="text-[20px]" style={{ color: INK2 }}>{x.b}</p>
                  </div>
                ))}
              </div>
            </div>
          </S>

          <S from={17} className="inset-0">
            <div className="absolute left-[800px] top-[236px] w-[700px] text-white">
              <p className="rv mb-4 text-[20px]" style={{ color: SIDE_INK2 }}>Live</p>
              <h2 className="split font-semibold" style={{ fontSize: 108, lineHeight: 1, letterSpacing: "-0.03em" }}>Let&apos;s open it</h2>
              <p className="rv mt-6 text-[25px]" style={{ color: SIDE_INK2 }}>The same warehouse produced every number in this presentation.</p>
              <a href="/" target="_blank" rel="noopener" className="rv pointer-events-auto mt-12 inline-flex items-center gap-3 rounded-full px-9 py-5 text-[26px] font-semibold transition-colors hover:bg-[#16a34a]" style={{ background: VIVID, color: INK }}>
                sahra-seen-chart.vercel.app <ArrowUpRight size={28} strokeWidth={1.75} aria-hidden />
              </a>
            </div>
          </S>

          <S from={18} className="inset-0">
            <div className="absolute left-[110px] top-[88px] w-[1300px]">
              <Kicker>Our recommendations</Kicker>
              <Head size={68}>What Sahra can do on Monday</Head>
            </div>
            <ol className="absolute left-[110px] top-[290px] w-[1380px] space-y-7">
              {[
                { t: "Move the retention offer to the last night of Ramadan", b: `Cancellations are ${eid?.figure} higher in Eid week.` },
                { t: "Retry failed carrier payments in Algeria before counting them as churn", b: `${car?.figure} of them failed at the peak; these customers never chose to leave.` },
                { t: "Patch Android TV 5.2, and renegotiate the zombie licences", b: `${tv?.figure} to start a video; ${zom?.figure} spent on ${zom?.v.n} titles almost nobody watches.` },
              ].map((x, i) => (
                <li key={i} className="rv flex gap-8 border-t pt-6" style={{ borderColor: HAIR }}>
                  <span className="glass-vivid grid h-[60px] w-[60px] shrink-0 place-items-center rounded-full text-[30px] font-semibold">{i + 1}</span>
                  <div><p className="text-[32px] font-semibold leading-tight">{x.t}</p><p className="mt-2 text-[21px]" style={{ color: INK2 }}>{x.b}</p></div>
                </li>
              ))}
            </ol>
            <p className="rv absolute bottom-[96px] left-[110px] text-[20px]" style={{ color: INK3 }}>Every recommendation links back to a query anyone can run again.</p>
          </S>

          <S from={19} className="inset-0">
            <div className="absolute inset-x-0 top-[500px] text-center text-white">
              <h2 className="split font-semibold" style={{ fontSize: 120, lineHeight: 1, letterSpacing: "-0.03em" }}>Thank you</h2>
              <p className="rv mt-6 text-[30px]" style={{ color: SIDE_INK2 }}>Questions are welcome</p>
              <p className="rv mt-12 text-[20px] font-medium">{TEAM.map((t) => t.name).join("  ·  ")}</p>
              <p className="rv mt-3 font-mono text-[18px]" style={{ color: VIVID }}>sahra-seen-chart.vercel.app</p>
            </div>
          </S>

          {/* ───────────── the footer: act, position, navigator ───────────── */}
          <div className="absolute inset-x-[48px] bottom-[6px] flex h-[32px] items-center justify-between text-[16px]" style={{ color: SIDE_INK2 }}>
            <span>{act.n} · {act.title}</span>
            <span className="flex items-center gap-4">
              <span className="tabular-nums">{step + 1} / {STEPS.length}</span>
              <button type="button" onClick={() => setNav((x) => !x)} className="grid h-8 w-8 place-items-center rounded-full text-white transition-colors hover:bg-white/15" aria-label="All slides (S)" title="All slides (S)">
                <LayoutGrid size={18} strokeWidth={1.75} />
              </button>
            </span>
          </div>
          <div className="absolute inset-x-0 bottom-0 h-[4px]" style={{ background: "rgba(255,255,255,0.12)" }}>
            <div className="h-full transition-[width] duration-500" style={{ width: `${(step / LAST) * 100}%`, background: VIVID }} />
          </div>
        </div>
      </div>

      {/* the slide navigator, like PowerPoint's slide pane: S, or the button in the footer */}
      <aside className={`fixed inset-y-0 left-0 z-50 flex w-[340px] flex-col border-r transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${nav ? "translate-x-0" : "-translate-x-full"}`}
        style={{ background: "rgba(255,255,255,0.86)", backdropFilter: "blur(24px) saturate(180%)", borderColor: "rgba(255,255,255,0.7)", boxShadow: nav ? "0 18px 40px -12px rgba(6,40,34,0.35)" : "none" }} aria-hidden={!nav}>
        <div className="flex h-14 items-center justify-between border-b px-5" style={{ borderColor: HAIR }}>
          <p className="text-[15px] font-semibold">Slides</p>
          <button type="button" onClick={() => setNav(false)} className="grid h-8 w-8 place-items-center rounded-[8px] hover:bg-[#e7f1ec]" aria-label="Close"><X size={18} strokeWidth={1.75} /></button>
        </div>
        <nav className="flex-1 overflow-y-auto px-3 py-3">
          {ACTS.map((a, ai) => (
            <div key={a.n} className={ai ? "mt-5" : ""}>
              <p className="mb-2 px-3 text-[13px]" style={{ color: INK3 }}>{a.n} · {a.title}</p>
              {STEPS.map((s, i) => s.act !== ai ? null : (
                <button key={s.id} type="button" onClick={() => { goRef.current(i); setNav(false); }}
                  className="flex h-9 w-full items-center gap-3 rounded-full px-3 text-left text-[14px] transition-colors hover:bg-[#e7f1ec]"
                  style={i === step ? { background: SOFT, color: GREEN_TEXT, fontWeight: 600 } : undefined}>
                  <span className="w-6 font-mono text-[12px] tabular-nums" style={{ color: INK3 }}>{i + 1}</span>
                  <span className="truncate">{s.title}</span>
                </button>
              ))}
            </div>
          ))}
        </nav>
        <p className="border-t px-5 py-3 text-[12px]" style={{ color: INK3, borderColor: HAIR }}>S slides · N notes · F full screen</p>
      </aside>

      {/* speaker notes in Arabic, on N: the speaker's name lives here, not on the slide */}
      {notes && (
        <aside dir="rtl" lang="ar" className="fixed bottom-6 right-6 z-50 max-h-[70vh] w-[560px] overflow-y-auto rounded-[24px] border p-6"
          style={{ background: "rgba(255,255,255,0.9)", backdropFilter: "blur(24px) saturate(180%)", borderColor: "rgba(255,255,255,0.7)", boxShadow: "0 18px 40px -12px rgba(6,40,34,0.35)", fontFamily: "var(--font-arabic), system-ui, sans-serif", color: INK }}>
          <div className="mb-4 flex items-baseline justify-between gap-4 border-b pb-3" style={{ borderColor: HAIR }}>
            <p className="text-[19px] font-semibold">{TEAM[act.speaker].ar}</p>
            <p className="text-[14px]" style={{ color: INK3 }}>{ACTS[cur.act].ar} · نحو {cur.secs >= 60 ? `${Math.round(cur.secs / 6) / 10} د` : `${Math.round(cur.secs / 5) * 5} ث`} · N للإخفاء</p>
          </div>
          {cur.cue && <p className="mb-4 rounded-[14px] px-4 py-3 text-[15px] leading-[1.7]" style={{ background: SOFT, color: GREEN_TEXT }}>{cur.cue}</p>}
          <div className="space-y-3 text-[18px] leading-[1.9]">{cur.script.map((n) => <p key={n}>{n}</p>)}</div>
        </aside>
      )}
    </div>
  );
}

/** What each scene does in real time once it has landed. Every timeline starts from the scene's resting state. */
function makeLife(root: HTMLElement): Record<number, () => gsap.core.Timeline> {
  const q = <T extends Element = HTMLElement>(s: string) => Array.from(root.querySelectorAll<T>(s));
  return {
    // the message is typed, then its three questions arrive one by one
    1: () => gsap.timeline()
      .set(q(".life-typing"), { autoAlpha: 1 })
      .fromTo(q(".life-typing span"), { y: 0 }, { y: -6, duration: 0.25, stagger: 0.12, yoyo: true, repeat: 3, ease: "sine.inOut" })
      .set(q(".life-typing"), { autoAlpha: 0 })
      .fromTo(q(".life-msg"), { autoAlpha: 0, y: 8 }, { autoAlpha: 1, y: 0, duration: 0.45, ease: "power3.out" })
      .fromTo(q(".life-q"), { autoAlpha: 0, y: 14 }, { autoAlpha: 1, y: 0, duration: 0.4, stagger: 0.6, ease: "power3.out" }, "+=0.5"),
    // the capitals light up, west to east
    2: () => gsap.timeline().fromTo(q(".life-ring"), { attr: { r: 7 }, opacity: 0.9 }, { attr: { r: 30 }, opacity: 0, duration: 1.2, stagger: 0.07, ease: "power2.out" }),
    // every way of writing Algeria collapses into one code
    4: () => {
      const dz = q(".life-dz")[0].getBoundingClientRect();
      const k = dz.width / q(".life-dz")[0].offsetWidth || 1;
      const tl = gsap.timeline({ delay: 0.8 });
      q(".life-chip").forEach((c, i) => {
        const r = c.getBoundingClientRect();
        tl.to(c, { x: (dz.left + dz.width / 2 - (r.left + r.width / 2)) / k, y: (dz.top + dz.height / 2 - (r.top + r.height / 2)) / k, scale: 0.5, autoAlpha: 0, duration: 0.6, ease: "power3.in" }, i * 0.12);
      });
      return tl.to(q(".life-dz"), { scale: 1.12, duration: 0.15, yoyo: true, repeat: 1, ease: "power2.out" })
        .fromTo(q(".life-dz-caption"), { autoAlpha: 0, y: 8 }, { autoAlpha: 1, y: 0, duration: 0.4, ease: "power3.out" });
    },
    // rows keep flowing through the filter: clean ones to the warehouse, dirty ones to the bin
    5: () => {
      const tl = gsap.timeline();
      q<SVGCircleElement>(".life-row").forEach((c, i) => {
        const bad = c.dataset.bad === "1", y = +c.dataset.y!;
        const one = gsap.timeline({ repeat: -1, delay: i * 0.33, repeatDelay: 0.4 })
          .fromTo(c, { attr: { cx: 560, cy: y }, opacity: 0 }, { attr: { cx: 800 }, opacity: 1, duration: 1, ease: "power1.in" })
          .to(c, bad
            ? { attr: { cx: +c.dataset.bx!, cy: 750 }, duration: 0.7, ease: "power2.in" }
            : { attr: { cx: +c.dataset.tx!, cy: +c.dataset.ty! }, duration: 0.9, ease: "power2.out" })
          .to(c, { opacity: 0, duration: 0.25 });
        tl.add(one, 0);
      });
      return tl;
    },
    // a few rows travel the building from the dock to the shop window
    6: () => {
      const tl = gsap.timeline();
      q<SVGCircleElement>(".life-packet").forEach((c, i) => {
        tl.add(gsap.timeline({ repeat: -1, delay: i * 1.4, repeatDelay: 0.3 })
          .fromTo(c, { attr: { cx: PIPE_X(0) + 111 }, opacity: 0 }, { opacity: 1, duration: 0.2 })
          .to(c, { attr: { cx: PIPE_X(5) + 111 }, duration: 3.6, ease: "none" })
          .to(c, { opacity: 0, duration: 0.2 }), 0);
      });
      return tl;
    },
    // queries run along the links: each fact reaching the dimensions it shares
    7: () => {
      const tl = gsap.timeline();
      q<SVGLineElement>(".life-pulse").forEach((l, i) => {
        tl.add(gsap.timeline({ repeat: -1, delay: (i % 7) * 0.45, repeatDelay: 1.2 + (i % 4) * 0.5 })
          .set(l, { opacity: 1 })
          .fromTo(l, { drawSVG: "0% 0%" }, { drawSVG: "0% 18%", duration: 0.3, ease: "none" })
          .to(l, { drawSVG: "82% 100%", duration: 0.8, ease: "none" })
          .to(l, { drawSVG: "100% 100%", duration: 0.25, ease: "none" })
          .set(l, { opacity: 0 }), 0);
      });
      return tl;
    },
    // the one month the question needs slides out of the cabinet
    9: () => gsap.timeline({ delay: 0.3 })
      .to(q(".life-drawer"), { y: -18, duration: 0.6, ease: "power3.out" })
      .fromTo(q(".life-drawer-label"), { autoAlpha: 0, y: 6 }, { autoAlpha: 1, y: 0, duration: 0.4 }, "-=0.2"),
    // the sun sets at Iftar, the crescent rises after Taraweeh
    12: () => gsap.timeline({ delay: 0.3 })
      .fromTo(q(".life-sun"), { attr: { cx: HOUR_X(14), cy: 420 }, opacity: 0 }, { opacity: 1, duration: 0.3 })
      .to(q(".life-sun"), { attr: { cx: HOUR_X(18.5), cy: 812 }, duration: 2.2, ease: "sine.in" })
      .to(q(".life-sun"), { opacity: 0, duration: 0.3 }, "-=0.3")
      .fromTo(q(".life-moon"), { opacity: 0, y: 20 }, { opacity: 1, y: 0, duration: 0.8, ease: "power3.out" }, "+=0.4"),
    // the incident is still on: Cairo keeps signalling
    14: () => gsap.timeline().fromTo(q(".life-alarm"), { attr: { r: 16 }, opacity: 0.9 }, { attr: { r: 64 }, opacity: 0, duration: 1.8, stagger: 0.6, repeat: -1, ease: "power2.out" }),
  };
}

function Mono({ children }: { children: React.ReactNode }) {
  return <b className="rounded-[4px] px-1.5 font-mono text-[0.92em] font-normal" style={{ background: RAISED, color: INK }}>{children}</b>;
}
function Keycap({ children }: { children: React.ReactNode }) {
  return <span className="liquid inline-grid h-8 min-w-8 place-items-center rounded-[8px] px-2 font-mono text-[16px] text-white">{children}</span>;
}

function MapShapes({ data, dim = false }: { data: DeckData; dim?: boolean }) {
  return (
    <g transform={`translate(${MAP.x} ${MAP.y}) scale(${MAP.s})`}>
      {data.shapes.map((s, i) => (
        <path key={i} d={s.d} fill={s.code ? (dim ? "#e2ece7" : "#d6f6e2") : "#e6efeb"} stroke="#b3c7bf" strokeWidth={0.8 / MAP.s} />
      ))}
    </g>
  );
}

/** A crescent, as one path. */
function moonPath(cx: number, cy: number, r: number) {
  return `M${cx + r * 0.2} ${cy - r} A${r} ${r} 0 1 0 ${cx + r * 0.2} ${cy + r} A${r * 0.78} ${r * 0.78} 0 1 1 ${cx + r * 0.2} ${cy - r} Z`;
}

function seeded(seed: number) {
  return () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
}

/** Where each Ramadan starts on the weekly chart, as a share of its width. */
function ramadanLabels(weeks: DeckData["weeks"]) {
  const out: { label: string; t: number }[] = [];
  weeks.forEach((w, i) => {
    if (w.r && !weeks[i - 1]?.r) out.push({ label: `Ramadan ${w.d.slice(0, 4)}`, t: (i + 2) / Math.max(1, weeks.length - 1) });
  });
  return out;
}
