// Mirrors the Deal object in the build plan (Part 2.4), generalised to scenarios:
// `deal_type` names the scenario and `terms` holds that scenario's terms.
// Languages live in i18n/languages.ts (one list for the whole app).

export type { Lang } from "./i18n/languages";
export { LANG_LABEL, SPEECH_LOCALE } from "./i18n/languages";
import type { Lang } from "./i18n/languages";

export type PartyId = "a" | "b";
/** A scenario's role id: employer, worker, doctor, patient, ... */
export type Role = string;
export type DealStatus = "drafting" | "confirming" | "sealed";

export type Unit = "day" | "week" | "month";

export type Weekday =
  | "monday"
  | "tuesday"
  | "wednesday"
  | "thursday"
  | "friday"
  | "saturday"
  | "sunday";

export type PaySchedule =
  | "daily"
  | "monthly"
  | "weekly_monday"
  | "weekly_tuesday"
  | "weekly_wednesday"
  | "weekly_thursday"
  | "weekly_friday"
  | "weekly_saturday"
  | "weekly_sunday";

export type StartDate = "today" | "tomorrow" | Weekday;

export interface Party {
  name: string;
  lang: Lang;
  role: Role;
}

/** One term's value. null always and only means "not said yet". */
export type TermValue = number | boolean | string | null;

/** Any scenario's terms, keyed by term id, in question order. */
export type Terms = Record<string, TermValue>;

/** Construction ("wage") terms, exactly as in contract 2.4. */
export interface WageTerms {
  rate: number | null;
  unit: Unit | null;
  pay_schedule: PaySchedule | null;
  work_hours: number | null;
  food_included: boolean | null;
  late_penalty_per_day: number | null;
  start_date: StartDate | null;
}

/** Question order, fixed by the contract (Part 2.4). */
export const REQUIRED_FIELDS = [
  "rate",
  "unit",
  "pay_schedule",
  "work_hours",
  "food_included",
  "late_penalty_per_day",
  "start_date",
] as const;

/** Construction's term ids. Other scenarios' ids come from the catalogue. */
export type WageField = (typeof REQUIRED_FIELDS)[number];
export type TermField = string;

export type UtteranceMode = "initial" | "answer" | "correction";

export interface Transcript {
  party: PartyId;
  text: string;
  lang: Lang;
  mode: UtteranceMode;
  field: TermField | null;
  at: string;
}

export interface Seal {
  hash: string;
  sealed_at: string;
}

export interface Deal {
  id: string;
  deal_type: string;
  status: DealStatus;
  parties: Record<PartyId, Party>;
  terms: Terms;
  consent: Record<PartyId, boolean | null>;
  confirmations: Record<PartyId, boolean | null>;
  transcripts: Transcript[];
  audio_hashes: string[];
  seal: Seal | null;
  created_at: string;
}

// ---- API payloads (Part 2.5) -------------------------------------------------

export interface HealthResponse {
  ok: boolean;
}

export interface ConfigResponse {
  stt: "browser" | "sarvam";
  tts: "browser" | "sarvam";
  extractor: "rules" | "llm";
}

export interface CreateDealRequest {
  name_a: string;
  lang_a: Lang;
  name_b: string;
  lang_b: Lang;
  /** Scenario id; the backend defaults to "wage" (construction). */
  deal_type?: string;
}

export type YesNo = "yes" | "no" | "unclear";

export interface YesNoResponse {
  result: YesNo;
  deal: Deal;
}

export type TermKind = "money" | "count" | "hours" | "bool" | "choice" | "day" | "unit" | "schedule";

/** A fixed answer shown as a button. Its label is sent as the transcript. */
export interface TermOption {
  value: TermValue;
  label: string;
}

export interface NextQuestion {
  field: TermField;
  /** Every term this one question covers (rate + unit are asked together). */
  fields?: TermField[];
  text: string;
  lang: Lang;
  kind?: TermKind;
  options?: TermOption[];
}

// ---- scenario catalogue (GET /api/scenarios?lang=) -----------------------------

export interface ScenarioField {
  id: TermField;
  kind: TermKind;
  label: string;
  options: TermOption[];
}

export interface Scenario {
  id: string;
  icon: string;
  name: string;
  description: string;
  example: string;
  roles: Record<PartyId, { id: Role; label: string }>;
  fields: ScenarioField[];
}

export interface UtteranceRequest {
  party: PartyId;
  transcript: string;
  mode: UtteranceMode;
  expected_field: TermField | null;
}

export interface UtteranceResponse {
  deal: Deal;
  next_question: NextQuestion | null;
}

export interface ReadbackResponse {
  text: string;
  lang: Lang;
}

export interface AudioResponse {
  sha256: string;
}

export interface SealResponse {
  hash: string;
  sealed_at: string;
}

/** The sealed snapshot the receipt file carries, plus its hash. */
export interface Receipt {
  payload: {
    id: string;
    parties: Record<PartyId, Party>;
    terms: Terms;
    consent: Record<PartyId, boolean | null>;
    confirmations: Record<PartyId, boolean | null>;
    transcripts: Transcript[];
    audio_hashes: string[];
    sealed_at: string;
  };
  hash: string;
}

export interface ChangedField {
  field: string;
  receipt_value: unknown;
  original_value: unknown;
}

export interface VerifyResponse {
  valid: boolean;
  reason: string;
  changed_fields: ChangedField[];
}

export interface SttResponse {
  text: string;
}

/** Every backend error is {"detail": "message"}. */
export interface ApiErrorBody {
  detail: string;
}
