// Party A says the whole deal in one go. Whatever is missing becomes a question
// on the next screen, so there is no need to be complete here. The example is
// the scenario's own, in A's language — and the backend is tested to read every
// one of them back correctly, so saying it as shown always works.

import VoiceStep from "../components/VoiceStep";
import { useScenarios } from "../catalogue";
import { say } from "../i18n";
import { langProps } from "../i18n/languages";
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

export default function Speak({ deal, tts, busy, onSubmit, onAudio }: Props) {
  const { name, lang } = deal.parties.a;
  const { scenarios } = useScenarios(lang);
  const example = scenarios?.find((s) => s.id === deal.deal_type)?.example;

  return (
    <VoiceStep
      key="speak"
      prompt={speakPrompt(name, lang)}
      lang={lang}
      tts={tts}
      busy={busy}
      multiline
      placeholder={example ?? ""}
      onSubmit={onSubmit}
      onAudio={onAudio}
      speaker={{ name, party: "a" }}
    >
      {example && (
        <p
          className="mt-5 rounded-lg border border-dashed border-line-strong px-4 py-3 text-base leading-relaxed text-muted"
          {...langProps(lang)}
        >
          {say(lang, "example", { text: example })}
        </p>
      )}
    </VoiceStep>
  );
}
