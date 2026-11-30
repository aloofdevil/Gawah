// Consent first (rule 2.6.1). Nobody's words are turned into terms until both
// people have said yes, each asked in their own language.

import VoiceStep from "../components/VoiceStep";
import YesNoButtons from "../components/YesNoButtons";
import { consentPrompt, unclearPrompt } from "../prompts";
import type { UseTTS } from "../hooks/useTTS";
import type { Deal, PartyId } from "../types";

interface Props {
  deal: Deal;
  party: PartyId;
  tts: UseTTS;
  busy: boolean;
  /** Two unclear answers in a row — show the buttons. */
  showButtons: boolean;
  unclear: boolean;
  onAnswer: (transcript: string) => void;
  onAudio: (blob: Blob) => void;
}

export default function Consent({
  deal,
  party,
  tts,
  busy,
  showButtons,
  unclear,
  onAnswer,
  onAudio,
}: Props) {
  const { name, lang } = deal.parties[party];

  return (
    <VoiceStep
      key={`consent-${party}-${unclear}`}
      prompt={unclear ? unclearPrompt(lang) : consentPrompt(name, lang)}
      lang={lang}
      tts={tts}
      busy={busy}
      placeholder="haan"
      onSubmit={onAnswer}
      onAudio={onAudio}
      speaker={{ name, party }}
    >
      {showButtons && <YesNoButtons lang={lang} busy={busy} onPick={onAnswer} />}
    </VoiceStep>
  );
}
