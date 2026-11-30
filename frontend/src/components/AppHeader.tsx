// The bar at the top of every page: the name, a way to the verify page, and the
// interface language. The interface language is for whoever holds the phone;
// each party still hears everything in their own language.

import { useI18n } from "../i18n";
import { LANGUAGES } from "../i18n/languages";
import type { Lang } from "../types";

export default function AppHeader({ verifyLink = true }: { verifyLink?: boolean }) {
  const { lang, setLang, t } = useI18n();
  return (
    <header className="sticky top-0 z-10 border-b border-line bg-paper/90 pt-[env(safe-area-inset-top)] backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center gap-4 px-4 py-2 sm:px-5">
        <a href="/" className="inline-flex min-h-11 items-center gap-2.5">
          <SealMark className="h-5 w-5" />
          <span className="text-xl font-semibold tracking-tight text-ink">Gawah</span>
        </a>
        <span className="hidden text-sm text-muted md:inline">{t("tagline")}</span>
        <div className="ms-auto flex items-center gap-2">
          {verifyLink && (
            <a href="/verify" className="btn-link hidden text-sm sm:inline-flex">
              {t("checkReceipt")}
            </a>
          )}
          <label className="flex items-center">
            <span className="sr-only">{t("uiLanguage")}</span>
            <select
              name="ui_lang"
              value={lang}
              onChange={(event) => setLang(event.target.value as Lang)}
              className="min-h-11 rounded-md border border-line bg-paper px-3 text-base text-ink
                         transition-colors hover:border-muted focus:border-muted focus:outline-none"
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

/** The seal: a plain ring in sealing-wax red. Filled with a tick once sealed. */
export function SealMark({ className = "", sealed = false }: { className?: string; sealed?: boolean }) {
  return (
    <svg viewBox="0 0 48 48" className={className} aria-hidden="true">
      <circle cx="24" cy="24" r="19" fill="none" className="stroke-seal" strokeWidth={sealed ? 2.5 : 5} />
      {sealed && (
        <>
          <circle cx="24" cy="24" r="14" fill="none" className="stroke-seal" strokeWidth="1" strokeDasharray="2 3" />
          <path
            d="M17 24.5l5 5 9-10"
            fill="none"
            className="stroke-seal"
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </>
      )}
    </svg>
  );
}
