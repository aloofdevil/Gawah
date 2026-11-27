// The escape hatch that must exist on every voice step: no mic, wrong browser,
// loud room, or the recogniser simply got it wrong.

import { useState } from "react";

interface Props {
  busy?: boolean;
  placeholder?: string;
  multiline?: boolean;
  /** Open from the start when speech is not available at all. */
  forceOpen?: boolean;
  onSubmit: (text: string) => void;
}

export default function TypeInstead({
  busy,
  placeholder,
  multiline,
  forceOpen,
  onSubmit,
}: Props) {
  const [open, setOpen] = useState(Boolean(forceOpen));
  const [value, setValue] = useState("");

  function submit() {
    const text = value.trim();
    if (!text || busy) return;
    onSubmit(text);
    setValue("");
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="mt-4 w-full text-center text-base text-teal-700 underline"
      >
        Type instead
      </button>
    );
  }

  return (
    <div className="mt-4 space-y-3">
      {multiline ? (
        <textarea
          autoFocus
          rows={3}
          value={value}
          placeholder={placeholder}
          onChange={(event) => setValue(event.target.value)}
          className="w-full rounded-xl border border-stone-300 px-4 py-3 text-speak
                     focus:border-teal-600 focus:outline-none"
        />
      ) : (
        <input
          autoFocus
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
        {busy ? "…" : "Send"}
      </button>
    </div>
  );
}
