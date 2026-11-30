// The bar at the top of every page: the name, a way to the verify page, and the
// interface language. The interface language is for whoever holds the phone;
// each party still hears everything in their own language.

import { useI18n } from "../i18n";
import { LANGUAGES } from "../i18n/languages";
import type { Lang } from "../types";
import { FileCheck, Globe } from "./Icons";

export default function AppHeader({
  verifyLink = true,
  languagePicker = true,
}: {
  verifyLink?: boolean;
  /** Off on /check, which is a tool for the team and stays in English. */
  languagePicker?: boolean;
}) {
  const { lang, setLang, t } = useI18n();
  return (
    <header className="sticky top-0 z-30 border-b border-line/80 bg-paper/75 pt-[env(safe-area-inset-top)] backdrop-blur-xl backdrop-saturate-150">
      <div className="mx-auto flex max-w-7xl items-center gap-3 px-4 py-2 sm:gap-4 sm:px-6">
        <a href="/" className="group inline-flex min-h-11 items-center gap-2.5 rounded-md">
          <SealMark className="h-6 w-6 transition-transform duration-500 group-hover:rotate-[-20deg]" />
          <span className="font-display text-[1.65rem] leading-none tracking-tight text-ink">Gawah</span>
        </a>
        <span aria-hidden="true" className="hidden h-5 w-px bg-line-strong md:block" />
        <span className="hidden truncate text-sm text-muted md:inline">{t("tagline")}</span>
        <div className="ms-auto flex items-center gap-1.5 sm:gap-2">
          {verifyLink && (
            <a
              href="/verify"
              className="inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-lg px-2.5 text-sm text-muted
                         transition-colors hover:bg-raised hover:text-ink sm:px-3"
            >
              <FileCheck className="h-5 w-5" />
              <span className="sr-only sm:not-sr-only">{t("checkReceipt")}</span>
            </a>
          )}
          {languagePicker && (
          <label className="relative flex items-center">
            <span className="sr-only">{t("uiLanguage")}</span>
            <Globe className="pointer-events-none absolute start-3 h-4 w-4 text-muted" />
            <select
              name="ui_lang"
              value={lang}
              onChange={(event) => setLang(event.target.value as Lang)}
              className="select min-h-11 rounded-lg border border-line-strong bg-surface ps-9 text-[0.95rem] text-ink
                         transition-colors hover:border-muted/70 focus:border-ink/70 focus:outline-none"
            >
              {LANGUAGES.map((l) => (
                <option key={l.code} value={l.code}>
                  {l.native}
                </option>
              ))}
            </select>
          </label>
          )}
        </div>
      </div>
    </header>
  );
}

/** The quiet line at the foot of every page: where to check a receipt, and the device check. */
export function AppFooter() {
  const { t } = useI18n();
  return (
    <footer className="border-t border-line">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-6 gap-y-1 px-4 py-6 text-sm text-muted sm:px-6">
        <span className="inline-flex items-center gap-2">
          <SealMark className="h-4 w-4" />
          <span className="font-display text-lg leading-none text-ink">Gawah</span>
        </span>
        <span>{t("sealBadge")} · SHA-256</span>
        <nav className="-ms-2 flex gap-1 sm:ms-auto sm:-me-2" aria-label="Footer">
          <a href="/verify" className="btn-link text-sm">
            {t("checkReceipt")}
          </a>
          <a href="/check" className="btn-link text-sm">
            {t("deviceCheck")}
          </a>
        </nav>
      </div>
    </footer>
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
