import type { MapCountryMonth } from "@/lib/queries";

export type MetricKey = "active" | "revenue" | "watch" | "arpu" | "churnRate" | "errorRate" | "failRate";

export type Metric = {
  key: MetricKey;
  label: string;
  short: string;
  ramp: "amber" | "coral";
  additivity: string;
  value: (r: MapCountryMonth) => number;
  fmt: (v: number) => string;
};

const money = (v: number) => (v >= 1000 ? `$${(v / 1000).toFixed(1)}k` : `$${Math.round(v)}`);
const pct = (d: number) => (v: number) => `${(v * 100).toFixed(d)}%`;

export const METRICS: Metric[] = [
  { key: "active", label: "Subscribers", short: "Subscribers", ramp: "amber", additivity: "Month-end stock · semi-additive",
    value: (r) => r.active, fmt: (v) => Math.round(v).toLocaleString("en-US") },
  { key: "revenue", label: "Revenue collected", short: "Revenue", ramp: "amber", additivity: "Monthly sum, USD · additive",
    value: (r) => r.revenue, fmt: money },
  { key: "watch", label: "Hours watched", short: "Hours", ramp: "amber", additivity: "Monthly sum · additive",
    value: (r) => r.watch, fmt: (v) => Math.round(v).toLocaleString("en-US") },
  { key: "arpu", label: "Revenue per subscriber", short: "ARPU", ramp: "amber", additivity: "MRR ÷ subscribers · non-additive",
    value: (r) => (r.active ? r.mrr / r.active : 0), fmt: (v) => `$${v.toFixed(2)}` },
  { key: "churnRate", label: "Churn rate", short: "Churn", ramp: "coral", additivity: "Cancellations ÷ subscribers · non-additive",
    value: (r) => (r.active ? r.churned / r.active : 0), fmt: pct(1) },
  { key: "errorRate", label: "Playback error rate", short: "Errors", ramp: "coral", additivity: "Failed ÷ all sessions · non-additive",
    value: (r) => r.errorRate, fmt: pct(2) },
  { key: "failRate", label: "Payment failure rate", short: "Pay fails", ramp: "coral", additivity: "Failed ÷ attempted payments · non-additive",
    value: (r) => r.failRate, fmt: pct(1) },
];

/** One-hue sequential ramps on the light map: light ("little") to dark ("a lot"). Vivid green and coral from the design system. */
export const RAMPS: Record<Metric["ramp"], string[]> = {
  amber: ["#e3f8ec", "#bdeed1", "#86e0ad", "#4fcc85", "#22b062", "#14874a", "#0b5e34"],
  coral: ["#ffeee6", "#ffd2bd", "#ffae8c", "#fb8558", "#ec6234", "#c2481e", "#8f3414"],
};

export function hexToRgb(h: string): [number, number, number] {
  const n = parseInt(h.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** Continuous interpolation along a ramp, t in [0,1]. */
export function rampColor(ramp: string[], t: number): [number, number, number] {
  const x = Math.min(Math.max(t, 0), 1) * (ramp.length - 1);
  const i = Math.min(Math.floor(x), ramp.length - 2);
  const f = x - i;
  const a = hexToRgb(ramp[i]);
  const b = hexToRgb(ramp[i + 1]);
  return [0, 1, 2].map((k) => Math.round(a[k] + (b[k] - a[k]) * f)) as [number, number, number];
}
