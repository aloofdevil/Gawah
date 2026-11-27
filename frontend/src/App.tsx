// Friday-night driver for the flow. Every step is wired to the (mock) API by
// typing — the "type instead" path that must keep working all weekend. The
// voice hooks (useSTT / useTTS) and the real screens land on Saturday.

import { useEffect, useReducer, useState } from "react";
import {
  createDeal,
  getConfig,
  getReadback,
  sealDeal,
  sendConfirm,
  sendConsent,
  sendUtterance,
  USE_MOCK,
} from "./api";
import {
  expectedFieldFor,
  flowReducer,
  initialFlowState,
  MAX_UNCLEAR_TRIES,
  partyForStep,
  progressIndex,
  PROGRESS_STEPS,
  STEP_LABEL,
} from "./flow";
import type { Step } from "./flow";
import Setup from "./screens/Setup";
import type { ConfigResponse, CreateDealRequest, Deal, PartyId } from "./types";

export default function App() {
  const [state, dispatch] = useReducer(flowReducer, initialFlowState);
  const [config, setConfig] = useState<ConfigResponse | null>(null);
  const [text, setText] = useState("");
  const [readback, setReadback] = useState<{ text: string; lang: string } | null>(null);

  useEffect(() => {
    getConfig().then(setConfig).catch(() => setConfig(null));
  }, []);

  const { step, deal, question, busy } = state;

  // Fetch the readback whenever we land on a readback step.
  useEffect(() => {
    if (!deal || (step !== "READBACK_A" && step !== "READBACK_B")) {
      setReadback(null);
      return;
    }
    const party: PartyId = step === "READBACK_A" ? "a" : "b";
    let cancelled = false;
    getReadback(deal.id, party)
      .then((response) => {
        if (!cancelled) setReadback(response);
      })
      .catch((error: Error) => dispatch({ type: "ERROR", message: error.message }));
    return () => {
      cancelled = true;
    };
  }, [deal, step]);

  async function run(work: () => Promise<void>) {
    dispatch({ type: "BUSY", busy: true });
    try {
      await work();
      setText("");
    } catch (error) {
      dispatch({ type: "ERROR", message: (error as Error).message });
    }
  }

  function start(body: CreateDealRequest) {
    void run(async () => {
      const created = await createDeal(body);
      dispatch({ type: "DEAL_CREATED", deal: created });
    });
  }

  function answerYesNo(party: PartyId, transcript: string) {
    if (!deal || !transcript.trim()) return;
    const isConsent = step === "CONSENT_A" || step === "CONSENT_B";
    void run(async () => {
      const response = isConsent
        ? await sendConsent(deal.id, party, transcript)
        : await sendConfirm(deal.id, party, transcript);
      dispatch({
        type: isConsent ? "CONSENT_RESULT" : "CONFIRM_RESULT",
        party,
        result: response.result,
        deal: response.deal,
      });
    });
  }

  function speak(transcript: string) {
    if (!deal || !transcript.trim()) return;
    const mode = step === "CORRECTION" ? "correction" : step === "SPEAK" ? "initial" : "answer";
    void run(async () => {
      const response = await sendUtterance(
        deal.id,
        "a",
        transcript,
        mode,
        expectedFieldFor(state),
      );
      dispatch({
        type: "UTTERANCE_RESULT",
        deal: response.deal,
        question: response.next_question,
      });
    });
  }

  function seal() {
    if (!deal) return;
    void run(async () => {
      const response = await sealDeal(deal.id);
      dispatch({ type: "SEALED", seal: response });
    });
  }

  const party = partyForStep(step);
  const partyName = deal && party ? deal.parties[party].name : "";
  const showYesNoButtons = state.unclearTries >= MAX_UNCLEAR_TRIES;

  return (
    <main className="mx-auto min-h-screen max-w-xl px-5 py-8">
      <header className="mb-6">
        <h1 className="text-3xl font-bold tracking-tight text-teal-800">Gawah</h1>
        <p className="text-base text-stone-500">A deal anyone can speak, and nobody can quietly change.</p>
        <Banner config={config} />
      </header>

      <Progress step={step} />

      {state.error && (
        <p className="mb-5 rounded-xl bg-red-50 px-4 py-3 text-base text-red-800">
          {state.error}
        </p>
      )}

      {step === "SETUP" && <Setup busy={busy} onStart={start} />}

      {step === "STOPPED" && (
        <Panel title="Deal stopped">
          <p className="text-speak">
            Someone said no. Nothing was recorded as agreed.
          </p>
          <button
            onClick={() => dispatch({ type: "RESET" })}
            className="mt-5 w-full rounded-2xl bg-stone-800 px-6 py-4 text-lg text-white"
          >
            Start again
          </button>
        </Panel>
      )}

      {(step === "CONSENT_A" || step === "CONSENT_B") && party && (
        <Panel title={`${partyName}, do you agree to record this deal?`}>
          <p className="mb-4 text-base text-stone-600">
            Say <strong>haan</strong> / <strong>ಹೌದು</strong> to agree, or <strong>nahi</strong> /{" "}
            <strong>ಇಲ್ಲ</strong> to stop.
          </p>
          <TypeAnswer
            value={text}
            busy={busy}
            placeholder="haan"
            onChange={setText}
            onSubmit={() => answerYesNo(party, text)}
          />
          {showYesNoButtons && (
            <YesNoButtons busy={busy} onPick={(answer) => answerYesNo(party, answer)} />
          )}
        </Panel>
      )}

      {step === "SPEAK" && (
        <Panel title={`${partyName}, say the whole deal in one go`}>
          <p className="mb-4 text-base text-stone-600">
            For example: “Kal se kaam shuru, 800 rupaye roz, har shanivaar payment”
          </p>
          <TypeAnswer
            value={text}
            busy={busy}
            multiline
            placeholder="Kal se kaam shuru, 800 rupaye roz…"
            onChange={setText}
            onSubmit={() => speak(text)}
          />
        </Panel>
      )}

      {step === "CLARIFY" && question && (
        <Panel title={question.text}>
          <p className="mb-4 text-base text-stone-500">
            Missing: <code>{question.field}</code>
          </p>
          <TypeAnswer
            value={text}
            busy={busy}
            placeholder="…"
            onChange={setText}
            onSubmit={() => speak(text)}
          />
        </Panel>
      )}

      {(step === "READBACK_A" || step === "READBACK_B") && party && (
        <Panel title={`Reading the deal back to ${partyName}`}>
          <p className="text-speak leading-relaxed">
            {readback ? readback.text : "…"}
          </p>
          <button
            disabled={!readback}
            onClick={() => dispatch({ type: "READBACK_DONE", party })}
            className="mt-6 w-full rounded-2xl bg-teal-700 px-6 py-4 text-lg text-white disabled:bg-stone-300"
          >
            {partyName} has heard it
          </button>
        </Panel>
      )}

      {(step === "CONFIRM_A" || step === "CONFIRM_B") && party && (
        <Panel title={`${partyName}, is this correct?`}>
          <TypeAnswer
            value={text}
            busy={busy}
            placeholder="haan"
            onChange={setText}
            onSubmit={() => answerYesNo(party, text)}
          />
          {showYesNoButtons && (
            <YesNoButtons busy={busy} onPick={(answer) => answerYesNo(party, answer)} />
          )}
        </Panel>
      )}

      {step === "CORRECTION" && (
        <Panel title="Kya galat hai? What should it say instead?">
          <p className="mb-4 text-base text-stone-600">
            Say only the part that is wrong — for example “nahi, 900 rupaye”. Both
            people will hear the deal again afterwards.
          </p>
          <TypeAnswer
            value={text}
            busy={busy}
            placeholder="nahi, 900 rupaye"
            onChange={setText}
            onSubmit={() => speak(text)}
          />
        </Panel>
      )}

      {step === "SEALED" && deal && (
        <Panel title={deal.seal ? "Sealed" : "Both agreed"}>
          {deal.seal ? (
            <div className="space-y-3">
              <p className="text-speak">Both said haan. The deal is sealed.</p>
              <p className="break-all font-mono text-sm text-stone-600">
                {deal.seal.hash.slice(0, 16)}…
              </p>
              <p className="text-sm text-stone-500">Sealed at {deal.seal.sealed_at}</p>
            </div>
          ) : (
            <button
              onClick={seal}
              disabled={busy}
              className="w-full rounded-2xl bg-teal-700 px-6 py-5 text-speak font-semibold text-white disabled:bg-stone-300"
            >
              {busy ? "Sealing…" : "Seal the deal"}
            </button>
          )}
        </Panel>
      )}

      {deal && <TermsTable deal={deal} />}
    </main>
  );
}

function Panel({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-stone-200 bg-white p-6 shadow-sm">
      <h2 className="mb-4 text-2xl font-semibold leading-snug">{title}</h2>
      {children}
    </section>
  );
}

interface TypeAnswerProps {
  value: string;
  busy: boolean;
  placeholder: string;
  multiline?: boolean;
  onChange: (value: string) => void;
  onSubmit: () => void;
}

function TypeAnswer({
  value,
  busy,
  placeholder,
  multiline,
  onChange,
  onSubmit,
}: TypeAnswerProps) {
  return (
    <div className="space-y-3">
      {multiline ? (
        <textarea
          value={value}
          rows={3}
          placeholder={placeholder}
          onChange={(event) => onChange(event.target.value)}
          className="w-full rounded-xl border border-stone-300 px-4 py-3 text-speak focus:border-teal-600 focus:outline-none"
        />
      ) : (
        <input
          value={value}
          placeholder={placeholder}
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") onSubmit();
          }}
          className="w-full rounded-xl border border-stone-300 px-4 py-4 text-speak focus:border-teal-600 focus:outline-none"
        />
      )}
      <button
        onClick={onSubmit}
        disabled={busy || value.trim().length === 0}
        className="w-full rounded-2xl bg-teal-700 px-6 py-4 text-lg font-semibold text-white disabled:bg-stone-300 disabled:text-stone-500"
      >
        {busy ? "…" : "Send"}
      </button>
    </div>
  );
}

function YesNoButtons({
  busy,
  onPick,
}: {
  busy: boolean;
  onPick: (answer: string) => void;
}) {
  return (
    <div className="mt-4 grid grid-cols-2 gap-3">
      <button
        disabled={busy}
        onClick={() => onPick("haan")}
        className="rounded-2xl bg-teal-700 px-4 py-4 text-lg text-white disabled:bg-stone-300"
      >
        हाँ / ಹೌದು
      </button>
      <button
        disabled={busy}
        onClick={() => onPick("nahi")}
        className="rounded-2xl bg-stone-700 px-4 py-4 text-lg text-white disabled:bg-stone-300"
      >
        नहीं / ಇಲ್ಲ
      </button>
    </div>
  );
}

function Banner({ config }: { config: ConfigResponse | null }) {
  const label = USE_MOCK
    ? "mock data"
    : config
      ? `${config.stt} speech · ${config.extractor} extractor`
      : "connecting…";
  return (
    <p className="mt-2 inline-block rounded-full bg-amber-100 px-3 py-1 text-sm text-amber-900">
      {label}
    </p>
  );
}

function Progress({ step }: { step: Step }) {
  const index = progressIndex(step);
  const total = PROGRESS_STEPS.length - 1;
  return (
    <div className="mb-5">
      <div className="h-2 w-full overflow-hidden rounded-full bg-stone-200">
        <div
          className="h-full rounded-full bg-teal-600 transition-all"
          style={{ width: `${(index / total) * 100}%` }}
        />
      </div>
      <p className="mt-1 text-sm text-stone-500">{STEP_LABEL[step]}</p>
    </div>
  );
}

function TermsTable({ deal }: { deal: Deal }) {
  return (
    <section className="mt-6 rounded-2xl border border-stone-200 bg-white p-5">
      <h3 className="mb-3 text-base font-semibold text-stone-500">
        Terms so far · {deal.id} · {deal.status}
      </h3>
      <dl className="grid grid-cols-2 gap-y-2 text-base">
        {Object.entries(deal.terms).map(([field, value]) => (
          <div key={field} className="contents">
            <dt className="text-stone-500">{field}</dt>
            <dd className={value === null ? "text-stone-400" : "font-medium"}>
              {value === null ? "not said yet" : String(value)}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
