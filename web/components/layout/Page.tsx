import Link from "next/link";
import { ArrowDownRight, ArrowRight, ArrowUpRight, type LucideIcon } from "lucide-react";
import { SqlButton } from "@/components/SqlButton";
import type { SqlDoc } from "@/components/concepts";
import { MiniBars, Ring } from "@/components/overview/Widgets";
import { T } from "@/components/i18n/Lang";

/** Strings are translated; elements (already translated by the caller) pass through. */
const tr = (x: React.ReactNode) => (typeof x === "string" ? <T>{x}</T> : x);

/** Shared building blocks of the Liquid Oasis pages: header, stat tile, stat pill, section heading. */

export type Delta = { text: string; good: boolean | null; dir: "up" | "down" | "flat" };

/** Change between two values: relative (%), in points (rates), or a plain count. */
export function delta(cur: number, prev: number, upIsGood: boolean, kind: "pct" | "pts" | "count" = "pct", digits?: number): Delta {
  const d = kind === "count" ? cur - prev : kind === "pts" ? (cur - prev) * 100 : prev ? (cur / prev - 1) * 100 : 0;
  const flat = kind === "count" ? d === 0 : Math.abs(d) < (kind === "pts" ? 0.02 : 0.5);
  const abs = Math.abs(d);
  const text = kind === "count" ? `${d >= 0 ? "+" : "−"}${abs}` : `${d >= 0 ? "+" : "−"}${abs.toFixed(digits ?? (kind === "pts" ? 2 : 1))}${kind === "pts" ? " pts" : "%"}`;
  return { text, good: flat ? null : d > 0 === upIsGood, dir: flat ? "flat" : d > 0 ? "up" : "down" };
}

export function PageHeader({ eyebrow, icon: Icon, title, lead, actions }: {
  eyebrow: React.ReactNode; icon?: LucideIcon; title: string; lead: React.ReactNode; actions?: { href: string; label: string; icon?: LucideIcon; dark?: boolean }[];
}) {
  return (
    <header className="rise flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        <p className="flex items-center gap-2 text-[13px] text-ink-2">
          {Icon && <span className="grid h-6 w-6 place-items-center rounded-full bg-accent-soft text-amber"><Icon size={13} strokeWidth={2.25} aria-hidden /></span>}
          {tr(eyebrow)}
        </p>
        <h1 className="mt-3 text-[30px] font-semibold leading-[1.1] tracking-[-0.02em] sm:text-[38px]"><T>{title}</T></h1>
        <p className="mt-2 max-w-2xl text-[14.5px] leading-relaxed text-ink-2">{tr(lead)}</p>
      </div>
      {actions && (
        <div className="flex flex-wrap gap-2">
          {actions.map(({ href, label, icon: A, dark }) => (
            <Link key={href} href={href}
              className={dark
                ? "lift flex items-center gap-2 rounded-full bg-side px-4 py-2.5 text-[13.5px] font-medium text-white shadow-[0_10px_24px_-10px_rgba(6,40,34,0.6)] hover:bg-side-2"
                : "card lift flex items-center gap-2 rounded-full! px-4 py-2.5 text-[13.5px] font-medium"}>
              {A && <A size={15} className={dark ? "text-accent" : ""} aria-hidden />} <T>{label}</T>
            </Link>
          ))}
        </div>
      )}
    </header>
  );
}

/** Highlighted part of a header lead. */
export const Hi = ({ children, bad = false }: { children: React.ReactNode; bad?: boolean }) => (
  <span className={`font-semibold tabular ${bad ? "text-critical" : "text-amber"}`}>{children}</span>
);

export function DeltaChip({ d, on = "light" }: { d: Delta; on?: "light" | "vivid" | "dark" }) {
  const Arrow = d.dir === "flat" ? ArrowRight : d.dir === "up" ? ArrowUpRight : ArrowDownRight;
  const cls = on === "vivid" ? "bg-white/20 text-white"
    : on === "dark" ? (d.good === null ? "bg-white/10 text-side-ink-2" : d.good ? "bg-accent/20 text-accent" : "bg-[#ff6b3d]/20 text-[#ff9b7a]")
    : d.good === null ? "bg-ink/5 text-ink-2" : d.good ? "bg-accent-soft text-good" : "bg-[#ffe4da] text-critical";
  return (
    <span className={`inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-[12.5px] font-medium tabular ${cls}`}>
      <Arrow size={13} strokeWidth={2.4} aria-hidden />{d.text.endsWith(" pts") ? <>{d.text.slice(0, -4)} <T>pts</T></> : d.text}
    </span>
  );
}

export function StatTile({ label, value, d, vs, note, hero = false, bars, doc, i = 0 }: {
  label: React.ReactNode; value: string; d?: Delta; vs?: string; note?: React.ReactNode; hero?: boolean; bars?: number[]; doc: SqlDoc; i?: number;
}) {
  const barColor = hero ? "#ffffff" : d?.good === false ? "var(--hot)" : "var(--accent)";
  return (
    <div className={`${hero ? "glass-vivid" : "card"} rise lift flex flex-col rounded-[24px] p-5`} style={{ animationDelay: `${i * 45}ms` }}>
      <div className={`text-[13px] leading-snug ${hero ? "text-white/85" : "text-ink-2"}`}>{tr(label)}</div>
      <div className="mt-2 flex items-end justify-between gap-3">
        <div className="text-[28px] font-semibold leading-none tracking-[-0.02em] tabular sm:text-[30px]">{value}</div>
        {bars && <MiniBars values={bars} color={barColor} muted={hero ? "rgba(255,255,255,0.3)" : undefined} />}
      </div>
      {(d || vs) && (
        <div className="mt-3 flex flex-wrap items-center gap-1.5 text-[12.5px]">
          {d && <DeltaChip d={d} on={hero ? "vivid" : "light"} />}
          {vs && <span className={hero ? "text-white/75" : "text-ink-3"}><T>{vs}</T></span>}
        </div>
      )}
      {note && <p className={`mt-auto pt-3 text-[11.5px] leading-snug ${hero ? "text-white/70" : "text-ink-3"}`}>{tr(note)}</p>}
      <SqlButton tone={hero ? "dark" : "light"} doc={doc} />
    </div>
  );
}

/** A wide pill for a callout number: dark or light glass, with a ring or a big figure on the left. */
export function StatPill({ title, value, body, d, ring, figure, dark = false, href, doc }: {
  title: React.ReactNode; value?: string; body: React.ReactNode; d?: Delta; ring?: { value: number; label: string }; figure?: string; dark?: boolean; href?: string; doc: SqlDoc;
}) {
  const inner = (
    <>
      <p className="text-[15px] font-semibold">{tr(title)}{value && <span className="font-normal tabular"> {value}</span>}</p>
      <p className={`mt-0.5 text-[12.5px] leading-snug ${dark ? "text-side-ink-2" : "text-ink-2"}`}>{tr(body)}</p>
      {d && <div className="mt-1.5"><DeltaChip d={d} on={dark ? "dark" : "light"} /></div>}
    </>
  );
  return (
    <div className={`${dark ? "glass-dark" : "card"} rise flex items-center gap-4 rounded-[32px]! py-3 pb-3! pl-3 pr-16 sm:rounded-[999px]!`}>
      {ring ? (
        <Ring value={ring.value} label={ring.label} color={dark ? "var(--hot)" : "var(--accent)"} track={dark ? "rgba(255,255,255,0.14)" : "rgba(11,43,38,0.08)"} text={dark ? "#fff" : "var(--ink)"} />
      ) : (
        <span className={`grid h-16 min-w-16 shrink-0 place-items-center rounded-full px-3 text-[19px] font-semibold tabular ${dark ? "bg-white/10 text-accent" : "bg-accent-soft text-amber"}`}>{figure}</span>
      )}
      {href ? <Link href={href} className="min-w-0 flex-1">{inner}</Link> : <div className="min-w-0 flex-1">{inner}</div>}
      <SqlButton tone={dark ? "dark" : "light"} doc={doc} />
    </div>
  );
}

export function SectionHead({ title, lead, right }: { title: string; lead?: React.ReactNode; right?: React.ReactNode }) {
  return (
    <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0">
        <h2 className="text-[16px] font-semibold"><T>{title}</T></h2>
        {lead && <p className="mt-1 max-w-3xl text-[13px] leading-relaxed text-ink-2">{tr(lead)}</p>}
      </div>
      {right}
    </div>
  );
}
