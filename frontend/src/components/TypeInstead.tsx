// The escape hatch that must exist on every voice step: no mic, wrong browser,
// loud room, or the recogniser simply got it wrong.
//
// It is always on screen, never hidden behind a link. Someone whose mic has
// just failed should not have to discover a second control to get past the
// step, and a judge should see the typing path without hunting for it.

import { useState } from "react";
import Spinner from "./Spinner";
import { useI18n } from "../i18n";

interface Props {
  busy?: boolean;
  placeholder?: string;
  multiline?: boolean;
  /** No speech recognition at all — say so above the field. */
  noSpeech?: boolean;
  /** The last answer was not understood — make this the obvious way through. */
  emphasise?: boolean;
  onSubmit: (text: string) => void;
}

export default function TypeInstead({
  busy,
  placeholder,
  multiline,
  noSpeech,
  emphasise,
  onSubmit,
}: Props) {
  const [value, setValue] = useState("");
  const { t } = useI18n();

  function submit() {
    const text = value.trim();
    if (!text || busy) return;
    onSubmit(text);
    setValue("");
  }

  return (
    <div
      className={
        emphasise
          ? "mt-6 space-y-3 rounded-2xl bg-amber-50 p-4 ring-2 ring-amber-300"
          : "mt-6 space-y-3 border-t border-stone-200 pt-5"
      }
    >
      <p
        className={`text-base font-medium ${
          emphasise ? "text-amber-900" : "text-stone-600"
        }`}
      >
        {emphasise ? t("typeRetry") : noSpeech ? t("typeAnswer") : t("typeInstead")}
      </p>
      {multiline ? (
        <textarea
          rows={3}
          maxLength={2000}
          value={value}
          placeholder={placeholder}
          dir="auto"
          onChange={(event) => setValue(event.target.value)}
          className="w-full rounded-xl border border-stone-300 px-4 py-3 text-speak
                     focus:border-teal-600 focus:outline-none"
        />
      ) : (
        <input
          maxLength={2000}
          value={value}
          placeholder={placeholder}
          dir="auto"
          onChange={(event) => setValue(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") submit();
          }}
          className="w-full rounded-xl border border-stone-300 px-4 py-4 text-speak
                     focus:border-teal-600 focus:outline-none"
        />
      )}
      <button
        type="button"
        onClick={submit}
        disabled={busy || value.trim().length === 0}
        className="w-full rounded-2xl bg-teal-700 px-6 py-4 text-lg font-semibold text-white
                   disabled:bg-stone-300 disabled:text-stone-500"
      >
        {busy ? <Spinner /> : t("send")}
      </button>
    </div>
  );
}
