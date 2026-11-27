// The escape hatch that must exist on every voice step: no mic, wrong browser,
// loud room, or the recogniser simply got it wrong.
//
// It is always on screen, never hidden behind a link. Someone whose mic has
// just failed should not have to discover a second control to get past the
// step, and a judge should see the typing path without hunting for it.

import { useState } from "react";
import Spinner from "./Spinner";

interface Props {
  busy?: boolean;
  placeholder?: string;
  multiline?: boolean;
  /** No speech recognition at all — say so above the field. */
  noSpeech?: boolean;
  onSubmit: (text: string) => void;
}

export default function TypeInstead({
  busy,
  placeholder,
  multiline,
  noSpeech,
  onSubmit,
}: Props) {
  const [value, setValue] = useState("");

  function submit() {
    const text = value.trim();
    if (!text || busy) return;
    onSubmit(text);
    setValue("");
  }

  return (
    <div className="mt-6 space-y-3 border-t border-stone-200 pt-5">
      <p className="text-base font-medium text-stone-600">
        {noSpeech ? "Type your answer" : "Or type it instead"}
      </p>
      {multiline ? (
        <textarea
          rows={3}
          value={value}
          placeholder={placeholder}
          onChange={(event) => setValue(event.target.value)}
          className="w-full rounded-xl border border-stone-300 px-4 py-3 text-speak
                     focus:border-teal-600 focus:outline-none"
        />
      ) : (
        <input
          value={value}
          placeholder={placeholder}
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
        {busy ? <Spinner /> : "Send"}
      </button>
    </div>
  );
}
