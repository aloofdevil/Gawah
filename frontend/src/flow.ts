// The flow state machine (Part 2.6). Screens dispatch results; this file decides
// what comes next, so the step order lives in exactly one place.
//
// SETUP -> CONSENT_A -> CONSENT_B -> SPEAK -> CLARIFY
//       -> READBACK_A -> CONFIRM_A -> READBACK_B -> CONFIRM_B -> SEALED
//
// A "no" at consent stops the deal. A "no" at confirm sends us to CORRECTION,
// which resets both confirmations and replays the readback to both parties.

import type { UiKey } from "./i18n";
import type { Deal, NextQuestion, PartyId, Seal, TermField, YesNo } from "./types";

export type Step =
  | "SETUP"
  | "CONSENT_A"
  | "CONSENT_B"
  | "SPEAK"
  | "CLARIFY"
  | "READBACK_A"
  | "CONFIRM_A"
  | "READBACK_B"
  | "CONFIRM_B"
  | "CORRECTION"
  | "SEALED"
  | "STOPPED";

/** After 2 unclear answers, the screen shows yes/no buttons instead. */
export const MAX_UNCLEAR_TRIES = 2;

export interface FlowState {
  step: Step;
  deal: Deal | null;
  question: NextQuestion | null;
  /** Which party a correction came from, so we know whose readback to replay. */
  correctionFrom: PartyId | null;
  /** Consecutive unclear answers on the current yes/no question. */
  unclearTries: number;
  /** How many times the backend has re-asked the same gap question. */
  questionRepeats: number;
  busy: boolean;
  error: string | null;
}

export const initialFlowState: FlowState = {
  step: "SETUP",
  deal: null,
  question: null,
  correctionFrom: null,
  unclearTries: 0,
  questionRepeats: 0,
  busy: false,
  error: null,
};

export type FlowAction =
  | { type: "BUSY"; busy: boolean }
  | { type: "ERROR"; message: string | null }
  | { type: "DEAL_CREATED"; deal: Deal }
  | { type: "CONSENT_RESULT"; party: PartyId; result: YesNo; deal: Deal }
  | { type: "UTTERANCE_RESULT"; deal: Deal; question: NextQuestion | null }
  | { type: "CONFIRM_RESULT"; party: PartyId; result: YesNo; deal: Deal }
  | { type: "START_CORRECTION"; party: PartyId }
  | { type: "READBACK_DONE"; party: PartyId }
  | { type: "SEALED"; seal: Seal }
  // The server knows something we do not: consent was refused, or the deal is
  // already sealed. Jump to the step that matches rather than showing an error
  // the person can do nothing about.
  | { type: "RESYNC"; deal: Deal; step: Step }
  | { type: "RESET" };

/** Which party answers the yes/no question on this step, if any. */
export function partyForStep(step: Step): PartyId | null {
  switch (step) {
    case "CONSENT_A":
    case "CONFIRM_A":
    case "READBACK_A":
      return "a";
    case "CONSENT_B":
    case "CONFIRM_B":
    case "READBACK_B":
      return "b";
    // Terms are always spoken and corrected by Party A (rule 2.6.2).
    case "SPEAK":
    case "CLARIFY":
    case "CORRECTION":
      return "a";
    default:
      return null;
  }
}

/** The field the next utterance should answer, or null for free speech. */
export function expectedFieldFor(state: FlowState): TermField | null {
  return state.step === "CLARIFY" ? (state.question?.field ?? null) : null;
}

export function flowReducer(state: FlowState, action: FlowAction): FlowState {
  switch (action.type) {
    case "BUSY":
      return { ...state, busy: action.busy, error: action.busy ? null : state.error };

    case "ERROR":
      return { ...state, busy: false, error: action.message };

    case "DEAL_CREATED":
      return {
        ...initialFlowState,
        step: "CONSENT_A",
        deal: action.deal,
      };

    case "CONSENT_RESULT": {
      const base = { ...state, deal: action.deal, busy: false, error: null };
      if (action.result === "unclear") {
        return { ...base, unclearTries: state.unclearTries + 1 };
      }
      if (action.result === "no") {
        // Either party saying no stops the deal (rule 2.6.1).
        return { ...base, step: "STOPPED", unclearTries: 0 };
      }
      return {
        ...base,
        unclearTries: 0,
        step: action.party === "a" ? "CONSENT_B" : "SPEAK",
      };
    }

    case "UTTERANCE_RESULT": {
      // The same field coming back means the answer was not understood.
      const repeated =
        action.question !== null && action.question.field === state.question?.field;
      const base = {
        ...state,
        deal: action.deal,
        question: action.question,
        busy: false,
        error: null,
        unclearTries: 0,
        questionRepeats: repeated ? state.questionRepeats + 1 : 0,
      };
      if (action.question) {
        return { ...base, step: "CLARIFY" };
      }
      // No gaps left. A correction replays the readback to both parties,
      // starting with whoever did not raise it, so A always hears it first.
      return { ...base, step: "READBACK_A", correctionFrom: null };
    }

    case "CONFIRM_RESULT": {
      const base = { ...state, deal: action.deal, busy: false, error: null };
      if (action.result === "unclear") {
        return { ...base, unclearTries: state.unclearTries + 1 };
      }
      if (action.result === "no") {
        return { ...base, step: "CORRECTION", correctionFrom: action.party, unclearTries: 0 };
      }
      return {
        ...base,
        unclearTries: 0,
        step: action.party === "a" ? "READBACK_B" : "SEALED",
      };
    }

    case "READBACK_DONE":
      // The summary has been spoken (or shown). Now ask that party to confirm.
      return {
        ...state,
        step: action.party === "a" ? "CONFIRM_A" : "CONFIRM_B",
        unclearTries: 0,
        busy: false,
      };

    case "START_CORRECTION":
      return { ...state, step: "CORRECTION", correctionFrom: action.party, unclearTries: 0 };

    case "SEALED":
      return state.deal
        ? {
            ...state,
            busy: false,
            error: null,
            step: "SEALED",
            deal: { ...state.deal, status: "sealed", seal: action.seal },
          }
        : state;

    case "RESYNC":
      return {
        ...state,
        deal: action.deal,
        step: action.step,
        busy: false,
        error: null,
        unclearTries: 0,
        questionRepeats: 0,
      };

    case "RESET":
      return initialFlowState;

    default:
      return state;
  }
}

/**
 * Where to resume a deal that is already under way — after a reload, or when a
 * phone is handed over. Derived entirely from the deal, so it needs nothing the
 * API does not already return.
 *
 * A deal still missing terms resumes at SPEAK: `initial` only fills empty
 * fields, so re-stating the deal cannot overwrite anything already agreed, and
 * whatever is still missing comes back as a gap question.
 */
export function stepForDeal(deal: Deal): Step {
  if (deal.status === "sealed") return "SEALED";
  if (deal.consent.a === false || deal.consent.b === false) return "STOPPED";
  if (deal.consent.a !== true) return "CONSENT_A";
  if (deal.consent.b !== true) return "CONSENT_B";
  if (deal.status === "confirming") {
    // Anyone who has not confirmed hears the whole deal again first.
    return deal.confirmations.a !== true ? "READBACK_A" : "READBACK_B";
  }
  return "SPEAK";
}

/** Progress bar: the visible steps, in order. */
export const PROGRESS_STEPS: Step[] = [
  "SETUP",
  "CONSENT_A",
  "CONSENT_B",
  "SPEAK",
  "CLARIFY",
  "READBACK_A",
  "CONFIRM_A",
  "READBACK_B",
  "CONFIRM_B",
  "SEALED",
];

/** Translation key of each step's name (i18n/locales). */
export const STEP_LABEL: Record<Step, UiKey> = {
  SETUP: "stepSetup",
  CONSENT_A: "stepConsent",
  CONSENT_B: "stepConsent",
  SPEAK: "stepSpeak",
  CLARIFY: "stepQuestions",
  READBACK_A: "stepReadback",
  CONFIRM_A: "stepConfirm",
  READBACK_B: "stepReadback",
  CONFIRM_B: "stepConfirm",
  CORRECTION: "stepCorrection",
  SEALED: "stepSealed",
  STOPPED: "stepStopped",
};

export function progressIndex(step: Step): number {
  if (step === "CORRECTION") return PROGRESS_STEPS.indexOf("READBACK_A");
  const index = PROGRESS_STEPS.indexOf(step);
  return index === -1 ? 0 : index;
}
