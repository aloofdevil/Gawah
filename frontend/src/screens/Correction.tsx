// Someone said no. They say only the part that is wrong; the correction
// overwrites that field and both confirmations reset, so the deal is read back
// to both people again.

import VoiceStep from "../components/VoiceStep";
import { correctionPrompt } from "../prompts";
import type { UseTTS } from "../hooks/useTTS";
import type { Deal, PartyId } from "../types";

interface Props {
  deal: Deal;
  /** Who objected — they are asked, but Party A's language is used for terms. */
  from: PartyId;
  tts: UseTTS;
  busy: boolean;
  onSubmit: (transcript: string) => void;
  onAudio: (blob: Blob) => void;
}

const HINT: Record<string, string> = {
  hi: "जैसे: “नहीं, 900 रुपये”",
  kn: "ಉದಾಹರಣೆ: “ಇಲ್ಲ, 900 ರೂಪಾಯಿ”",
  en: "For example: “no, 900 rupees”",
};

export default function Correction({ deal, from, tts, busy, onSubmit, onAudio }: Props) {
  // The objection can come from either party, but terms are always spoken by A
  // (rule 2.6.2), so the correction is taken in A's language.
  const lang = deal.parties.a.lang;
  const objector = deal.parties[from].name;

  return (
    <VoiceStep
      key={`correction-${from}`}
      prompt={correctionPrompt(lang)}
      lang={lang}
      tts={tts}
      busy={busy}
      placeholder="nahi, 900 rupaye"
      onSubmit={onSubmit}
      onAudio={onAudio}
    >
      <p className="mt-5 text-base text-stone-500">
        {objector} said no. Say only what should change — both people will hear the
        whole deal again.
      </p>
      <p className="mt-2 text-base text-stone-500" lang={lang}>
        {HINT[lang] ?? HINT.en}
      </p>
    </VoiceStep>
  );
}
