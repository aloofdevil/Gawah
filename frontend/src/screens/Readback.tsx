// The whole deal, read back to one person in their own language, before they
// are asked to agree to it. Template text from the backend — never a
// translation, never generated.

import { useEffect, useState } from "react";
import Spinner from "../components/Spinner";
import type { UseTTS } from "../hooks/useTTS";
import { useI18n } from "../i18n";
import { langProps } from "../i18n/languages";
import { SpeakerBadge } from "../components/VoiceStep";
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
    <section className="card animate-fade">
      <div className="mb-5 flex items-center gap-3">
        <SpeakerBadge name={name} party={party} lang={deal.parties[party].lang} />
        {tts.speaking && (
          <span className="ms-auto flex h-4 items-center gap-[3px]" aria-hidden="true">
            {[0, 150, 300, 450].map((d) => (
              <span key={d} className="block h-4 w-[2px] animate-bar rounded-full bg-muted" style={{ animationDelay: `${d}ms` }} />
            ))}
          </span>
        )}
      </div>
      <h2 className="label mb-3">{t("readbackTo", { name })}</h2>

      {readback ? (
        <p
          className="animate-fade border-s-2 border-ink ps-5 text-speak leading-relaxed text-ink"
          {...langProps(readback.lang)}
        >
          {readback.text}
        </p>
      ) : (
        <p className="flex items-center gap-3 text-lg text-muted">
          <Spinner /> {t("readbackLoading", { name })}
        </p>
      )}

      {spoken === false && (
        <p className="note-warn mt-4 text-sm">
          {t("noVoiceFor", { name })}
        </p>
      )}

      <div className="mt-6 grid gap-3 sm:grid-cols-2">
        <button
          type="button"
          disabled={!readback}
          onClick={() => readback && void tts.speak(readback.text, readback.lang)}
          className="btn-quiet w-full py-4"
        >
          {t("sayAgain")}
        </button>
        <button
          type="button"
          disabled={!readback}
          onClick={onDone}
          className="btn-primary w-full py-4"
        >
          {t("hasHeard", { name })}
        </button>
      </div>
    </section>
  );
}
