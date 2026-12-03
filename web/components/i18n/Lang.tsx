"use client";
import { createContext, Fragment, useContext, useEffect, useState, type ReactNode } from "react";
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

export function LangSwitch({ tone = "dark" }: { tone?: "dark" | "light" }) {
  const { lang, setLang } = useContext(Ctx);
  return (
    <div role="radiogroup" aria-label="Language" className={`flex gap-0.5 rounded-full p-0.5 ${tone === "dark" ? "glass-chip" : "bg-bg"}`}>
      {LANGS.map((l) => (
        <button key={l.id} type="button" role="radio" aria-checked={lang === l.id} title={l.label} onClick={() => setLang(l.id)}
          className={`min-w-8 rounded-full px-2.5 py-1 text-[12px] font-medium transition-colors ${
            lang === l.id ? "bg-accent text-frame" : tone === "dark" ? "text-white/80 hover:text-white" : "text-ink-2 hover:text-ink"}`}>
          {l.short}
        </button>
      ))}
    </div>
  );
}
