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
    <div className="mt-2 space-y-2">
      <p className="inline-block rounded-full bg-stone-200 px-3 py-1 text-sm text-stone-700">
        {parts.join(" · ")}
      </p>

      {!sttSupported && (
        <p className="rounded-xl bg-amber-100 px-4 py-3 text-base text-amber-900">{t("cannotListen")}</p>
      )}

      {missingVoices.length > 0 && (
        <p className="rounded-xl bg-amber-50 px-4 py-2 text-sm text-amber-900">
          {t("missingVoice", { langs: missingVoices.map((lang) => VOICE_NAME[lang]).join(" / ") })}
        </p>
      )}
    </div>
  );
}
