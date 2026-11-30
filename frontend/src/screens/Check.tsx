// /check — the two-minute test that only a real device can answer.
//
// Everything else about this app is proven by `npm run smoke`, in jsdom, with a
// fake recogniser. Three things it cannot prove, because they are facts about
// the machine in front of you:
//
//   1. does this browser have a recogniser at all
//   2. does a Hindi / Kannada / English voice exist on this device
//   3. does what Chrome actually hears survive our extractor
//
// (3) is the one that matters. A recogniser that writes "आठ सौ" where we expect
// "aath sau" is not a transcription problem, it is a broken deal. So this page
// does not stop at showing the transcript: it posts the heard text through the
// real API and shows the terms that came back.
//
// It is for us, not for the people using Gawah, so it stays in English.

import { useCallback, useRef, useState } from "react";
import { createDeal, sendConsent, sendUtterance, USE_MOCK } from "../api";
import { useSTT } from "../hooks/useSTT";
import { useTTS } from "../hooks/useTTS";
import Spinner from "../components/Spinner";
import { LANG_LABEL, SPEECH_LOCALE } from "../types";
import type { Lang, Terms } from "../types";

// The Part 4 sentences, one per language. Say these, not something else: the
// expectations below are what the contract says they must produce.
// The device check covers the three languages the plan's Part 4 script was written in.
const SCRIPT: Partial<Record<Lang, { say: string; expect: Partial<Terms> }>> = {
  hi: {
    say: "कल से काम शुरू, 800 रुपये रोज़, हर शनिवार पेमेंट",
    expect: { rate: 800, unit: "day", pay_schedule: "weekly_saturday", start_date: "tomorrow" },
  },
  kn: {
    say: "ನಾಳೆಯಿಂದ ಕೆಲಸ, ದಿನಕ್ಕೆ 800 ರೂಪಾಯಿ, ಪ್ರತಿ ಶನಿವಾರ ಸಂಬಳ",
    expect: { rate: 800, unit: "day", pay_schedule: "weekly_saturday", start_date: "tomorrow" },
  },
  en: {
    say: "Work starts tomorrow, 800 rupees a day, payment every Saturday",
    expect: { rate: 800, unit: "day", pay_schedule: "weekly_saturday", start_date: "tomorrow" },
  },
};

const LANGS: Lang[] = ["hi", "kn", "en"];

interface Attempt {
  heard: string;
  terms: Terms | null;
  error: string | null;
}

type Verdict = "good" | "partial" | "bad";

function gradeAttempt(attempt: Attempt, lang: Lang): { verdict: Verdict; wrong: string[] } {
  if (attempt.error || !attempt.terms) return { verdict: "bad", wrong: [] };
  const expected = SCRIPT[lang]!.expect;
  const wrong = (Object.keys(expected) as (keyof Terms)[]).filter(
    (field) => attempt.terms![field] !== expected[field],
  );
  if (wrong.length === 0) return { verdict: "good", wrong };
  // Getting the rate right is most of the battle; the rest can be asked.
  return { verdict: wrong.includes("rate") ? "bad" : "partial", wrong };
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-b border-stone-100 py-2 last:border-0">
      <span className="text-stone-500">{label}</span>
      <span className="text-right font-medium text-stone-800">{children}</span>
    </div>
  );
}

function Yes() {
  return <span className="text-teal-700">yes</span>;
}
function No() {
  return <span className="text-red-600">no</span>;
}

export default function Check() {
  const [attempts, setAttempts] = useState<Partial<Record<Lang, Attempt>>>({});
  const [busy, setBusy] = useState<Lang | null>(null);
  const [copied, setCopied] = useState(false);

  // useSTT takes one callback, but three buttons can start it. The ref says
  // which language the running session belongs to.
  const activeLang = useRef<Lang | null>(null);

  const onHeard = useCallback(async (heard: string) => {
    const lang = activeLang.current;
    if (!lang) return;
    setBusy(lang);
    setAttempts((prev) => ({ ...prev, [lang]: { heard, terms: null, error: null } }));
    try {
      // The whole chain, exactly as the app does it: a real deal, real consent
      // from both sides, a real utterance, the real extractor. A throwaway
      // draft, never sealed. Consent is not optional — the backend returns 409
      // on an utterance before both parties have agreed, and so it should.
      const deal = await createDeal({
        name_a: "Mic check",
        lang_a: lang,
        name_b: "Mic check",
        lang_b: lang,
      });
      await sendConsent(deal.id, "a", "haan");
      await sendConsent(deal.id, "b", "haan");
      const response = await sendUtterance(deal.id, "a", heard, "initial", null);
      setAttempts((prev) => ({ ...prev, [lang]: { heard, terms: response.deal.terms, error: null } }));
    } catch (caught) {
      setAttempts((prev) => ({
        ...prev,
        [lang]: { heard, terms: null, error: (caught as Error).message || "The server said no." },
      }));
    } finally {
      setBusy(null);
    }
  }, []);

  const stt = useSTT(onHeard);
  const tts = useTTS("browser");

  function listen(lang: Lang) {
    activeLang.current = lang;
    setAttempts((prev) => ({ ...prev, [lang]: undefined }));
    stt.reset();
    stt.start(lang);
  }

  // This page tests the plan's three languages only.
  const missingHere = tts.missingVoices.filter((lang) => LANGS.includes(lang));
  const borrowedHere = tts.borrowedVoices.filter((lang) => LANGS.includes(lang));
  const report = buildReport(attempts, stt.supported, missingHere, borrowedHere);

  async function copyReport() {
    try {
      await navigator.clipboard.writeText(report);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  return (
    <main className="mx-auto min-h-screen max-w-xl px-4 pb-16 pt-6 sm:px-5 sm:pt-8">
      <h1 className="text-3xl font-bold tracking-tight text-teal-800">Device check</h1>
      <p className="mt-1 text-base text-stone-500">
        Two minutes, in the browser you plan to demo with. This is the only part of Gawah the
        automated checks cannot do for you.
      </p>

      <section className="mt-6 rounded-2xl bg-white p-5 shadow-sm">
        <h2 className="text-lg font-semibold text-stone-800">This browser</h2>
        <div className="mt-2 text-base">
          <Row label="Can listen (Web Speech)">{stt.supported ? <Yes /> : <No />}</Row>
          <Row label="Can speak (speechSynthesis)">
            {typeof window !== "undefined" && "speechSynthesis" in window ? <Yes /> : <No />}
          </Row>
          <Row label="Can record (MediaRecorder)">
            {typeof window !== "undefined" && "MediaRecorder" in window ? <Yes /> : <No />}
          </Row>
          <Row label="Secure context (mic needs it)">
            {typeof window !== "undefined" && window.isSecureContext ? <Yes /> : <No />}
          </Row>
          <Row label="Talking to">{USE_MOCK ? "mock data" : "the real backend"}</Row>
        </div>
        {!stt.supported && (
          <p className="mt-3 rounded-xl bg-amber-50 px-4 py-3 text-base text-amber-900">
            No recogniser here — this is the Firefox and Safari path. The app stays usable by
            typing, which is the point, but the mic test below needs Chrome.
          </p>
        )}
      </section>

      <section className="mt-5 rounded-2xl bg-white p-5 shadow-sm">
        <h2 className="text-lg font-semibold text-stone-800">Voices on this device</h2>
        <p className="mt-1 text-sm text-stone-500">
          A language with no voice falls back to showing the words very large. That is a working
          path, not a failure — but it is worth knowing which one you are demoing. Chrome adds its
          remote voices a moment after the device&rsquo;s own, so this waits before saying no.
        </p>
        <div className="mt-2 text-base">
          {LANGS.map((lang) => {
            const missing = missingHere.includes(lang);
            const borrowed = borrowedHere.includes(lang);
            const known = tts.voicesSettled;
            return (
              <div
                key={lang}
                className="flex items-center justify-between gap-3 border-b border-stone-100 py-2 last:border-0"
              >
                <span className="text-stone-700">{LANG_LABEL[lang]}</span>
                <span className="flex items-center gap-3">
                  {!known ? (
                    <span className="text-stone-400">checking…</span>
                  ) : missing ? (
                    <span className="text-amber-700">no voice — big text</span>
                  ) : borrowed ? (
                    <span className="text-amber-700">read by the Hindi voice</span>
                  ) : (
                    <span className="text-teal-700">voice found</span>
                  )}
                  <button
                    type="button"
                    onClick={() => void tts.speak(SCRIPT[lang]!.say, lang)}
                    disabled={!known || missing || tts.speaking}
                    className="min-h-11 rounded-lg border border-stone-300 px-4 py-2 text-sm text-stone-700
                               disabled:opacity-40"
                  >
                    Hear it
                  </button>
                </span>
              </div>
            );
          })}
        </div>
      </section>

      <section className="mt-5 rounded-2xl bg-white p-5 shadow-sm">
        <h2 className="text-lg font-semibold text-stone-800">Say the sentence</h2>
        <p className="mt-1 text-sm text-stone-500">
          Read each line out loud. Gawah shows you what it heard and the terms it pulled out —
          all three must come back 800 a day, every Saturday, starting tomorrow.
        </p>

        {LANGS.map((lang) => {
          const attempt = attempts[lang];
          const grade = attempt ? gradeAttempt(attempt, lang) : null;
          const thisOne = stt.listening && activeLang.current === lang;
          return (
            <div key={lang} className="mt-4 border-t border-stone-100 pt-4 first:border-0">
              <div className="flex items-baseline justify-between gap-3">
                <h3 className="font-semibold text-stone-800">{LANG_LABEL[lang]}</h3>
                <span className="text-xs text-stone-400">{SPEECH_LOCALE[lang]}</span>
              </div>
              <p className="mt-2 rounded-xl bg-stone-50 px-4 py-3 text-xl leading-snug text-stone-800">
                {SCRIPT[lang]!.say}
              </p>

              <button
                type="button"
                onClick={() => (thisOne ? stt.stop() : listen(lang))}
                disabled={!stt.supported || busy !== null || (stt.listening && !thisOne)}
                className="mt-3 w-full rounded-xl bg-teal-700 px-4 py-3 text-lg font-semibold
                           text-white disabled:opacity-40"
              >
                {thisOne ? "Listening — tap to stop" : busy === lang ? "Checking…" : "Say it"}
              </button>

              {thisOne && stt.interim && (
                <p className="mt-2 text-base italic text-stone-400">{stt.interim}</p>
              )}
              {thisOne && !stt.interim && (
                <p className="mt-2 text-base text-stone-400">
                  Listening. It stops on its own after a short pause.
                </p>
              )}
              {stt.error && activeLang.current === lang && !attempt && (
                <p className="mt-2 text-base text-red-700">{stt.error}</p>
              )}

              {attempt && (
                <div className="mt-3 rounded-xl border border-stone-200 p-4">
                  <p className="text-sm text-stone-500">It heard</p>
                  <p className="text-lg text-stone-900">{attempt.heard || "— nothing —"}</p>

                  {busy === lang && (
                    <p className="mt-3 inline-flex items-center gap-2 text-stone-500">
                      <Spinner /> extracting…
                    </p>
                  )}

                  {attempt.error && <p className="mt-3 text-base text-red-700">{attempt.error}</p>}

                  {attempt.terms && grade && (
                    <>
                      <p className="mt-3 text-sm text-stone-500">It understood</p>
                      <div className="text-base">
                        <Row label="rate">{String(attempt.terms.rate)}</Row>
                        <Row label="unit">{String(attempt.terms.unit)}</Row>
                        <Row label="pay_schedule">{String(attempt.terms.pay_schedule)}</Row>
                        <Row label="start_date">{String(attempt.terms.start_date)}</Row>
                      </div>
                      <p
                        className={`mt-3 rounded-lg px-3 py-2 text-base ${
                          grade.verdict === "good"
                            ? "bg-teal-50 text-teal-900"
                            : grade.verdict === "partial"
                              ? "bg-amber-50 text-amber-900"
                              : "bg-red-50 text-red-900"
                        }`}
                      >
                        {grade.verdict === "good" && "All four terms correct. This language works."}
                        {grade.verdict === "partial" &&
                          `Rate is right; ${grade.wrong.join(", ")} did not come through. The app will ask for those, so the deal still completes.`}
                        {grade.verdict === "bad" &&
                          "The rate did not come through. Demo this language by typing, or demo a different one."}
                      </p>
                    </>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </section>

      <section className="mt-5 rounded-2xl bg-white p-5 shadow-sm">
        <h2 className="text-lg font-semibold text-stone-800">Report</h2>
        <p className="mt-1 text-sm text-stone-500">Paste this into the group chat.</p>
        <pre className="mt-3 overflow-x-auto rounded-xl bg-stone-900 p-4 text-sm leading-relaxed text-stone-100">
          {report}
        </pre>
        <button
          type="button"
          onClick={copyReport}
          className="mt-3 w-full rounded-xl border border-stone-300 px-4 py-3 text-lg
                     font-semibold text-stone-700"
        >
          {copied ? "Copied" : "Copy report"}
        </button>
      </section>
    </main>
  );
}

function buildReport(
  attempts: Partial<Record<Lang, Attempt>>,
  supported: boolean,
  missingVoices: Lang[],
  borrowedVoices: Lang[],
): string {
  const lines = [
    "Gawah device check",
    `when: ${new Date().toISOString()}`,
    `agent: ${typeof navigator === "undefined" ? "?" : navigator.userAgent}`,
    `recogniser: ${supported ? "yes" : "NO"}`,
    `voices missing: ${missingVoices.length ? missingVoices.join(", ") : "none"}`,
    `read by the Hindi voice: ${borrowedVoices.length ? borrowedVoices.join(", ") : "none"}`,
    `backend: ${USE_MOCK ? "mocks" : "real"}`,
    "",
  ];
  for (const lang of LANGS) {
    const attempt = attempts[lang];
    if (!attempt) {
      lines.push(`${lang}: not tested`);
      continue;
    }
    const { verdict, wrong } = gradeAttempt(attempt, lang);
    lines.push(`${lang}: ${verdict}${wrong.length ? ` (wrong: ${wrong.join(", ")})` : ""}`);
    lines.push(`   heard: ${attempt.heard || "nothing"}`);
    if (attempt.error) lines.push(`   error: ${attempt.error}`);
    if (attempt.terms) {
      const { rate, unit, pay_schedule, start_date } = attempt.terms;
      lines.push(`   terms: rate=${rate} unit=${unit} pay=${pay_schedule} start=${start_date}`);
    }
  }
  return lines.join("\n");
}
