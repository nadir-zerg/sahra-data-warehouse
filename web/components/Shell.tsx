"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Globe2, LayoutDashboard, Film, Server, Wallet, Database, MessageCircleQuestion, Plug, FlaskConical, Rows3, Table2 } from "lucide-react";
import { LangMenu, LangProvider, useLang, useT } from "@/components/i18n/Lang";

const NAV = [
  { href: "/", label: "Overview", short: "Home", icon: LayoutDashboard, group: "Dashboard" },
  { href: "/map", label: "Arab World Map", short: "Map", icon: Globe2, group: "Dashboard" },
  { href: "/audience", label: "Audience & Content", short: "Audience", icon: Film, group: "Dashboard" },
  { href: "/operations", label: "Operations", short: "Ops", icon: Server, group: "Dashboard" },
  { href: "/finance", label: "Finance", short: "Finance", icon: Wallet, group: "Dashboard" },
  { href: "/ask", label: "Ask Sahra", short: "Ask", icon: MessageCircleQuestion, group: "AI" },
  { href: "/connect", label: "Connect your AI", short: "Connect", icon: Plug, group: "AI" },
  { href: "/lab", label: "What-If & Chaos", short: "Lab", icon: FlaskConical, group: "Lab" },
  { href: "/warehouse", label: "Under the hood", short: "Engine", icon: Database, group: "Lab" },
  { href: "/warehouse/rows", label: "The biggest table", short: "Rows", icon: Rows3, group: "Lab" },
  { href: "/warehouse/tables", label: "All the tables", short: "Tables", icon: Table2, group: "Lab" },
];
const GROUPS = ["Dashboard", "AI", "Lab"];

/** A gentle displacement map: Chromium bends the backdrop behind .liquid-bend chrome like a lens. */
function LiquidFilter() {
  return (
    <svg width="0" height="0" className="absolute" aria-hidden>
      <filter id="liquid" x="0" y="0" width="100%" height="100%" colorInterpolationFilters="sRGB">
        <feTurbulence type="fractalNoise" baseFrequency="0.008 0.012" numOctaves="2" seed="7" result="n" />
        <feGaussianBlur in="n" stdDeviation="2" result="nb" />
        <feDisplacementMap in="SourceGraphic" in2="nb" scale="18" xChannelSelector="R" yChannelSelector="G" />
      </filter>
    </svg>
  );
}

/** Soft colour inside the content panel, so the glass cards have light to catch. */
function PanelLight() {
  return (
    <div className="panel-light" aria-hidden>
      <i style={{ width: 520, height: 420, left: "-8%", top: "-6%", background: "#9cf0bf" }} />
      <i style={{ width: 460, height: 380, right: "-6%", top: "8%", background: "#ffc9b2" }} />
      <i style={{ width: 520, height: 420, left: "30%", top: "38%", background: "#bfe6ff", opacity: 0.4 }} />
      <i style={{ width: 480, height: 400, right: "4%", bottom: "-4%", background: "#ffe39a", opacity: 0.45 }} />
      <i style={{ width: 420, height: 360, left: "-4%", bottom: "6%", background: "#c9c0ff", opacity: 0.35 }} />
    </div>
  );
}

export function Shell({ children }: { children: React.ReactNode }) {
  return <LangProvider><Frame>{children}</Frame></LangProvider>;
}

function Frame({ children }: { children: React.ReactNode }) {
  const t = useT();
  const { lang } = useLang();
  const path = usePathname();
  // the most specific item wins (/warehouse/rows lights "The biggest table", not "Under the hood")
  const match = NAV.map((i) => i.href).filter((h) => (h === "/" ? path === "/" : path === h || path.startsWith(h + "/")))
    .sort((a, b) => b.length - a.length)[0];
  const active = (href: string) => href === match;
  // the presentation is a full-screen stage of its own: no sidebar, no frame
  if (path.startsWith("/presentation")) return <>{children}</>;
  return (
    <div className="min-h-dvh lg:ps-64">
      <LiquidFilter />

      {/* desktop sidebar, straight on the emerald frame */}
      <aside className="fixed inset-y-0 start-0 hidden w-64 flex-col overflow-y-auto px-4 py-7 [scrollbar-width:none] lg:flex">
        <Link href="/" className="mb-9 block px-3" aria-label="Sahra home">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/sahra-horizontal-reversed.svg" alt="Sahra" className="h-8 w-auto" />
        </Link>
        <nav className="flex flex-col gap-6">
          {GROUPS.map((g) => (
            <div key={g}>
              <p className="mb-2 px-3 text-[11px] font-medium text-side-ink-2/70">{t(g)}</p>
              <div className="flex flex-col gap-1">
                {NAV.filter((n) => n.group === g).map(({ href, label, icon: Icon }) => {
                  const on = active(href);
                  return (
                    <Link
                      key={href}
                      href={href}
                      aria-current={on ? "page" : undefined}
                      className={`flex items-center gap-3 rounded-2xl px-3 py-2.5 text-[14px] transition-colors duration-150 ${
                        on ? "liquid liquid-bend font-medium text-white" : "text-side-ink-2 hover:bg-white/8 hover:text-white"
                      }`}
                    >
                      <span className={`grid h-7 w-7 place-items-center rounded-full ${on ? "bg-accent text-frame" : "bg-white/8"}`}>
                        <Icon size={15} strokeWidth={on ? 2.25 : 1.9} />
                      </span>
                      {t(label)}
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>
        <div className="liquid mt-auto rounded-2xl p-4 [@media(max-height:820px)]:hidden">
          <div className="flex items-center gap-3">
            <span className="grid h-10 w-10 place-items-center rounded-full bg-accent text-[18px] font-semibold text-frame">س</span>
            <div>
              <p className="text-[13.5px] font-medium text-white">Seen Chart</p>
              <p className="text-[11.5px] text-side-ink-2">{t("USTHB · Data warehouse")}</p>
            </div>
          </div>
          <p className="mt-3 text-[11.5px] leading-relaxed text-side-ink-2">{t("PostgreSQL · 5 facts · 10 dimensions · 2.4 M sessions")}</p>
        </div>
      </aside>

      {/* mobile top bar, on the frame */}
      <header className="flex items-center justify-between px-5 pb-4 pt-5 lg:hidden">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/brand/sahra-horizontal-reversed.svg" alt="Sahra" className="h-7 w-auto" />
        <LangMenu tone="dark" />
      </header>

      {/* the content panel */}
      <div className="lg:py-3 lg:pe-3">
        <div className="panel min-h-[calc(100dvh-5rem)] rounded-t-[28px] lg:min-h-[calc(100dvh-1.5rem)] lg:rounded-[32px]">
          <PanelLight />
          <div className="absolute end-5 top-5 z-40 hidden lg:block"><LangMenu /></div>
          <main key={lang} className="mx-auto max-w-[1280px] px-4 pb-32 pt-6 sm:px-6 lg:px-10 lg:pb-12 lg:pt-9">{children}</main>
        </div>
      </div>

      {/* mobile tab bar: a floating liquid-glass pill */}
      <nav className="fixed inset-x-3 bottom-3 z-30 lg:hidden">
        <div className="liquid liquid-bend flex overflow-x-auto rounded-[26px] bg-frame/70! px-1 py-1.5 pb-[max(0.375rem,env(safe-area-inset-bottom))] [scrollbar-width:none]">
          {NAV.map(({ href, short, icon: Icon }) => {
            const on = active(href);
            return (
              <Link
                key={href}
                href={href}
                aria-current={on ? "page" : undefined}
                className={`flex min-w-[50px] flex-1 flex-col items-center gap-0.5 py-1 text-[9.5px] ${on ? "font-medium text-white" : "text-side-ink-2"}`}
              >
                <span className={`grid h-7 w-9 place-items-center rounded-full ${on ? "bg-accent text-frame" : ""}`}>
                  <Icon size={17} strokeWidth={on ? 2.25 : 1.75} />
                </span>
                {t(short)}
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
