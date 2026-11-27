// Party A says the whole deal in one go. Whatever is missing becomes a question
// on the next screen, so there is no need to be complete here.

import VoiceStep from "../components/VoiceStep";
import { speakPrompt } from "../prompts";
import type { UseTTS } from "../hooks/useTTS";
import type { Deal } from "../types";

interface Props {
  deal: Deal;
  tts: UseTTS;
  busy: boolean;
  onSubmit: (transcript: string) => void;
  onAudio: (blob: Blob) => void;
}

const EXAMPLE: Record<string, string> = {
  hi: "जैसे: “कल से काम शुरू, 800 रुपये रोज़, हर शनिवार पेमेंट”",
  kn: "ಉದಾಹರಣೆ: “ನಾಳೆಯಿಂದ ಕೆಲಸ, ದಿನಕ್ಕೆ 800 ರೂಪಾಯಿ, ಪ್ರತಿ ಶನಿವಾರ ಸಂಬಳ”",
  en: "For example: “Work starts tomorrow, 800 rupees a day, paid every Saturday”",
};

export default function Speak({ deal, tts, busy, onSubmit, onAudio }: Props) {
  const { name, lang } = deal.parties.a;

  return (
    <VoiceStep
      key="speak"
      prompt={speakPrompt(name, lang)}
      lang={lang}
      tts={tts}
      busy={busy}
      multiline
      placeholder="Kal se kaam shuru, 800 rupaye roz…"
      onSubmit={onSubmit}
      onAudio={onAudio}
    >
      <p className="mt-5 text-base text-stone-500" lang={lang}>
        {EXAMPLE[lang] ?? EXAMPLE.en}
      </p>
    </VoiceStep>
  );
}
