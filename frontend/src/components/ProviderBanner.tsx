// Says plainly what is running: mock or live, browser voice or Sarvam, rules or
// LLM. A judge should be able to see at a glance that it works with no keys.

import { USE_MOCK } from "../api";
import type { ConfigResponse, Lang } from "../types";

interface Props {
  config: ConfigResponse | null;
  sttSupported: boolean;
  missingVoices: Lang[];
}

const VOICE_NAME: Record<Lang, string> = {
  hi: "Hindi",
  kn: "Kannada",
  en: "English",
};

export default function ProviderBanner({ config, sttSupported, missingVoices }: Props) {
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
        <p className="rounded-xl bg-amber-100 px-4 py-3 text-base text-amber-900">
          This browser cannot listen. Use Chrome for voice, or type at every step — the
          whole deal works by typing.
        </p>
      )}

      {missingVoices.length > 0 && (
        <p className="rounded-xl bg-amber-50 px-4 py-2 text-sm text-amber-900">
          No {missingVoices.map((lang) => VOICE_NAME[lang]).join(" or ")} voice on this
          device — that text is shown large instead.
        </p>
      )}
    </div>
  );
}
