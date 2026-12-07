import { FR } from "./fr";

/**
 * The current language as a plain value, for code that is not a React component: chart tick formatters,
 * tooltip helpers, date helpers. LangProvider sets it before its children render, and the Shell remounts the page
 * when the language changes, so every chart redraws with the new words.
 * On the server it always stays English; server pages use <T> and <D> instead.
 */

export type Lang = "en" | "fr";
export const DICT: Record<Lang, Record<string, string>> = { en: { "Series (one title)": "Series" } as Record<string, string>, fr: FR };
export const LOCALE: Record<Lang, string> = { en: "en-GB", fr: "fr-FR" };

let current: Lang = "en";
export const setCurrentLang = (l: Lang) => { current = l; };
export const currentLang = () => current;

/** The locale for toLocaleDateString in the current language. */
export const loc = () => LOCALE[current];

/** Translate a sentence outside a component. Placeholders like {n} are filled from v. */
export function tr(s: string, v?: Record<string, string | number>) {
  const t = DICT[current][s] ?? s;
  return v ? t.replace(/\{(\w+)\}/g, (_, k) => String(v[k] ?? `{${k}}`)) : t;
}
