// Shown after two unclear answers (rule 2.6.5). Big, in that person's script.

import { NO_FACE, NO_TRANSCRIPT, YES_FACE, YES_TRANSCRIPT } from "../prompts";
import { langProps } from "../i18n/languages";
import type { Lang } from "../types";

interface Props {
  lang: Lang;
  busy: boolean;
  onPick: (transcript: string) => void;
}

export default function YesNoButtons({ lang, busy, onPick }: Props) {
  return (
    <div className="mt-5 grid grid-cols-2 gap-3" {...langProps(lang)}>
      <button
        type="button"
        disabled={busy}
        onClick={() => onPick(YES_TRANSCRIPT[lang])}
        className="rounded-2xl bg-teal-700 px-4 py-5 text-speak font-semibold text-white
                   disabled:bg-stone-300"
      >
        {YES_FACE[lang]}
      </button>
      <button
        type="button"
        disabled={busy}
        onClick={() => onPick(NO_TRANSCRIPT[lang])}
        className="rounded-2xl bg-stone-700 px-4 py-5 text-speak font-semibold text-white
                   disabled:bg-stone-300"
      >
        {NO_FACE[lang]}
      </button>
    </div>
  );
}
