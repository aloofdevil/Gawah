// Says plainly what is running: mock or live, browser voice or Sarvam, rules or
// LLM. A judge should be able to see at a glance that it works with no keys.

import { USE_MOCK } from "../api";
import { useI18n } from "../i18n";
import { ENGLISH_NAME, LANGUAGES } from "../i18n/languages";
import type { ConfigResponse, Lang } from "../types";
import { Alert } from "./Icons";

interface Props {
  config: ConfigResponse | null;
  sttSupported: boolean;
  missingVoices: Lang[];
}

// Each language by its own name in the interface language's script would need a
// table per language; the native name is understood by the people who need it.
const VOICE_NAME = Object.fromEntries(
  LANGUAGES.map((l) => [l.code, l.code === "en" ? ENGLISH_NAME.en : `${l.native} (${l.english})`]),
) as Record<Lang, string>;

export default function ProviderBanner({ config, sttSupported, missingVoices }: Props) {
  const { t } = useI18n();
  const parts: string[] = [];
  if (USE_MOCK) parts.push("mock data");
  if (config) {
    parts.push(`${config.stt} speech`, `${config.tts} voice`, `${config.extractor} extractor`);
  } else if (!USE_MOCK) {
    parts.push("connecting…");
  }

  return (
    <div className="space-y-2">
      <p className="inline-flex max-w-full items-start gap-2 rounded-xl border border-line bg-surface/70 px-3 py-1.5 font-mono text-[0.7rem] leading-5 text-muted">
        <span aria-hidden="true" className="relative mt-[0.4rem] flex h-1.5 w-1.5 shrink-0">
          {config && <span className="absolute inset-0 animate-ping rounded-full bg-good/60" />}
          <span className={`relative h-1.5 w-1.5 rounded-full ${config ? "bg-good" : "bg-muted"}`} />
        </span>
        <span>{parts.join(" · ")}</span>
      </p>

      {!sttSupported && (
        <p className="note-warn">
          <Alert className="mt-0.5 h-5 w-5 shrink-0" />
          <span>{t("cannotListen")}</span>
        </p>
      )}

      {missingVoices.length > 0 && (
        <p className="note-warn text-sm">
          <Alert className="mt-px h-4 w-4 shrink-0" />
          <span>{t("missingVoice", { langs: missingVoices.map((lang) => VOICE_NAME[lang]).join(" / ") })}</span>
        </p>
      )}
    </div>
  );
}
