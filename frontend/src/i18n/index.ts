// The app's two kinds of language:
//
//   * the interface language — picked in the header, used for buttons, labels
//     and help text (`t`). It belongs to whoever is holding the phone.
//   * each party's own language — used for everything said to that person at
//     their step (`say`). It never follows the interface language.
//
// Both fall back to English key by key, so a missing translation is English
// text, never a blank or a raw key.

import { createContext, useContext } from "react";
import { en } from "./locales/en";
import type { Locale, PartyKey, UiKey } from "./locales/en";
import { bn } from "./locales/bn";
import { gu } from "./locales/gu";
import { hi } from "./locales/hi";
import { kn } from "./locales/kn";
import { ml } from "./locales/ml";
import { mr } from "./locales/mr";
import { pa } from "./locales/pa";
import { ta } from "./locales/ta";
import { te } from "./locales/te";
import { ur } from "./locales/ur";
import { isLang } from "./languages";
import type { Lang } from "./languages";

export type { UiKey, PartyKey };

const LOCALES: Record<Lang, Locale> = { en, hi, kn, ta, te, ml, mr, bn, gu, pa, ur };

type Vars = Record<string, string | number>;

export function format(template: string, vars: Vars = {}): string {
  return template.replace(/\{(\w+)\}/g, (match, name: string) =>
    name in vars ? String(vars[name]) : match,
  );
}

/** Interface text in `lang`. */
export function translate(lang: Lang, key: UiKey, vars?: Vars): string {
  return format(LOCALES[lang]?.ui?.[key] ?? en.ui[key], vars);
}

/** What a party hears or reads, in their own language. */
export function say(lang: Lang, key: PartyKey, vars?: Vars): string {
  return format(LOCALES[lang]?.party?.[key] ?? en.party[key], vars);
}

export const STORAGE_KEY = "gawah.uiLang";

/** English until someone picks another language in the header; the pick is remembered.
 *  (Not the browser's language: a shared phone's settings say little about who holds it.) */
export function initialLang(): Lang {
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (isLang(saved)) return saved;
  } catch {
    // storage blocked: English
  }
  return "en";
}

export interface I18n {
  lang: Lang;
  setLang: (lang: Lang) => void;
  t: (key: UiKey, vars?: Vars) => string;
}

export const I18nContext = createContext<I18n>({
  lang: "en",
  setLang: () => undefined,
  t: (key, vars) => translate("en", key, vars),
});

export function useI18n(): I18n {
  return useContext(I18nContext);
}
