// The whole deal, read back to one person in their own language, before they
// are asked to agree to it. Template text from the backend — never a
// translation, never generated.

import { useEffect, useState } from "react";
import Spinner from "../components/Spinner";
import type { UseTTS } from "../hooks/useTTS";
import { useI18n } from "../i18n";
import { langProps } from "../i18n/languages";
import type { Deal, PartyId, ReadbackResponse } from "../types";

interface Props {
  deal: Deal;
  party: PartyId;
  readback: ReadbackResponse | null;
  tts: UseTTS;
  onDone: () => void;
}

export default function Readback({ deal, party, readback, tts, onDone }: Props) {
  const { name } = deal.parties[party];
  const [spoken, setSpoken] = useState<boolean | null>(null);
  const { t } = useI18n();

  useEffect(() => {
    if (!readback) return;
    let cancelled = false;
    void tts.speak(readback.text, readback.lang).then((ok) => {
      if (!cancelled) setSpoken(ok);
    });
    return () => {
      cancelled = true;
      tts.cancel();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [readback]);

  return (
    <section className="rounded-2xl border border-stone-200 bg-white p-6 shadow-sm">
      <h2 className="mb-4 text-base font-semibold uppercase tracking-wide text-stone-500">
        {t("readbackTo", { name })}
      </h2>

      {readback ? (
        <p className="text-speak leading-relaxed" {...langProps(readback.lang)}>
          {readback.text}
        </p>
      ) : (
        <p className="flex items-center gap-3 text-lg text-stone-500">
          <Spinner /> {t("readbackLoading", { name })}
        </p>
      )}

      {spoken === false && (
        <p className="mt-4 rounded-xl bg-amber-50 px-4 py-2 text-sm text-amber-900">
          {t("noVoiceFor", { name })}
        </p>
      )}

      <div className="mt-6 space-y-3">
        <button
          type="button"
          disabled={!readback}
          onClick={() => readback && void tts.speak(readback.text, readback.lang)}
          className="w-full rounded-2xl border border-teal-700 px-6 py-4 text-lg text-teal-800
                     disabled:border-stone-300 disabled:text-stone-400"
        >
          {t("sayAgain")}
        </button>
        <button
          type="button"
          disabled={!readback}
          onClick={onDone}
          className="w-full rounded-2xl bg-teal-700 px-6 py-4 text-lg font-semibold text-white
                     disabled:bg-stone-300"
        >
          {t("hasHeard", { name })}
        </button>
      </div>
    </section>
  );
}
