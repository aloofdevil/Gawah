// Shown after two unclear answers (rule 2.6.5). Big, in that person's script.

import { NO_FACE, NO_TRANSCRIPT, YES_FACE, YES_TRANSCRIPT } from "../prompts";
import { langProps } from "../i18n/languages";
import { Check, Cross } from "./Icons";
import type { Lang } from "../types";

interface Props {
  lang: Lang;
  busy: boolean;
  onPick: (transcript: string) => void;
}

export default function YesNoButtons({ lang, busy, onPick }: Props) {
  return (
    <div className="mt-5 grid animate-fade grid-cols-2 gap-3" {...langProps(lang)}>
      <button
        type="button"
        disabled={busy}
        onClick={() => onPick(YES_TRANSCRIPT[lang])}
        className="btn-primary min-h-16 px-4 py-5 text-speak"
      >
        <Check className="h-7 w-7" />
        {YES_FACE[lang]}
      </button>
      <button
        type="button"
        disabled={busy}
        onClick={() => onPick(NO_TRANSCRIPT[lang])}
        className="btn-quiet min-h-16 px-4 py-5 text-speak"
      >
        <Cross className="h-6 w-6" />
        {NO_FACE[lang]}
      </button>
    </div>
  );
}
