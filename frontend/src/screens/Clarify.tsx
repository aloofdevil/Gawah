// The gap loop: the backend hands us one question at a time, in Party A's
// language, until nothing is missing. The question text comes from templates.py
// — this screen never writes a question of its own.

import VoiceStep from "../components/VoiceStep";
import YesNoButtons from "../components/YesNoButtons";
import { REQUIRED_FIELDS } from "../types";
import type { UseTTS } from "../hooks/useTTS";
import type { Deal, NextQuestion } from "../types";

interface Props {
  deal: Deal;
  question: NextQuestion;
  tts: UseTTS;
  busy: boolean;
  /** How many times this same question has already been asked. */
  repeats: number;
  onAnswer: (transcript: string) => void;
  onAudio: (blob: Blob) => void;
}

export default function Clarify({
  deal,
  question,
  tts,
  busy,
  repeats,
  onAnswer,
  onAudio,
}: Props) {
  const answered = REQUIRED_FIELDS.filter((field) => deal.terms[field] !== null).length;

  return (
    <VoiceStep
      key={`clarify-${question.field}-${repeats}`}
      prompt={question.text}
      lang={question.lang}
      tts={tts}
      busy={busy}
      emphasiseTyping={repeats > 0}
      placeholder="…"
      onSubmit={onAnswer}
      onAudio={onAudio}
    >
      <p className="mt-5 text-sm text-stone-500">
        {answered} of {REQUIRED_FIELDS.length} terms settled
      </p>
      {question.field === "food_included" && (
        <YesNoButtons lang={question.lang} busy={busy} onPick={onAnswer} />
      )}
    </VoiceStep>
  );
}
