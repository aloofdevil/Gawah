// "Is this correct?" — asked of one party, in their language, after they have
// heard the whole deal. A no sends the flow to a correction, which resets both
// confirmations so nobody is bound by a version they never heard.

import VoiceStep from "../components/VoiceStep";
import YesNoButtons from "../components/YesNoButtons";
import { confirmPrompt, unclearPrompt } from "../prompts";
import type { UseTTS } from "../hooks/useTTS";
import type { Deal, PartyId } from "../types";

interface Props {
  deal: Deal;
  party: PartyId;
  tts: UseTTS;
  busy: boolean;
  showButtons: boolean;
  unclear: boolean;
  onAnswer: (transcript: string) => void;
  onAudio: (blob: Blob) => void;
}

export default function Confirm({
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
      key={`confirm-${party}-${unclear}`}
      prompt={unclear ? unclearPrompt(lang) : confirmPrompt(name, lang)}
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
