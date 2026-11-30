// Someone said no. They say only the part that is wrong; the correction
// overwrites that field and both confirmations reset, so the deal is read back
// to both people again.

import VoiceStep from "../components/VoiceStep";
import { say, useI18n } from "../i18n";
import { langProps } from "../i18n/languages";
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

export default function Correction({ deal, from, tts, busy, onSubmit, onAudio }: Props) {
  const { t } = useI18n();
  // The objection can come from either party, and is taken in the objector's
  // own language. In the plan's own run it is Raju, in Kannada: listening with
  // hi-IN while he speaks Kannada is how Chrome mishears him. The backend also
  // records the correction against `from`, with that party's language, so the
  // sealed transcript would otherwise be labelled kn over Hindi-heard text.
  const lang = deal.parties[from].lang;
  const objector = deal.parties[from].name;
  // "no, 900 rupees" only makes sense for a wage; other deals get a general hint.
  const wage = deal.deal_type === "wage";

  return (
    <VoiceStep
      key={`correction-${from}`}
      prompt={correctionPrompt(lang)}
      lang={lang}
      tts={tts}
      busy={busy}
      placeholder={wage ? say(lang, "correctionPlaceholder") : "…"}
      onSubmit={onSubmit}
      onAudio={onAudio}
      speaker={{ name: objector, party: from }}
    >
      <div className="mt-5 rounded-xl border border-seal/30 bg-seal-soft/60 p-4">
        <p className="text-base text-ink/90">{t("correctionBody", { name: objector })}</p>
        <p className="mt-2 border-s-2 border-seal ps-3 text-base text-seal-ink" {...langProps(lang)}>
          {wage ? say(lang, "correctionExample") : say(lang, "correctionGeneric")}
        </p>
      </div>
    </VoiceStep>
  );
}
