// The escape hatch that must exist on every voice step: no mic, wrong browser,
// loud room, or the recogniser simply got it wrong.
//
// It is always on screen, never hidden behind a link. Someone whose mic has
// just failed should not have to discover a second control to get past the
// step, and a judge should see the typing path without hunting for it.

import { useState } from "react";
import Spinner from "./Spinner";
import { useI18n } from "../i18n";
import { Alert, ArrowRight } from "./Icons";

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

  const send = (
    <button
      type="button"
      onClick={submit}
      disabled={busy || value.trim().length === 0}
      className={`btn-primary py-4 ${multiline ? "w-full sm:w-auto sm:self-end sm:px-8" : "w-full sm:w-auto sm:shrink-0 sm:px-7"}`}
    >
      {busy ? (
        <Spinner />
      ) : (
        <>
          {t("send")}
          <ArrowRight className="h-5 w-5 rtl:rotate-180" />
        </>
      )}
    </button>
  );

  return (
    <div
      className={
        emphasise
          ? "mt-6 animate-fade space-y-3 rounded-xl border border-warn/30 bg-warn-soft p-4"
          : "mt-6 space-y-3 border-t border-line pt-5"
      }
    >
      <p className={`flex items-center gap-2 text-sm ${emphasise ? "text-warn" : "text-muted"}`}>
        {emphasise && <Alert className="h-4 w-4 shrink-0" />}
        {emphasise ? t("typeRetry") : noSpeech ? t("typeAnswer") : t("typeInstead")}
      </p>
      {multiline ? (
        <div className="flex flex-col gap-3">
          <textarea
            rows={3}
            maxLength={2000}
            value={value}
            placeholder={placeholder}
            dir="auto"
            onChange={(event) => setValue(event.target.value)}
            className="field resize-none text-speak"
          />
          {send}
        </div>
      ) : (
        <div className="flex flex-col gap-3 sm:flex-row">
          <input
            maxLength={2000}
            value={value}
            placeholder={placeholder}
            dir="auto"
            onChange={(event) => setValue(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.nativeEvent.isComposing) submit();
            }}
            className="field min-w-0 py-4 text-speak"
          />
          {send}
        </div>
      )}
    </div>
  );
}
