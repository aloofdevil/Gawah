// Someone said no. They say only the part that is wrong; the correction
// overwrites that field and both confirmations reset, so the deal is read back
// to both people again.

import VoiceStep from "../components/VoiceStep";
import { correctionPrompt } from "../prompts";
import type { UseTTS } from "../hooks/useTTS";
import type { Deal, PartyId } from "../types";

interface Props {
  deal: Deal;
  /** Who objected. They are asked, and heard, in their own language. */
  from: PartyId;
  tts: UseTTS;
  busy: boolean;
  onSubmit: (transcript: string) => void;
  onAudio: (blob: Blob) => void;
}

const PLACEHOLDER: Record<string, string> = {
  hi: "nahi, 900 rupaye",
  kn: "illa, 900 rupaayi",
  en: "no, 900 rupees",
};

const HINT: Record<string, string> = {
  hi: "जैसे: “नहीं, 900 रुपये”",
  kn: "ಉದಾಹರಣೆ: “ಇಲ್ಲ, 900 ರೂಪಾಯಿ”",
  en: "For example: “no, 900 rupees”",
};

export default function Correction({ deal, from, tts, busy, onSubmit, onAudio }: Props) {
  // The objection can come from either party, and is taken in the objector's
  // own language. In the plan's own run it is Raju, in Kannada: listening with
  // hi-IN while he speaks Kannada is how Chrome mishears him. The backend also
  // records the correction against `from`, with that party's language, so the
  // sealed transcript would otherwise be labelled kn over Hindi-heard text.
  const lang = deal.parties[from].lang;
  const objector = deal.parties[from].name;

  return (
    <VoiceStep
      key={`correction-${from}`}
      prompt={correctionPrompt(lang)}
      lang={lang}
      tts={tts}
      busy={busy}
      placeholder={PLACEHOLDER[lang] ?? PLACEHOLDER.en}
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
