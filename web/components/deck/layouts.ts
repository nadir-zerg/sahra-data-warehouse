import type { DeckData } from "./Deck";
import { STEPS } from "./steps";
import {
  CAPITALS, CORAL, DRAWER, FACT_POS, GOLD, GREEN, H, HOUR_X, INK, LOGO_D, MIST, MOON, PIPE_X, project, SOURCES, W, WEEK_X,
} from "./geometry";

/** One particle on one scene: position, radius, colour, opacity. */
export type P = { x: number; y: number; r: number; c: string; o: number };
export const N = 160;

/** Deterministic randomness, so every rehearsal looks the same. */
function rng(seed: number) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const bad = (i: number) => i % 9 === 4; // about one row in nine is dirty
const hidden = (x = W / 2, y = H / 2): P => ({ x, y, r: 0, c: "#fff", o: 0 });

/** A sunflower disc: evenly packed points inside a circle. */
function sunflower(n: number, cx: number, cy: number, R: number) {
  const out: { x: number; y: number }[] = [];
  for (let k = 0; k < n; k++) {
    const r = R * Math.sqrt((k + 0.5) / n), a = k * 2.39996;
    out.push({ x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) });
  }
  return out;
}

/** Points inside Sahra's symbol, sampled on a canvas. */
function logoPoints(n: number, cx: number, cy: number, size: number) {
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const g = c.getContext("2d")!;
  g.translate(6, -4);
  g.fill(new Path2D(LOGO_D));
  const img = g.getImageData(0, 0, 256, 256).data;
  let pts: { x: number; y: number }[] = [];
  for (let step = 9; step >= 2 && pts.length < n; step--) {
    pts = [];
    for (let y = 0; y < 256; y += step) for (let x = 0; x < 256; x += step) if (img[(y * 256 + x) * 4 + 3] > 128) pts.push({ x, y });
  }
  const stride = pts.length / n;
  const k = size / 256;
  return Array.from({ length: n }, (_, i) => {
    const p = pts[Math.floor(i * stride)] ?? pts[0];
    return { x: cx + (p.x - 128) * k, y: cy + (p.y - 128) * k };
  });
}

export function buildLayouts(d: DeckData): P[][] {
  const r = rng(7);
  // the title: a crescent drawn with the same dots that will become every chart
  const cres = sunflower(1100, 1330, 330, 175).filter((p) => Math.hypot(p.x - 1392, p.y - 282) > 150);
  const title: P[] = Array.from({ length: N }, (_, i) => {
    const p = cres[Math.floor((i * cres.length) / N)];
    return { x: p.x, y: p.y, r: 3.4, c: i % 6 === 0 ? "#ffffff" : MOON, o: i % 6 === 0 ? 0.7 : 1 };
  });
  // text scenes: the dots rest as a dotted rule along the bottom of the page
  const rule: P[] = Array.from({ length: N }, (_, i) => ({ x: 110 + (i / (N - 1)) * 1380, y: 812, r: 2.2, c: MIST, o: 0.7 }));
  const stars = title;
  const caps = CAPITALS.map((c) => ({ code: c.code, ...project(c.lon, c.lat) }));

  const L: Record<string, P[]> = {};
  L.title = title;
  L.call = rule;

  L.market = rule.map((s, i) => (i < caps.length ? { x: caps[i].x, y: caps[i].y, r: 7, c: GREEN, o: 1 } : { ...s, o: 0 }));

  // six messy piles, one per source, each in its own colour
  L.sources = stars.map((_, i) => {
    const s = SOURCES[i % 6];
    return { x: s.x + 40 + r() * 340, y: s.y + 112 + r() * 80, r: 2.5 + r() * 2.5, c: bad(i) ? CORAL : INK, o: bad(i) ? 1 : 0.55 };
  });

  // the unsorted heap
  L.spellings = stars.map((_, i) => ({ x: 120 + r() * 680, y: 600 + r() * 110, r: 2.5 + r() * 2, c: bad(i) ? CORAL : INK, o: bad(i) ? 1 : 0.45 }));

  // the filter: clean rows line up on the right, dirty ones fall into the bin
  let g = 0, b = 0;
  L.filter = stars.map((_, i) => {
    if (bad(i)) { const k = b++; return { x: 694 + (k % 12) * 19, y: 722 + Math.floor(k / 12) * 22, r: 4.5, c: CORAL, o: 1 }; }
    const k = g++; return { x: 900 + (k % 18) * 26, y: 300 + Math.floor(k / 18) * 30, r: 4.5, c: GREEN, o: 1 };
  });

  // the pipeline: rows rest in the warehouse box, refused ones stay in the ETL room
  g = 0; b = 0;
  L.pipeline = stars.map((_, i) => {
    if (bad(i)) { const k = b++; return { x: PIPE_X(2) + 30 + (k % 9) * 19, y: 620 + Math.floor(k / 9) * 20, r: 4, c: CORAL, o: 0.9 }; }
    const k = g++; return { x: PIPE_X(3) + 26 + (k % 12) * 15, y: 520 + Math.floor(k / 12) * 13.5, r: 3.6, c: GREEN, o: 1 };
  });

  // the constellation: each fact table is a disc of rows
  const share: [string, number][] = [["viewing", 60], ["subscription_daily", 25], ["payment", 25], ["server_health", 20], ["incident", 12]];
  const disc: { x: number; y: number }[] = [];
  for (const [f, n] of share) { const p = FACT_POS[f]; disc.push(...sunflower(n, p.x, p.y, p.r - 8)); }
  g = 0;
  L.constellation = stars.map((_, i) => {
    if (bad(i)) return hidden(PIPE_X(2) + 110, 650);
    const p = disc[g++] ?? disc[0];
    return { x: p.x, y: p.y, r: 4, c: i % 5 === 0 ? INK : GREEN, o: 1 };
  });

  // a materialized view: the rows collapse into a small, dense block
  g = 0;
  L.fast = stars.map((_, i) => {
    if (bad(i)) return hidden(1180, 470);
    const k = g++; return { x: 1150 + (k % 12) * 7, y: 440 + Math.floor(k / 12) * 7, r: 2.6, c: GREEN, o: 1 };
  });

  // one drawer opens: the rows of one month
  const lit = DRAWER((d.partitions || 44) - 9);
  g = 0;
  L.drawers = stars.map((_, i) => {
    if (bad(i)) return hidden(lit.x + 50, lit.y + 50);
    const k = g++; return { x: lit.x + 14 + (k % 12) * 6.5, y: lit.y + 30 + Math.floor(k / 12) * 4.2, r: 1.8, c: GREEN, o: 1 };
  });

  L.rules = rule;

  // three years of weekly viewing; Ramadan weeks in gold
  const wk = d.weeks;
  const maxS = Math.max(...wk.map((w) => w.s), 1), minS = Math.min(...wk.map((w) => w.s));
  const wy = (s: number) => 800 - ((s - minS) / Math.max(1, maxS - minS)) * 450;
  L.ramadan = stars.map((_, i) => {
    if (!wk.length) return hidden();
    const k = Math.min(wk.length - 1, Math.round((i / (N - 1)) * (wk.length - 1)));
    const w = wk[k];
    return { x: WEEK_X(k / Math.max(1, wk.length - 1)), y: wy(w.s), r: w.r ? 6 : 3.6, c: w.r ? GOLD : GREEN, o: w.r ? 1 : 0.7 };
  });

  // sessions per hour: Ramadan in gold, the rest of the year in mist
  const hrs = d.hours;
  const maxH = Math.max(...hrs.flatMap((h) => [h.ram, h.normal]), 1);
  const at = (key: "ram" | "normal", t: number) => {
    const x = t * 23, lo = Math.floor(x), hi = Math.min(23, lo + 1), f = x - lo;
    return (hrs[lo]?.[key] ?? 0) * (1 - f) + (hrs[hi]?.[key] ?? 0) * f;
  };
  L.iftar = stars.map((_, i) => {
    const ramCurve = i < N / 2, t = (ramCurve ? i : i - N / 2) / (N / 2 - 1);
    const v = at(ramCurve ? "ram" : "normal", t);
    return { x: HOUR_X(t * 23), y: 800 - (v / maxH) * 440, r: ramCurve ? 5 : 3.4, c: ramCurve ? GOLD : MIST, o: ramCurve ? 1 : 0.8 };
  });

  L.eid = rule;

  // the outage: Cairo in red
  L.outage = rule.map((s, i) => {
    if (i < caps.length) return caps[i].code === "EG" ? { x: caps[i].x, y: caps[i].y, r: 16, c: CORAL, o: 1 } : { x: caps[i].x, y: caps[i].y, r: 5, c: MIST, o: 0.45 };
    return { ...s, o: s.o * 0.2 };
  });

  L.quiet = rule;

  // the hand-over: the rows become Sahra's symbol
  const big = logoPoints(N, 400, 470, 560);
  L.handover = big.map((p) => ({ x: p.x, y: p.y, r: 4.6, c: GOLD, o: 1 }));
  L.live = big.map((p) => ({ x: p.x, y: p.y, r: 4.6, c: MOON, o: 1 }));
  L.monday = rule;
  const small = logoPoints(N, 800, 300, 330);
  L.thanks = small.map((p) => ({ x: p.x, y: p.y, r: 3, c: MOON, o: 1 }));

  return STEPS.map((s) => L[s.id] ?? stars);
}
