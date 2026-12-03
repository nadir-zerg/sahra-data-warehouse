"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Globe2, LayoutDashboard, Film, Server, Wallet, Database, MessageCircleQuestion } from "lucide-react";

const NAV = [
  { href: "/", label: "Overview", short: "Overview", icon: LayoutDashboard },
  { href: "/map", label: "Arab World Map", short: "Map", icon: Globe2 },
  { href: "/audience", label: "Audience & Content", short: "Audience", icon: Film },
  { href: "/operations", label: "Operations", short: "Ops", icon: Server },
  { href: "/finance", label: "Finance", short: "Finance", icon: Wallet },
  { href: "/warehouse", label: "Under the hood", short: "Warehouse", icon: Database },
  { href: "/ask", label: "Ask Sahra", short: "Ask", icon: MessageCircleQuestion },
];

export function Shell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const active = (href: string) => (href === "/" ? path === "/" : path.startsWith(href));
  return (
    <div className="min-h-dvh lg:pl-60">
      {/* desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 hidden w-60 flex-col border-r border-line px-4 py-6 lg:flex">
        <Link href="/" className="mb-8 block px-2" aria-label="Sahra home">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/sahra-horizontal-reversed.svg" alt="Sahra" className="h-8 w-auto" />
        </Link>
        <nav className="flex flex-col gap-1">
          {NAV.map(({ href, label, icon: Icon }) => (
            <Link
              key={href}
              href={href}
              className={`flex items-center gap-3 rounded-lg px-3 py-2 text-[14px] transition-colors ${
                active(href) ? "bg-surface-2 text-ink" : "text-ink-2 hover:bg-surface hover:text-ink"
              }`}
            >
              <Icon size={17} strokeWidth={1.75} className={active(href) ? "text-amber" : ""} />
              {label}
            </Link>
          ))}
        </nav>
        <p className="mt-auto px-2 text-[12px] leading-relaxed text-ink-3">
          Data warehouse project · USTHB
          <br />
          PostgreSQL · 5 facts · 10 dimensions
        </p>
      </aside>

      {/* mobile top bar */}
      <header className="sticky top-0 z-20 flex items-center border-b border-line bg-bg/90 px-4 py-3 backdrop-blur lg:hidden">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/brand/sahra-horizontal-reversed.svg" alt="Sahra" className="h-6 w-auto" />
      </header>

      <main className="mx-auto max-w-[1280px] px-4 pb-28 pt-6 sm:px-6 lg:px-10 lg:pb-12 lg:pt-10">{children}</main>

      {/* mobile tab bar */}
      <nav className="fixed inset-x-0 bottom-0 z-20 grid grid-cols-7 border-t border-line bg-bg/95 backdrop-blur lg:hidden">
        {NAV.map(({ href, short, icon: Icon }) => (
          <Link
            key={href}
            href={href}
            className={`flex flex-col items-center gap-1 py-2.5 text-[10.5px] ${active(href) ? "text-ink" : "text-ink-3"}`}
          >
            <Icon size={19} strokeWidth={1.75} className={active(href) ? "text-amber" : ""} />
            {short}
          </Link>
        ))}
      </nav>
    </div>
  );
}
