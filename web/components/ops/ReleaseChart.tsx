"use client";
import { T } from "@/components/i18n/Lang";
import { loc, tr } from "@/lib/i18n/runtime";
import { CartesianGrid, Line, LineChart, ReferenceArea, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { ReleasePoint } from "@/lib/ops";

const mLabel = (m: string) => new Date(m + "-01T00:00:00Z").toLocaleDateString(loc(), { month: "short", year: "2-digit", timeZone: "UTC" });

export function ReleaseChart({ series }: { series: ReleasePoint[] }) {
  const with52 = series.filter((p) => p.share52 > 0);
  const band = with52.length ? { from: with52[0].m, to: with52[with52.length - 1].m } : null;
  return (
    <div>
      <div className="mb-2 flex flex-wrap gap-4 text-[12px] text-ink-2">
        <span className="flex items-center gap-1.5"><span className="h-[2px] w-4 rounded bg-[var(--series-1)]" /> <T>Android TV</T></span>
        <span className="flex items-center gap-1.5"><span className="h-[2px] w-4 rounded bg-[var(--ink-3)]" /> <T>Other TVs (Tizen, webOS)</T></span>
        <span className="flex items-center gap-1.5"><span className="h-2.5 w-3 rounded-[2px] bg-[rgba(241,138,89,0.16)]" /> <T>App 5.2 in use</T></span>
      </div>
      <div className="h-[260px]">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={series} margin={{ top: 18, right: 12, bottom: 0, left: -6 }}>
            <CartesianGrid vertical={false} />
            {band && (
              <ReferenceArea x1={band.from} x2={band.to} fill="rgba(241,138,89,0.12)"
                label={{ value: tr("Android TV app 5.2"), position: "insideTop", fill: "var(--ink-2)", fontSize: 11, offset: -14 }} />
            )}
            <XAxis dataKey="m" tickFormatter={mLabel} tickLine={false} axisLine={{ stroke: "var(--axis)" }} minTickGap={36} />
            <YAxis tickLine={false} axisLine={false} width={52} tickFormatter={(v: number) => `${(v / 1000).toFixed(1)} s`} domain={[0, "auto"]} />
            <Tooltip cursor={{ stroke: "var(--ink-3)" }}
              content={({ active, payload }) => {
                if (!active || !payload?.length) return null;
                const p = payload[0].payload as ReleasePoint;
                return (
                  <div className="rounded-xl border border-line bg-surface px-3 py-2 text-[12px] shadow-[0_8px_24px_rgba(31,54,50,0.14)]">
                    <div className="text-ink-2">{mLabel(p.m)} · average startup time</div>
                    <div className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-[var(--series-1)]" /> <T>Android TV</T> <b className="ml-auto pl-3 font-medium tabular">{(p.androidTv / 1000).toFixed(2)} s</b></div>
                    <div className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-[var(--ink-3)]" /> <T>Other TVs</T> <b className="ml-auto pl-3 font-medium tabular">{(p.otherTv / 1000).toFixed(2)} s</b></div>
                    {p.share52 > 0 && <div className="mt-1 text-ink-3">{Math.round(p.share52 * 100)}% of Android TV sessions on app 5.2</div>}
                  </div>
                );
              }} />
            <Line dataKey="otherTv" stroke="var(--ink-3)" strokeWidth={2} dot={false} isAnimationActive={false} />
            <Line dataKey="androidTv" stroke="var(--series-1)" strokeWidth={2} dot={false} isAnimationActive={false}
              activeDot={{ r: 4, fill: "var(--series-1)", stroke: "var(--surface)", strokeWidth: 2 }} />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
