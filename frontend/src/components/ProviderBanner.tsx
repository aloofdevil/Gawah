// Says plainly what is running: mock or live, browser voice or Sarvam, rules or
// LLM. A judge should be able to see at a glance that it works with no keys.

import { USE_MOCK } from "../api";
import { useI18n } from "../i18n";
import { ENGLISH_NAME, LANGUAGES } from "../i18n/languages";
import type { ConfigResponse, Lang } from "../types";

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
      <p className="flex items-center gap-2 font-mono text-xs text-muted">
        <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${config ? "bg-good" : "bg-muted"}`} />
        {parts.join(" · ")}
      </p>

      {!sttSupported && <p className="note-warn">{t("cannotListen")}</p>}

      {missingVoices.length > 0 && (
        <p className="note-warn text-sm">
          {t("missingVoice", { langs: missingVoices.map((lang) => VOICE_NAME[lang]).join(" / ") })}
        </p>
      )}
    </div>
  );
}
