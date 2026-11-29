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
import AppHeader from "./components/AppHeader";
import Progress from "./components/Progress";
import ScenarioNav from "./components/ScenarioNav";
import { findField, showValue, useScenarios } from "./catalogue";
import { useI18n } from "./i18n";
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
  Scenario,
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

/** The scenario picked in the menu, remembered for this tab. */
const SCENARIO_KEY = "gawah.scenario";

function rememberedScenario(): string {
  const fromUrl = new URLSearchParams(window.location.search).get("scenario");
  if (fromUrl) return fromUrl;
  try {
    return window.sessionStorage.getItem(SCENARIO_KEY) ?? "wage";
  } catch {
    return "wage";
  }
}

function rememberScenario(id: string) {
  try {
    window.sessionStorage.setItem(SCENARIO_KEY, id);
  } catch {
    // only this visit
  }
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
  const { lang: uiLang, t } = useI18n();
  const catalogue = useScenarios(uiLang);
  const [picked, setPicked] = useState<string>(rememberedScenario);
  /** A scenario chosen while a deal is open: asks before leaving the deal. */
  const [pendingSwitch, setPendingSwitch] = useState<string | null>(null);
  // While a deal exists, its own type is the active scenario.
  const activeId = deal?.deal_type ?? picked;
  const activeScenario: Scenario | null =
    catalogue.scenarios?.find((s) => s.id === activeId) ?? catalogue.scenarios?.[0] ?? null;
  const pendingScenario = catalogue.scenarios?.find((s) => s.id === pendingSwitch) ?? null;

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

  const pickScenario = useCallback(
    (id: string) => {
      if (deal && step !== "SETUP" && id !== deal.deal_type) {
        setPendingSwitch(id);
        return;
      }
      setPicked(id);
      rememberScenario(id);
    },
    [deal, step],
  );

  const confirmSwitch = useCallback(() => {
    if (!pendingSwitch) return;
    tts.cancel();
    setPicked(pendingSwitch);
    rememberScenario(pendingSwitch);
    setPendingSwitch(null);
    restart();
  }, [pendingSwitch, restart, tts]);

  const party = partyForStep(step);
  const showButtons = state.unclearTries >= MAX_UNCLEAR_TRIES;
  const unclear = state.unclearTries > 0;

  return (
    <ServerSttContext.Provider value={config?.stt === "sarvam"}>
    <div className="min-h-screen">
    <AppHeader />
    <div className="mx-auto max-w-6xl px-4 pt-5 sm:px-5 lg:grid lg:grid-cols-[18rem_minmax(0,36rem)] lg:gap-10">
      <ScenarioNav
        scenarios={catalogue.scenarios}
        failed={catalogue.failed}
        active={activeId}
        onPick={pickScenario}
      />
    <main className="w-full pb-32 pt-4 lg:pt-0">
      <div className="mb-5">
        <p className="text-base text-stone-500 md:hidden">{t("tagline")}</p>
        <ProviderBanner
          config={config}
          sttSupported={sttSupported}
          missingVoices={tts.missingVoices.filter((lang) =>
            // Only the languages this deal uses; before a deal, the default three.
            deal ? lang === deal.parties.a.lang || lang === deal.parties.b.lang : ["hi", "kn", "en"].includes(lang),
          )}
        />
      </div>

      {pendingScenario && (
        <section
          role="alertdialog"
          aria-labelledby="switch-title"
          className="mb-5 rounded-2xl border border-amber-300 bg-amber-50 p-5"
        >
          <h2 id="switch-title" className="text-lg font-semibold text-amber-950">
            {t("switchTitle", { name: pendingScenario.name })}
          </h2>
          <p className="mt-1 text-base text-amber-900">{t("switchBody")}</p>
          <div className="mt-4 grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={confirmSwitch}
              className="min-h-12 rounded-2xl bg-amber-700 px-4 text-base font-semibold text-white"
            >
              {t("switchConfirm")}
            </button>
            <button
              type="button"
              onClick={() => setPendingSwitch(null)}
              className="min-h-12 rounded-2xl border border-amber-700 px-4 text-base text-amber-900"
            >
              {t("switchCancel")}
            </button>
          </div>
        </section>
      )}

      <Progress step={step} />

      {step === "SETUP" && <Setup busy={busy} scenario={activeScenario} onStart={start} />}

      {step === "STOPPED" && (
        <section className="rounded-2xl border border-stone-200 bg-white p-6">
          <h2 className="text-speak font-semibold">{t("dealStopped")}</h2>
          <p className="mt-2 text-lg text-stone-600">{t("dealStoppedBody")}</p>
          <button
            type="button"
            onClick={() => restart()}
            className="mt-6 w-full rounded-2xl bg-stone-800 px-6 py-4 text-lg text-white"
          >
            {t("startAgain")}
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
            <h2 className="text-speak font-semibold">{t("bothSaidYes")}</h2>
            <p className="mt-2 text-lg text-stone-600">
              {t("bothSaidYesBody", { a: deal.parties.a.name, b: deal.parties.b.name })}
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
                  <Spinner /> {t("sealing")}
                </span>
              ) : (
                t("sealDeal")
              )}
            </button>
          </section>
        ))}

      {deal && step !== "SETUP" && <TermsTable deal={deal} scenarios={catalogue.scenarios} />}

      {deal && step !== "SETUP" && step !== "SEALED" && (
        <button
          type="button"
          onClick={() => {
            tts.cancel();
            restart();
          }}
          className="mt-6 min-h-11 w-full py-2 text-center text-base text-stone-400 underline"
        >
          {t("startOver")}
        </button>
      )}

      {state.error && (
        <Toast
          message={state.error}
          onDismiss={() => dispatch({ type: "ERROR", message: null })}
        />
      )}
    </main>
    </div>
    </div>
    </ServerSttContext.Provider>
  );
}

/** Every term of the deal so far, labelled in the interface language. */
function TermsTable({ deal, scenarios }: { deal: Deal; scenarios: Scenario[] | null }) {
  const { t } = useI18n();
  const scenario = scenarios?.find((s) => s.id === deal.deal_type);
  return (
    <section className="mt-6 rounded-2xl border border-stone-200 bg-white p-5">
      <h3 className="mb-3 text-sm font-semibold uppercase tracking-wide text-stone-500">
        {scenario ? `${scenario.icon} ${scenario.name} · ` : ""}
        {t("termsSoFar")} · {t(`status_${deal.status}`)}
      </h3>
      <dl className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-x-4 gap-y-2 text-base">
        {Object.entries(deal.terms).map(([field, value]) => {
          const spec = scenario?.fields.find((f) => f.id === field) ?? findField(scenarios, field);
          return (
            <div key={field} className="contents">
              <dt className="text-stone-500">{spec?.label ?? field.replace(/_/g, " ")}</dt>
              <dd className={value === null ? "text-stone-400" : "font-medium"}>
                {value === null ? t("notSaidYet") : `${showValue(spec, value)}`}
              </dd>
            </div>
          );
        })}
      </dl>
    </section>
  );
}
