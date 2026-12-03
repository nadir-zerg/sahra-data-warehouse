import { loc } from "@/lib/i18n/runtime";
export const usd = (v: number) =>
  Math.abs(v) >= 1e6 ? `$${(v / 1e6).toFixed(2)}M` : Math.abs(v) >= 1e4 ? `$${(v / 1e3).toFixed(1)}k` : `$${Math.round(v).toLocaleString("en-US")}`;
export const mLabel = (m: string) =>
  new Date(m + "-01T00:00:00Z").toLocaleDateString(loc(), { month: "short", year: "2-digit", timeZone: "UTC" });
export const mLong = (m: string) =>
  new Date(m + "-01T00:00:00Z").toLocaleDateString(loc(), { month: "long", year: "numeric", timeZone: "UTC" });
