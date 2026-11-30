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
import AppHeader, { AppFooter } from "./components/AppHeader";
import { Check, Refresh, ScenarioIcon, Seal, Stop } from "./components/Icons";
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
  // Once a deal exists its terms sit beside the conversation (wide screens) or
  // under it (everything narrower), filling in as they are said.
  const hasRecord = Boolean(deal) && step !== "SETUP";
  const showButtons = state.unclearTries >= MAX_UNCLEAR_TRIES;
  const unclear = state.unclearTries > 0;

  return (
    <ServerSttContext.Provider value={config?.stt === "sarvam"}>
    <div className="flex min-h-screen flex-col">
    <AppHeader />
    <div
      className={`mx-auto w-full max-w-7xl flex-1 px-4 pb-24 pt-5 sm:px-6 lg:grid lg:content-start lg:justify-center lg:gap-x-10 lg:pt-10 ${
        hasRecord
          ? "lg:grid-cols-[15rem_minmax(0,40rem)] xl:grid-cols-[15rem_minmax(0,40rem)_minmax(0,21rem)]"
          : "lg:grid-cols-[15rem_minmax(0,42rem)] xl:gap-x-16"
      }`}
    >
      <div className="lg:row-span-2">
        <ScenarioNav
          scenarios={catalogue.scenarios}
          failed={catalogue.failed}
          active={activeId}
          onPick={pickScenario}
        />
      </div>
    <main className="w-full min-w-0 pt-6 lg:pt-0">
      <div className="mb-6">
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
          className="mb-6 animate-rise rounded-xl border border-seal/30 bg-raised p-5 shadow-sheet"
        >
          <div className="flex items-start gap-4">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg border border-seal/30 bg-seal-soft text-seal-ink">
              <ScenarioIcon id={pendingScenario.id} emoji={pendingScenario.icon} />
            </span>
            <div className="min-w-0">
              <h2 id="switch-title" className="text-xl font-semibold leading-snug text-ink">
                {t("switchTitle", { name: pendingScenario.name })}
              </h2>
              <p className="mt-1 text-base text-muted">{t("switchBody")}</p>
            </div>
          </div>
          <div className="mt-4 grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={confirmSwitch}
              className="btn-primary px-4 text-base"
            >
              {t("switchConfirm")}
            </button>
            <button
              type="button"
              onClick={() => setPendingSwitch(null)}
              className="btn-quiet px-4 text-base"
            >
              {t("switchCancel")}
            </button>
          </div>
        </section>
      )}

      <Progress step={step} />

      {step === "SETUP" && (
        <Setup
          busy={busy}
          scenario={activeScenario}
          scenarioCount={catalogue.scenarios?.length ?? null}
          onStart={start}
        />
      )}

      {step === "STOPPED" && (
        <section className="card animate-fade text-center sm:p-10">
          <span className="mx-auto grid h-14 w-14 place-items-center rounded-full border border-line-strong bg-raised text-muted">
            <Stop className="h-7 w-7" />
          </span>
          <h2 className="display mt-5 text-4xl text-ink">{t("dealStopped")}</h2>
          <p className="mx-auto mt-2 max-w-md text-lg text-muted">{t("dealStoppedBody")}</p>
          <button type="button" onClick={() => restart()} className="btn-primary mt-8 w-full py-4">
            <Refresh className="h-5 w-5" />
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
          <section className="card relative animate-fade overflow-hidden sm:p-8">
            <div className="mb-6 grid grid-cols-2 gap-3" aria-hidden="true">
              {(["a", "b"] as const).map((p, i) => (
                <span
                  key={p}
                  className="flex min-w-0 animate-rise items-center gap-3 rounded-xl border border-good/25 bg-good-soft px-3 py-3"
                  style={{ animationDelay: `${i * 120}ms` }}
                >
                  <span className={`${p === "a" ? "party-a" : "party-b"} h-8 w-8 rounded-full text-sm`}>
                    {p.toUpperCase()}
                  </span>
                  <span className="min-w-0 flex-1 truncate font-medium text-ink" dir="auto">
                    {deal.parties[p].name}
                  </span>
                  <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-good text-paper">
                    <Check className="h-4 w-4" />
                  </span>
                </span>
              ))}
            </div>
            <h2 className="display text-[2.6rem] text-ink">{t("bothSaidYes")}</h2>
            <p className="mt-3 text-lg leading-relaxed text-muted">
              {t("bothSaidYesBody", { a: deal.parties.a.name, b: deal.parties.b.name })}
            </p>
            <button
              type="button"
              onClick={seal}
              disabled={busy}
              className="btn-seal mt-8 w-full py-5 text-speak"
            >
              {busy ? (
                <span className="inline-flex items-center gap-3">
                  <Spinner /> {t("sealing")}
                </span>
              ) : (
                <>
                  <Seal className="h-7 w-7" />
                  {t("sealDeal")}
                </>
              )}
            </button>
          </section>
        ))}

      {deal && step !== "SETUP" && step !== "SEALED" && step !== "STOPPED" && (
        <button
          type="button"
          onClick={() => {
            tts.cancel();
            restart();
          }}
          className="btn-link mt-4 w-full text-muted no-underline hover:text-ink"
        >
          <Refresh className="h-4 w-4" />
          <span className="underline decoration-line-strong underline-offset-4">{t("startOver")}</span>
        </button>
      )}

      {state.error && (
        <Toast
          message={state.error}
          onDismiss={() => dispatch({ type: "ERROR", message: null })}
        />
      )}
    </main>
      {hasRecord && deal && (
        <aside className="mt-8 min-w-0 lg:col-start-2 xl:col-start-3 xl:row-start-1 xl:mt-0 xl:self-start xl:sticky xl:top-24">
          <TermsTable deal={deal} scenarios={catalogue.scenarios} />
        </aside>
      )}
    </div>
    <AppFooter />
    </div>
    </ServerSttContext.Provider>
  );
}

/** Every term of the deal so far, labelled in the interface language. */
function TermsTable({ deal, scenarios }: { deal: Deal; scenarios: Scenario[] | null }) {
  const { t } = useI18n();
  const scenario = scenarios?.find((s) => s.id === deal.deal_type);
  const entries = Object.entries(deal.terms);
  const settled = entries.filter(([, value]) => value !== null).length;
  const sealed = deal.status === "sealed";
  return (
    <section className="overflow-hidden rounded-xl border border-line bg-surface shadow-sheet">
      <header className="border-b border-line px-5 pb-4 pt-4">
        <div className="flex items-center gap-3">
          <h3 className="text-base font-medium text-ink">{t("termsSoFar")}</h3>
          <span
            className={`ms-auto inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono text-[0.7rem] ${
              sealed ? "border-seal/40 bg-seal-soft text-seal-ink" : "border-line-strong text-muted"
            }`}
          >
            <span
              aria-hidden="true"
              className={`h-1.5 w-1.5 rounded-full ${sealed ? "bg-seal" : "animate-pulse bg-warn"}`}
            />
            {t(`status_${deal.status}`)}
          </span>
        </div>
        {scenario && (
          <p className="mt-1.5 flex items-center gap-2 text-sm text-muted">
            <ScenarioIcon id={scenario.id} emoji={scenario.icon} className="h-4 w-4" />
            {scenario.name}
          </p>
        )}
        <div className="mt-3 flex items-center gap-3" aria-hidden="true">
          <span className="h-1 flex-1 overflow-hidden rounded-full bg-line-strong">
            <span
              className={`block h-full rounded-full transition-[width] duration-700 ease-out ${sealed ? "bg-seal" : "bg-ink"}`}
              style={{ width: `${entries.length ? (settled / entries.length) * 100 : 0}%` }}
            />
          </span>
          <span className="font-mono text-xs tabular-nums text-muted">
            {settled}/{entries.length}
          </span>
        </div>
      </header>
      <dl className="divide-y divide-line text-[0.95rem]">
        {entries.map(([field, value]) => {
          const spec = scenario?.fields.find((f) => f.id === field) ?? findField(scenarios, field);
          const said = value !== null;
          return (
            <div key={field} className="grid grid-cols-[auto_minmax(0,1fr)_minmax(0,1fr)] items-baseline gap-x-3 px-5 py-2.5">
              <span
                aria-hidden="true"
                className={`h-1.5 w-1.5 translate-y-[-0.15em] rounded-full transition-colors duration-500 ${
                  said ? (sealed ? "bg-seal" : "bg-good") : "border border-muted/50"
                }`}
              />
              <dt className="text-muted">{spec?.label ?? field.replace(/_/g, " ")}</dt>
              <dd
                key={String(value)}
                className={`text-end ${said ? "animate-fade font-medium text-ink" : "text-sm italic text-muted/50"}`}
              >
                {said ? `${showValue(spec, value)}` : t("notSaidYet")}
              </dd>
            </div>
          );
        })}
      </dl>
    </section>
  );
}
