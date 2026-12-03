"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Globe2, LayoutDashboard, Film, Server, Wallet, Database, MessageCircleQuestion, Plug } from "lucide-react";

const NAV = [
  { href: "/", label: "Overview", short: "Overview", icon: LayoutDashboard },
  { href: "/map", label: "Arab World Map", short: "Map", icon: Globe2 },
  { href: "/audience", label: "Audience & Content", short: "Audience", icon: Film },
  { href: "/operations", label: "Operations", short: "Ops", icon: Server },
  { href: "/finance", label: "Finance", short: "Finance", icon: Wallet },
  { href: "/warehouse", label: "Under the hood", short: "Warehouse", icon: Database },
  { href: "/ask", label: "Ask Sahra", short: "Ask", icon: MessageCircleQuestion },
  { href: "/connect", label: "Connect your AI", short: "Connect", icon: Plug },
];

export function Shell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const active = (href: string) => (href === "/" ? path === "/" : path.startsWith(href));
  return (
    <div className="min-h-dvh lg:pl-64">
      {/* desktop sidebar: deep teal block, the active item is a page-coloured tab cut into the content */}
      <aside className="fixed inset-y-0 left-0 hidden w-64 flex-col bg-side py-7 pl-4 lg:flex">
        <Link href="/" className="mb-10 block px-3" aria-label="Sahra home">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/sahra-horizontal-reversed.svg" alt="Sahra" className="h-8 w-auto" />
        </Link>
        <nav className="flex flex-col gap-1">
          {NAV.map(({ href, label, icon: Icon }) => {
            const on = active(href);
            return (
              <Link
                key={href}
                href={href}
                aria-current={on ? "page" : undefined}
                className={`flex items-center gap-3 rounded-l-full py-2.5 pl-4 text-[14px] transition-colors duration-150 ${
                  on ? "bg-bg font-medium text-ink" : "text-side-ink-2 hover:bg-side-2 hover:text-side-ink"
                }`}
              >
                <Icon size={18} strokeWidth={on ? 2 : 1.75} className={on ? "text-amber" : ""} />
                {label}
              </Link>
            );
          })}
        </nav>
        <div className="mr-4 mt-auto rounded-2xl bg-side-2 p-4">
          <p className="text-[13px] font-medium text-side-ink">Seen Chart · س</p>
          <p className="mt-1 text-[12px] leading-relaxed text-side-ink-2">
            Data warehouse project · USTHB
            <br />
            PostgreSQL · 5 facts · 10 dimensions
          </p>
        </div>
      </aside>

      {/* mobile top bar */}
      <header className="sticky top-0 z-20 flex items-center border-b border-line bg-bg/90 px-4 py-3 backdrop-blur lg:hidden">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/brand/sahra-horizontal.svg" alt="Sahra" className="h-6 w-auto" />
      </header>

      <main className="mx-auto max-w-[1280px] px-4 pb-28 pt-6 sm:px-6 lg:px-10 lg:pb-12 lg:pt-10">{children}</main>

      {/* mobile tab bar */}
      <nav className="fixed inset-x-0 bottom-0 z-20 grid grid-cols-8 border-t border-line bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden">
        {NAV.map(({ href, short, icon: Icon }) => {
          const on = active(href);
          return (
            <Link
              key={href}
              href={href}
              aria-current={on ? "page" : undefined}
              className={`flex flex-col items-center gap-1 py-2.5 text-[10.5px] ${on ? "font-medium text-ink" : "text-ink-3"}`}
            >
              <span className={`grid h-7 w-11 place-items-center rounded-full ${on ? "bg-accent-soft" : ""}`}>
                <Icon size={18} strokeWidth={on ? 2 : 1.75} className={on ? "text-amber" : ""} />
              </span>
              {short}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
