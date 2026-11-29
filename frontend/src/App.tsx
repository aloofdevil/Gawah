// Holds the flow state, talks to the API, and renders one screen per step.
// Everything about *what comes next* lives in flow.ts; everything about *what
// it says* lives in the backend templates or prompts.ts.

import { useCallback, useEffect, useReducer, useState } from "react";
import {
  ApiError,
  createDeal,
  getConfig,
  getDeal,
  getReadback,
  sealDeal,
  sendConfirm,
  sendConsent,
  sendUtterance,
  uploadAudio,
} from "./api";
import Progress from "./components/Progress";
import ProviderBanner from "./components/ProviderBanner";
import Spinner from "./components/Spinner";
import Toast from "./components/Toast";
import { useTTS } from "./hooks/useTTS";
import { ServerSttContext } from "./speechConfig";
import {
  expectedFieldFor,
  flowReducer,
  initialFlowState,
  MAX_UNCLEAR_TRIES,
  partyForStep,
  stepForDeal,
} from "./flow";
import Clarify from "./screens/Clarify";
import Confirm from "./screens/Confirm";
import Consent from "./screens/Consent";
import Correction from "./screens/Correction";
import Readback from "./screens/Readback";
import Sealed from "./screens/Sealed";
import Setup from "./screens/Setup";
import Speak from "./screens/Speak";
import type {
  ConfigResponse,
  CreateDealRequest,
  Deal,
  PartyId,
  ReadbackResponse,
} from "./types";

/**
 * A deal in progress survives a reload: the id goes in the URL and in session
 * storage, so a dropped connection or an accidental refresh on someone's phone
 * does not throw away a half-finished agreement.
 */
const DEAL_KEY = "gawah.deal";

function rememberDeal(id: string) {
  try {
    window.sessionStorage.setItem(DEAL_KEY, id);
  } catch {
    // Private browsing; the URL still carries it.
  }
  const url = new URL(window.location.href);
  url.searchParams.set("deal", id);
  window.history.replaceState(null, "", url.toString());
}

function forgetDeal() {
  try {
    window.sessionStorage.removeItem(DEAL_KEY);
  } catch {
    // nothing to clear
  }
  const url = new URL(window.location.href);
  url.searchParams.delete("deal");
  window.history.replaceState(null, "", url.toString());
}

function dealInProgress(): string | null {
  const fromUrl = new URLSearchParams(window.location.search).get("deal");
  if (fromUrl) return fromUrl;
  try {
    return window.sessionStorage.getItem(DEAL_KEY);
  } catch {
    return null;
  }
}

export default function App() {
  const [state, dispatch] = useReducer(flowReducer, initialFlowState);
  const [config, setConfig] = useState<ConfigResponse | null>(null);
  const [readback, setReadback] = useState<ReadbackResponse | null>(null);
  const [sttSupported, setSttSupported] = useState(true);

  const tts = useTTS(config?.tts ?? "browser");
  const { step, deal, question, busy } = state;

  useEffect(() => {
    setSttSupported(
      typeof window !== "undefined" &&
        Boolean(window.SpeechRecognition ?? window.webkitSpeechRecognition),
    );
  }, []);

  useEffect(() => {
    getConfig()
      .then(setConfig)
      .catch(() => setConfig(null));
  }, []);

  // Resume a deal that was already under way.
  useEffect(() => {
    const id = dealInProgress();
    if (!id) return;
    let cancelled = false;
    getDeal(id)
      .then((existing) => {
        if (cancelled) return;
        rememberDeal(existing.id);
        dispatch({ type: "RESYNC", deal: existing, step: stepForDeal(existing) });
      })
      .catch(() => forgetDeal());
    return () => {
      cancelled = true;
    };
  }, []);

  // Fetch the readback text whenever we land on a readback step.
  useEffect(() => {
    if (!deal || (step !== "READBACK_A" && step !== "READBACK_B")) {
      setReadback(null);
      return;
    }
    const party: PartyId = step === "READBACK_A" ? "a" : "b";
    let cancelled = false;
    setReadback(null);
    getReadback(deal.id, party)
      .then((response) => !cancelled && setReadback(response))
      .catch((error: Error) => dispatch({ type: "ERROR", message: error.message }));
    return () => {
      cancelled = true;
    };
  }, [deal, step]);

  /**
   * A 409 means the server's view of the deal has moved past ours — consent was
   * refused, or it is already sealed (P2's contract notes, items 1 and 6).
   * Showing a toast would leave the person stuck on a step that can no longer
   * work, so we fetch the deal and go where it actually is.
   */
  const resync = useCallback(async (error: unknown, dealId: string | null) => {
    if (!(error instanceof ApiError) || error.status !== 409 || !dealId) return false;

    const message = error.message.toLowerCase();
    const refused = message.includes("consent");
    const sealed = message.includes("sealed");
    if (!refused && !sealed) return false;

    try {
      const current = await getDeal(dealId);
      dispatch({ type: "RESYNC", deal: current, step: refused ? "STOPPED" : "SEALED" });
      return true;
    } catch {
      return false;
    }
  }, []);

  const run = useCallback(
    async (work: () => Promise<void>, dealId: string | null = null) => {
      dispatch({ type: "BUSY", busy: true });
      try {
        await work();
      } catch (error) {
        if (await resync(error, dealId)) return;
        dispatch({ type: "ERROR", message: (error as Error).message });
      }
    },
    [resync],
  );

  const start = useCallback(
    (body: CreateDealRequest) => {
      void run(async () => {
        const created = await createDeal(body);
        rememberDeal(created.id);
        dispatch({ type: "DEAL_CREATED", deal: created });
      });
    },
    [run],
  );

  const answerConsent = useCallback(
    (party: PartyId, transcript: string) => {
      if (!deal) return;
      void run(async () => {
        const response = await sendConsent(deal.id, party, transcript);
        dispatch({
          type: "CONSENT_RESULT",
          party,
          result: response.result,
          deal: response.deal,
        });
      }, deal.id);
    },
    [deal, run],
  );

  const answerConfirm = useCallback(
    (party: PartyId, transcript: string) => {
      if (!deal) return;
      void run(async () => {
        const response = await sendConfirm(deal.id, party, transcript);
        dispatch({
          type: "CONFIRM_RESULT",
          party,
          result: response.result,
          deal: response.deal,
        });
      }, deal.id);
    },
    [deal, run],
  );

  const sendTerms = useCallback(
    (transcript: string) => {
      if (!deal) return;
      const mode =
        step === "CORRECTION" ? "correction" : step === "SPEAK" ? "initial" : "answer";
      // A correction is recorded against whoever objected, so the sealed
      // transcript shows who said it and in which language. Terms themselves
      // are always stated by A (rule 2.6.2).
      const speaker = mode === "correction" ? (state.correctionFrom ?? "a") : "a";
      void run(async () => {
        const response = await sendUtterance(
          deal.id,
          speaker,
          transcript,
          mode,
          expectedFieldFor(state),
        );
        dispatch({
          type: "UTTERANCE_RESULT",
          deal: response.deal,
          question: response.next_question,
        });
      }, deal.id);
    },
    [deal, run, state, step],
  );

  // Audio is a bonus: a failed upload must never block the deal.
  const sendAudio = useCallback(
    (blob: Blob) => {
      if (!deal) return;
      void uploadAudio(deal.id, blob).catch(() => undefined);
    },
    [deal],
  );

  const seal = useCallback(() => {
    if (!deal) return;
    void run(async () => {
      const response = await sealDeal(deal.id);
      dispatch({ type: "SEALED", seal: response });
    }, deal.id);
  }, [deal, run]);

  const restart = useCallback(() => {
    forgetDeal();
    dispatch({ type: "RESET" });
  }, []);

  const party = partyForStep(step);
  const showButtons = state.unclearTries >= MAX_UNCLEAR_TRIES;
  const unclear = state.unclearTries > 0;

  return (
    <ServerSttContext.Provider value={config?.stt === "sarvam"}>
    <main className="mx-auto min-h-screen max-w-xl px-4 pb-32 pt-6 sm:px-5 sm:pt-8">
      <header className="mb-5">
        <h1 className="text-3xl font-bold tracking-tight text-teal-800">Gawah</h1>
        <p className="text-base text-stone-500">
          A deal anyone can speak, and nobody can quietly change.
        </p>
        <ProviderBanner
          config={config}
          sttSupported={sttSupported}
          missingVoices={tts.missingVoices}
        />
      </header>

      <Progress step={step} />

      {step === "SETUP" && <Setup busy={busy} onStart={start} />}

      {step === "STOPPED" && (
        <section className="rounded-2xl border border-stone-200 bg-white p-6">
          <h2 className="text-speak font-semibold">Deal stopped</h2>
          <p className="mt-2 text-lg text-stone-600">
            Someone said no. Nothing has been recorded as agreed.
          </p>
          <button
            type="button"
            onClick={() => restart()}
            className="mt-6 w-full rounded-2xl bg-stone-800 px-6 py-4 text-lg text-white"
          >
            Start again
          </button>
        </section>
      )}

      {(step === "CONSENT_A" || step === "CONSENT_B") && deal && party && (
        <Consent
          deal={deal}
          party={party}
          tts={tts}
          busy={busy}
          showButtons={showButtons}
          unclear={unclear}
          onAnswer={(transcript) => answerConsent(party, transcript)}
          onAudio={sendAudio}
        />
      )}

      {step === "SPEAK" && deal && (
        <Speak deal={deal} tts={tts} busy={busy} onSubmit={sendTerms} onAudio={sendAudio} />
      )}

      {step === "CLARIFY" && deal && question && (
        <Clarify
          deal={deal}
          question={question}
          tts={tts}
          busy={busy}
          repeats={state.questionRepeats}
          onAnswer={sendTerms}
          onAudio={sendAudio}
        />
      )}

      {(step === "READBACK_A" || step === "READBACK_B") && deal && party && (
        <Readback
          deal={deal}
          party={party}
          readback={readback}
          tts={tts}
          onDone={() => dispatch({ type: "READBACK_DONE", party })}
        />
      )}

      {(step === "CONFIRM_A" || step === "CONFIRM_B") && deal && party && (
        <Confirm
          deal={deal}
          party={party}
          tts={tts}
          busy={busy}
          showButtons={showButtons}
          unclear={unclear}
          onAnswer={(transcript) => answerConfirm(party, transcript)}
          onAudio={sendAudio}
        />
      )}

      {step === "CORRECTION" && deal && (
        <Correction
          deal={deal}
          from={state.correctionFrom ?? "b"}
          tts={tts}
          busy={busy}
          onSubmit={sendTerms}
          onAudio={sendAudio}
        />
      )}

      {step === "SEALED" &&
        deal &&
        (deal.seal ? (
          <Sealed deal={deal} onRestart={() => restart()} />
        ) : (
          <section className="rounded-2xl border border-stone-200 bg-white p-6">
            <h2 className="text-speak font-semibold">Both said yes</h2>
            <p className="mt-2 text-lg text-stone-600">
              {deal.parties.a.name} and {deal.parties.b.name} have each heard the whole
              deal and agreed. Sealing fixes it in place — after this, nothing can be
              changed without the check failing.
            </p>
            <button
              type="button"
              onClick={seal}
              disabled={busy}
              className="mt-6 w-full rounded-2xl bg-teal-700 px-6 py-5 text-speak font-semibold
                         text-white disabled:bg-stone-300 disabled:text-stone-500"
            >
              {busy ? (
                <span className="inline-flex items-center gap-3">
                  <Spinner /> Sealing…
                </span>
              ) : (
                "Seal the deal"
              )}
            </button>
          </section>
        ))}

      {deal && step !== "SETUP" && <TermsTable deal={deal} />}

      {deal && step !== "SETUP" && step !== "SEALED" && (
        <button
          type="button"
          onClick={() => {
            tts.cancel();
            restart();
          }}
          className="mt-6 min-h-11 w-full py-2 text-center text-base text-stone-400 underline"
        >
          Start this deal over
        </button>
      )}

      {state.error && (
        <Toast
          message={state.error}
          onDismiss={() => dispatch({ type: "ERROR", message: null })}
        />
      )}
    </main>
    </ServerSttContext.Provider>
  );
}

function TermsTable({ deal }: { deal: Deal }) {
  return (
    <section className="mt-6 rounded-2xl border border-stone-200 bg-white p-5">
      <h3 className="mb-3 text-sm font-semibold uppercase tracking-wide text-stone-500">
        Terms so far · {deal.status}
      </h3>
      <dl className="grid grid-cols-2 gap-y-2 text-base">
        {Object.entries(deal.terms).map(([field, value]) => (
          <div key={field} className="contents">
            <dt className="text-stone-500">{field.replace(/_/g, " ")}</dt>
            <dd className={value === null ? "text-stone-400" : "font-medium"}>
              {value === null ? "not said yet" : String(value)}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
