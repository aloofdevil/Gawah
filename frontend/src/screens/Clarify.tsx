// The gap loop: the backend hands us one question at a time, in Party A's
// language, until nothing is missing. The question text comes from templates.py
// — this screen never writes a question of its own.
//
// Questions with fixed answers (yes/no, a day, an option) come with buttons, so
// they are answered in one tap and never need a second try.

import VoiceStep from "../components/VoiceStep";
import { useI18n } from "../i18n";
import { langProps } from "../i18n/languages";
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

export default function Clarify({ deal, question, tts, busy, repeats, onAnswer, onAudio }: Props) {
  const { t } = useI18n();
  const fields = Object.keys(deal.terms);
  const answered = fields.filter((field) => deal.terms[field] !== null).length;
  const options = question.options ?? [];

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
      speaker={{ name: deal.parties.a.name, party: "a" }}
    >
      <div className="mt-5 flex items-center gap-3">
        <span className="h-1 flex-1 overflow-hidden rounded-full bg-line-strong" aria-hidden="true">
          <span
            className="block h-full rounded-full bg-ink transition-[width] duration-700 ease-out"
            style={{ width: `${fields.length ? (answered / fields.length) * 100 : 0}%` }}
          />
        </span>
        <span className="whitespace-nowrap font-mono text-xs tabular-nums text-muted">
          {t("termsSettled", { n: answered, total: fields.length })}
        </span>
      </div>
      {options.length > 0 && (
        <div className="mt-4">
          <p className="eyebrow mb-2.5">{t("tapAnswer")}</p>
          <div
            className={`grid gap-2 ${options.length <= 2 ? "grid-cols-2" : "grid-cols-2 sm:grid-cols-3"}`}
            {...langProps(question.lang)}
          >
            {options.map((option, index) => (
              <button
                key={String(option.value)}
                type="button"
                disabled={busy}
                onClick={() => onAnswer(option.label)}
                className={`min-h-14 px-3 ${options.length === 2 && index === 0 ? "btn-primary" : "btn-quiet"}`}
              >
                {option.label}
              </button>
            ))}
          </div>
        </div>
      )}
    </VoiceStep>
  );
}
