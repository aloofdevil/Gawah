// The bar at the top of every page: the name, a way to the verify page, and the
// interface language. The interface language is for whoever holds the phone;
// each party still hears everything in their own language.

import { useI18n } from "../i18n";
import { LANGUAGES } from "../i18n/languages";
import type { Lang } from "../types";

export default function AppHeader({ verifyLink = true }: { verifyLink?: boolean }) {
  const { lang, setLang, t } = useI18n();
  return (
    <header className="sticky top-0 z-10 border-b border-stone-200 bg-stone-50/95 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-3">
        <a href="/" className="inline-flex min-h-11 items-center text-2xl font-bold tracking-tight text-teal-800">
          Gawah
        </a>
        <span className="hidden text-sm text-stone-500 md:inline">{t("tagline")}</span>
        <div className="ms-auto flex items-center gap-2">
          {verifyLink && (
            <a
              href="/verify"
              className="hidden min-h-11 items-center rounded-xl px-3 text-sm text-teal-800 underline sm:inline-flex"
            >
              {t("checkReceipt")}
            </a>
          )}
          <label className="flex items-center gap-2">
            <span className="sr-only">{t("uiLanguage")}</span>
            <span aria-hidden="true" className="text-lg">
              🌐
            </span>
            <select
              name="ui_lang"
              value={lang}
              onChange={(event) => setLang(event.target.value as Lang)}
              className="min-h-11 rounded-xl border border-stone-300 bg-white px-2 text-base
                         focus:border-teal-600 focus:outline-none"
            >
              {LANGUAGES.map((l) => (
                <option key={l.code} value={l.code}>
                  {l.native}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>
    </header>
  );
}
