"use client";
import { T } from "@/components/i18n/Lang";
import { loc, tr } from "@/lib/i18n/runtime";
import { useState } from "react";
import type { Partition } from "@/lib/warehouse";

const mb = (b: number) => `${(b / (1 << 20)).toFixed(1)} MB`;
const monthOf = (bound: string) => {
  const m = bound.match(/\((\d{4})(\d{2})\d{2}\)/);
  return m ? `${m[1]}-${m[2]}` : "default";
};
const label = (m: string) => (m === "default" ? "default" : new Date(m + "-01T00:00:00Z").toLocaleDateString(loc(), { month: "short", year: "2-digit", timeZone: "UTC" }));

export function Partitions({ partitions }: { partitions: Partition[] }) {
  const parts = partitions.map((p) => ({ ...p, m: monthOf(p.month) })).sort((a, b) => a.m.localeCompare(b.m));
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(1, ...parts.map((p) => p.rows));
  const h = hover != null ? parts[hover] : null;
  return (
    <div>
      <div className="flex h-[120px] items-end gap-[2px]" onMouseLeave={() => setHover(null)} role="img" aria-label="Rows per monthly partition of fact_viewing">
        {parts.map((p, i) => (
          <div key={p.name} className="flex h-full flex-1 items-end" onMouseEnter={() => setHover(i)} onClick={() => setHover(i)}>
            <div className="w-full rounded-t-[3px]" style={{
              height: `${Math.max(2, (p.rows / max) * 100)}%`,
              background: hover === i ? "var(--series-1)" : p.m === "default" ? "var(--ink-3)" : "var(--series-2)",
            }} />
          </div>
        ))}
      </div>
      <div className="mt-1 flex justify-between text-[10.5px] text-ink-3">
        <span>{label(parts[0]?.m ?? "")}</span><span>{label(parts[parts.length - 2]?.m ?? "")}</span><span>{tr("default")}</span>
      </div>
      <div className="mt-2 min-h-[22px] text-[12px]">
        {h ? (
          <span><span className="font-mono">{h.name}</span> · {tr("{n} rows", { n: h.rows.toLocaleString("en-US") })} · {mb(h.bytes)}
            {h.m !== "default" && <span className="text-ink-3"> · {tr("date_key from {d}", { d: h.m.replace("-", "") + "01" })}</span>}</span>
        ) : (
          <span className="text-ink-3"><T>Hover a month. Ramadan months stand out. The default partition catches dates outside every range and stays empty.</T></span>
        )}
      </div>
    </div>
  );
}
