"use client";
import { createContext, Fragment, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { Check, Languages } from "lucide-react";
import { AR } from "@/lib/i18n/ar";
import { FR } from "@/lib/i18n/fr";

/**
 * Three languages without a reload. The English sentence is the key: <T>Hours watched</T> looks the sentence up in the
 * French or Arabic dictionary and falls back to English, so a missing translation never breaks a page.
 * Placeholders like {n} are filled from `v`, and may be styled elements. Arabic switches the page to right-to-left.
 */

export type Lang = "en" | "fr" | "ar";
export const LANGS: { id: Lang; label: string; short: string }[] = [
  { id: "en", label: "English", short: "EN" },
  { id: "fr", label: "Français", short: "FR" },
  { id: "ar", label: "العربية", short: "ع" },
];
const DICT: Record<Lang, Record<string, string>> = { en: {}, fr: FR, ar: AR };
export const LOCALE: Record<Lang, string> = { en: "en-GB", fr: "fr-FR", ar: "ar-u-nu-latn" };

const Ctx = createContext<{ lang: Lang; setLang: (l: Lang) => void }>({ lang: "en", setLang: () => {} });

export function LangProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>("en");
  useEffect(() => {
    const saved = localStorage.getItem("sahra-lang") as Lang | null;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the saved choice is only readable in the browser
    if (saved && saved in DICT && saved !== "en") setLangState(saved);
  }, []);
  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === "ar" ? "rtl" : "ltr";
  }, [lang]);
  const setLang = (l: Lang) => {
    localStorage.setItem("sahra-lang", l);
    setLangState(l);
  };
  return <Ctx.Provider value={{ lang, setLang }}>{children}</Ctx.Provider>;
}

export const useLang = () => useContext(Ctx);

function fill(s: string, v?: Record<string, ReactNode>): ReactNode {
  if (!v) return s;
  const parts = s.split(/\{(\w+)\}/);
  return parts.map((p, i) => (i % 2 ? <Fragment key={i}>{v[p] ?? `{${p}}`}</Fragment> : p));
}

/** Translate a sentence to a string (attributes, labels in client components). */
export function useT() {
  const { lang } = useContext(Ctx);
  return (s: string, v?: Record<string, string | number>) => {
    const t = DICT[lang][s] ?? s;
    return v ? t.replace(/\{(\w+)\}/g, (_, k) => String(v[k] ?? `{${k}}`)) : t;
  };
}

/** Translate a sentence in JSX. Works inside server components too. */
export function T({ children, v }: { children: string; v?: Record<string, ReactNode> }) {
  const { lang } = useContext(Ctx);
  return <>{fill(DICT[lang][children] ?? children, v)}</>;
}

/** A date in the reader's language. */
export function D({ date, opts }: { date: string; opts: Intl.DateTimeFormatOptions }) {
  const { lang } = useContext(Ctx);
  const iso = date.length === 7 ? date + "-01" : date.slice(0, 10);
  return <>{new Date(iso + "T00:00:00Z").toLocaleDateString(LOCALE[lang], { ...opts, timeZone: "UTC" })}</>;
}

/** A round translate button; a click opens the list of languages, each written in its own language. */
export function LangMenu({ tone = "light" }: { tone?: "dark" | "light" }) {
  const { lang, setLang } = useContext(Ctx);
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !box.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", close); };
  }, [open]);
  const label = { en: "Language", fr: "Langue", ar: "اللغة" }[lang];
  return (
    <div ref={box} className="relative">
      <button type="button" onClick={() => setOpen((o) => !o)} aria-haspopup="menu" aria-expanded={open} aria-label={label} title={label}
        className={`lift relative grid h-10 w-10 place-items-center rounded-full transition-colors ${
          tone === "dark" ? "glass-chip text-white hover:bg-white/20" : "card rounded-full! text-ink hover:text-amber"}`}>
        <Languages size={18} strokeWidth={2} aria-hidden />
        <span className="absolute -bottom-1 -end-1 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-accent px-1 text-[9.5px] font-semibold leading-none text-frame">
          {LANGS.find((l) => l.id === lang)!.short}
        </span>
      </button>
      {open && (
        <div role="menu" aria-label={label}
          className="glass-menu absolute end-0 top-12 z-50 w-44 overflow-hidden rounded-[18px] p-1.5">
          {LANGS.map((l) => (
            <button key={l.id} type="button" role="menuitemradio" aria-checked={lang === l.id} lang={l.id} dir={l.id === "ar" ? "rtl" : "ltr"}
              onClick={() => { setLang(l.id); setOpen(false); }}
              className={`flex w-full items-center justify-between gap-2 rounded-[12px] px-3 py-2 text-[14px] transition-colors ${
                lang === l.id ? "bg-accent-soft font-medium text-ink" : "text-ink-2 hover:bg-ink/5 hover:text-ink"}`}>
              {l.label}
              {lang === l.id && <Check size={15} className="text-good" aria-hidden />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
