// The whole deal, read back to one person in their own language, before they
// are asked to agree to it. Template text from the backend — never a
// translation, never generated.

import { useEffect, useState } from "react";
import Spinner from "../components/Spinner";
import type { UseTTS } from "../hooks/useTTS";
import { useI18n } from "../i18n";
import { langProps } from "../i18n/languages";
import { SpeakerBadge } from "../components/VoiceStep";
import { ArrowRight, Speaker } from "../components/Icons";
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
    <section className="card animate-fade p-5 sm:p-7">
      <div className="mb-6 flex items-center gap-3">
        <SpeakerBadge name={name} party={party} lang={deal.parties[party].lang} />
        {tts.speaking && (
          <span className="ms-auto flex h-4 items-center gap-[3px]" aria-hidden="true">
            {[0, 150, 300, 450].map((d) => (
              <span key={d} className="block h-4 w-[2px] animate-bar rounded-full bg-ink/70" style={{ animationDelay: `${d}ms` }} />
            ))}
          </span>
        )}
      </div>
      <h2 className="eyebrow mb-3 flex items-center gap-2">
        <Speaker className="h-3.5 w-3.5" />
        {t("readbackTo", { name })}
      </h2>

      {readback ? (
        <p
          className="animate-fade rounded-xl border border-line border-s-2 border-s-ink bg-paper/50 px-5 py-4 text-speak leading-relaxed text-ink"
          {...langProps(readback.lang)}
        >
          {readback.text}
        </p>
      ) : (
        <div className="space-y-3 rounded-xl border border-line bg-paper/50 px-5 py-5">
          <p className="flex items-center gap-3 text-base text-muted">
            <Spinner /> {t("readbackLoading", { name })}
          </p>
          {[92, 78, 60].map((w) => (
            <span
              key={w}
              aria-hidden="true"
              className="block h-4 animate-shimmer rounded bg-[linear-gradient(90deg,rgb(var(--raised)),rgb(var(--line-strong)),rgb(var(--raised)))] bg-[length:200%_100%]"
              style={{ width: `${w}%` }}
            />
          ))}
        </div>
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
          <Speaker className="h-5 w-5" />
          {t("sayAgain")}
        </button>
        <button
          type="button"
          disabled={!readback}
          onClick={onDone}
          className="btn-primary group w-full py-4"
        >
          {t("hasHeard", { name })}
          <ArrowRight className="h-5 w-5 transition-transform group-hover:translate-x-0.5 rtl:rotate-180" />
        </button>
      </div>
    </section>
  );
}
