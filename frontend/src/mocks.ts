// Mock backend for P1. Lets every screen be built and clicked through before the
// real API exists. Fixtures come from contract/ so P2 and P3 test against the
// same shapes — src/contract/ holds generated copies, kept in step by
// `npm run sync:contract`. Flip USE_MOCK in api.ts to switch to the real backend.

import dealNew from "./contract/deal_new.json";
import dealSealed from "./contract/deal_sealed.json";
import type {
  Scenario,
  ScenarioField,
  TermValue,
  WageTerms,
  ConfigResponse,
  CreateDealRequest,
  Deal,
  Lang,
  NextQuestion,
  PartyId,
  Receipt,
  ReadbackResponse,
  SealResponse,
  TermField,
  Terms,
  UtteranceMode,
  UtteranceResponse,
  VerifyResponse,
  YesNo,
  YesNoResponse,
  WageField,
} from "./types";
import { ApiError } from "./errors";

const LATENCY_MS = 350;

// ---- scenario catalogue --------------------------------------------------------
//
// contract/catalogue.json is exported from the backend (backend/scripts/
// export_catalogue.py): every scenario, field, option label and question, in
// every language. It is loaded lazily so a production build never ships it.

interface Catalogue {
  scenarios: Record<string, Scenario[]>;
  questions: Record<string, Record<string, string>>;
  groups: Record<string, string[][]>;
  readback: Record<string, { head: string; line: string }>;
}

let catalogue: Catalogue | null = null;
let loading: Promise<Catalogue> | null = null;

export function loadCatalogue(): Promise<Catalogue> {
  loading ??= import("./contract/catalogue.json").then((mod) => {
    catalogue = (mod.default ?? mod) as unknown as Catalogue;
    return catalogue;
  });
  return loading;
}

function scenarioFor(id: string, lang: Lang): Scenario | null {
  return catalogue?.scenarios[lang]?.find((s) => s.id === id) ?? null;
}

function fieldFor(deal: Deal, field: string, lang: Lang): ScenarioField | null {
  return scenarioFor(deal.deal_type, lang)?.fields.find((f) => f.id === field) ?? null;
}

function delay<T>(value: T): Promise<T> {
  return new Promise((resolve) => setTimeout(() => resolve(value), LATENCY_MS));
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function now(): string {
  return new Date().toISOString().replace(/\.\d{3}Z$/, "Z");
}

function newId(): string {
  const hex = "0123456789abcdef";
  let id = "d_";
  for (let i = 0; i < 8; i += 1) id += hex[Math.floor(Math.random() * 16)];
  return id;
}

// ---- in-memory store ---------------------------------------------------------

const deals = new Map<string, Deal>();

// ---- the refusals the backend makes, with its wording ------------------------
//
// A mock that accepts what the backend rejects is a trap: the flow works all
// week in dev and breaks the first time it runs for real. These three are the
// backend's own 409s, matched message for message, because App.tsx reads the
// message to decide whether a stale deal was refused or sealed.

function refuseIfClosed(deal: Deal): ApiError | null {
  if (deal.consent.a === false || deal.consent.b === false) {
    return new ApiError(409, "deal stopped: consent was refused");
  }
  if (deal.status === "sealed") {
    return new ApiError(409, "deal is sealed and can no longer change");
  }
  return null;
}

function refuseIfNoConsent(deal: Deal): ApiError | null {
  if (deal.consent.a !== true || deal.consent.b !== true) {
    return new ApiError(409, "both parties must give consent first");
  }
  return null;
}

// ---- word lists (mirror of P2's rules.py, good enough for mock testing) ------

// Both scripts and both spellings: Chrome writes "haan" as हाँ or हां depending
// on the utterance, and either one is a yes.
const YES_WORDS = [
  "haan", "ha", "haa", "ji", "manzoor", "theek hai", "sahi hai", "bilkul",
  "ಹೌದು", "ಸರಿ", "houdu", "sari", "ok", "okay",
  "yes", "हाँ", "हां", "जी", "मंज़ूर", "मंजूर", "ठीक", "बिल्कुल",
];
const NO_WORDS = [
  "nahi", "nahin", "na", "galat", "mat", "ಇಲ್ಲ", "illa",
  "beda", "no", "wrong", "नहीं", "नही", "ना", "गलत", "ಬೇಡ",
];

// Chrome's recogniser returns the speaker's own script, not romanization: hi-IN
// gives Devanagari, kn-IN gives Kannada, and spoken numbers often arrive as
// native digits ("२००"). P2's rules.py handles all of that, so the mock has to
// as well — otherwise the keyless dev path disagrees with the backend about
// what was said, which is the one thing a mock must never do.
const NUMBER_WORDS: Record<string, number> = {
  // romanized
  ek: 1, do: 2, teen: 3, char: 4, paanch: 5, panch: 5, chhe: 6, che: 6,
  saat: 7, aath: 8, nau: 9, das: 10, barah: 12, pandrah: 15, bees: 20,
  pachaas: 50, pachas: 50, sau: 100, hazaar: 1000, hazar: 1000,
  // english
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8,
  nine: 9, ten: 10, twelve: 12, fifteen: 15, twenty: 20, fifty: 50,
  hundred: 100, thousand: 1000,
  // hindi
  एक: 1, दो: 2, तीन: 3, चार: 4, पांच: 5, पाँच: 5, छह: 6, छे: 6,
  सात: 7, आठ: 8, नौ: 9, दस: 10, बारह: 12, पंद्रह: 15, पन्द्रह: 15,
  बीस: 20, पचास: 50, सौ: 100, हज़ार: 1000, हजार: 1000,
  // kannada
  ಒಂದು: 1, ಎರಡು: 2, ಮೂರು: 3, ನಾಲ್ಕು: 4, ಐದು: 5, ಆರು: 6, ಏಳು: 7,
  ಎಂಟು: 8, ಒಂಬತ್ತು: 9, ಹತ್ತು: 10, ಇಪ್ಪತ್ತು: 20, ಐವತ್ತು: 50,
  ನೂರು: 100, ಸಾವಿರ: 1000,
};

/** "२००" and "೨೦೦" are both 200. JavaScript's \d is ASCII only. */
function toAsciiDigits(text: string): string {
  return text.replace(/[०-९೦-೯]/g, (ch) => {
    const code = ch.codePointAt(0)!;
    return String(code - (code >= 0x0ce6 ? 0x0ce6 : 0x0966));
  });
}

const UNIT_WORDS: Array<[RegExp, WageTerms["unit"]]> = [
  [/\b(roz|rozana|rozaana|din|daily|days?)\b|रोज|दिन|ದಿನ/i, "day"],
  [/\b(hafta|hafte|haftaa|saptah|weekly|weeks?)\b|हफ्त|हफ़्त|सप्ताह|ವಾರ/i, "week"],
  [/\b(mahina|mahine|maheena|monthly|months?)\b|महीन|महिन|माह|ತಿಂಗಳ/i, "month"],
];

const DAY_WORDS: Array<[RegExp, string]> = [
  [/somvaar|somwar|monday|सोमवार|ಸೋಮವಾರ/i, "monday"],
  [/mangalvaar|mangalwar|tuesday|मंगलवार|ಮಂಗಳವಾರ/i, "tuesday"],
  [/budhvaar|budhwar|wednesday|बुधवार|ಬುಧವಾರ/i, "wednesday"],
  [/guruvaar|guruwar|thursday|गुरुवार|ಗುರುವಾರ/i, "thursday"],
  [/shukravaar|shukrawar|friday|शुक्रवार|ಶುಕ್ರವಾರ/i, "friday"],
  [/shanivaar|shaniwar|saturday|शनिवार|ಶನಿವಾರ/i, "saturday"],
  [/ravivaar|raviwar|sunday|रविवार|ಭಾನುವಾರ/i, "sunday"],
];

/** "aath sau" -> 800, "आठ सौ" -> 800, "२००" -> 200, "1,200" -> 1200. */
function parseNumber(input: string): number | null {
  // Native digits first, then a thousands separator inside a number.
  const text = toAsciiDigits(input).replace(/(\d),(?=\d)/g, "$1");
  const digits = text.match(/\d+/);
  if (digits) {
    const value = parseInt(digits[0], 10);
    // "8 sau", "८ सौ" — a digit followed by a multiplier word.
    const after = text.slice(text.indexOf(digits[0]) + digits[0].length);
    if (/^\s*(sau|hundred|सौ|ನೂರು)\b/i.test(after)) return value * 100;
    if (/^\s*(hazaar|hazar|thousand|हज़ार|हजार|ಸಾವಿರ)\b/i.test(after)) return value * 1000;
    return value;
  }

  // Letters and combining marks only, so Devanagari and Kannada words survive.
  const tokens = text.toLowerCase().split(/[^\p{Letter}\p{Mark}]+/u);
  let total = 0;
  let current = 0;
  let seen = false;
  for (const token of tokens) {
    const value = NUMBER_WORDS[token];
    if (value === undefined) continue;
    seen = true;
    if (value >= 100) {
      current = (current || 1) * value;
      total += current;
      current = 0;
    } else {
      current += value;
    }
  }
  const result = total + current;
  return seen && result > 0 ? result : null;
}

export function detectYesNo(transcript: string): YesNo {
  const text = transcript.toLowerCase();
  // Split on anything that is not a letter or a combining mark, so Devanagari
  // and Kannada words survive intact.
  const words = text.split(/[^\p{Letter}\p{Mark}]+/u).filter(Boolean);
  // Any no-word wins: "haan nahi" is a no.
  if (NO_WORDS.some((w) => words.includes(w.toLowerCase()))) return "no";
  if (YES_WORDS.some((w) => (w.includes(" ") ? text.includes(w) : words.includes(w)))) {
    return "yes";
  }
  return "unclear";
}

function matchUnit(text: string): WageTerms["unit"] {
  for (const [re, unit] of UNIT_WORDS) if (re.test(text)) return unit;
  return null;
}

function matchDay(text: string): string | null {
  for (const [re, day] of DAY_WORDS) if (re.test(text)) return day;
  return null;
}

const FOOD_RE = /khana|ಊಟ|खाना|भोजन|food|meals?/i;
const HOURS_RE = /ghante|ghanta|ಗಂಟೆ|घंट|hours?/i;

function parseField(field: WageField, text: string): unknown {
  switch (field) {
    case "rate":
    case "work_hours":
      return parseNumber(text);
    case "late_penalty_per_day": {
      if (
        /kuch\s*nahi|kuchh\s*nahi|nothing|none|nil|zero|ಏನಿಲ್ಲ|ಏನೂ ಇಲ್ಲ|कुछ\s*नहीं|शून्य/i.test(
          text,
        )
      ) {
        return 0;
      }
      const n = parseNumber(text);
      if (n !== null) return n;
      return detectYesNo(text) === "no" ? 0 : null;
    }
    case "unit":
      return matchUnit(text);
    case "pay_schedule": {
      const day = matchDay(text);
      if (day) return `weekly_${day}`;
      if (/\b(roz|rozana|daily|din)\b|रोज|दिन|प्रतिदिन|ದಿನ/i.test(text)) return "daily";
      if (/mahina|month|महीन|महिन|माह|ತಿಂಗಳ/i.test(text)) return "monthly";
      return null;
    }
    case "food_included": {
      const yn = detectYesNo(text);
      if (yn === "yes") return true;
      if (yn === "no") return false;
      return FOOD_RE.test(text) ? true : null;
    }
    case "start_date": {
      if (/\b(aaj|today)\b|ಇಂದು|आज/i.test(text)) return "today";
      if (/\b(kal|tomorrow)\b|ನಾಳೆ|कल/i.test(text)) return "tomorrow";
      return matchDay(text);
    }
    default:
      return null;
  }
}

/**
 * Other scenarios, answering one question: good enough to click through every
 * screen. A tapped option sends its own label, so labels match exactly; numbers
 * and yes/no reuse the helpers above. Free sentences are left to the real
 * backend — in mock mode every term of these scenarios is asked.
 */
function parseByKind(spec: ScenarioField, text: string): TermValue {
  const exact = spec.options.find((o) => o.label.trim() === text.trim());
  if (exact) return exact.value;
  switch (spec.kind) {
    case "money":
    case "count":
    case "hours": {
      const n = parseNumber(text);
      if (n !== null) return n;
      return spec.options.some((o) => o.value === 0) && detectYesNo(text) === "no" ? 0 : null;
    }
    case "bool": {
      const yn = detectYesNo(text);
      return yn === "unclear" ? null : yn === "yes";
    }
    default: {
      const hit = spec.options.filter((o) => text.toLowerCase().includes(o.label.toLowerCase()));
      return hit.length === 1 ? hit[0].value : null;
    }
  }
}

/** Mock of RuleExtractor.extract — returns only the fields it actually heard. */
function extract(
  transcript: string,
  _mode: UtteranceMode,
  expectedField: TermField | null,
  deal?: Deal,
  fields: TermField[] = expectedField ? [expectedField] : [],
): Partial<Terms> {
  const heard: Record<string, unknown> = {};

  if (deal && deal.deal_type !== "wage") {
    for (const field of fields) {
      const spec = fieldFor(deal, field, deal.parties.a.lang);
      const value = spec ? parseByKind(spec, transcript) : null;
      if (value !== null) heard[field] = value;
    }
    return heard as Partial<Terms>;
  }

  if (expectedField && fields.length > 1) {
    for (const field of fields) {
      const value = parseField(field as WageField, transcript);
      if (value !== null) heard[field] = value;
    }
    return heard as Partial<Terms>;
  }

  if (expectedField) {
    const value = parseField(expectedField as WageField, transcript);
    if (value !== null) heard[expectedField] = value;
    return heard as Partial<Terms>;
  }

  // No expected field (initial speak, or a free-form correction): try everything.
  for (const field of ["rate", "unit", "pay_schedule", "start_date"] as const) {
    const value = parseField(field, transcript);
    if (value !== null) heard[field] = value;
  }
  if (HOURS_RE.test(transcript)) {
    const hours = parseNumber(transcript);
    if (hours !== null) heard.work_hours = hours;
  }
  if (FOOD_RE.test(transcript)) {
    heard.food_included = detectYesNo(transcript) !== "no";
  }
  return heard as Partial<Terms>;
}

// ---- templates (mock of P2's templates.py) -----------------------------------

const QUESTIONS: Record<WageField, Partial<Record<Lang, string>>> = {
  rate: {
    hi: "मज़दूरी कितनी तय हुई है?",
    kn: "ಸಂಬಳ ಎಷ್ಟು ಅಂತ ಆಗಿದೆ?",
    en: "How much is the wage?",
  },
  unit: {
    hi: "यह मज़दूरी रोज़ की है, हफ़्ते की, या महीने की?",
    kn: "ಈ ಸಂಬಳ ದಿನಕ್ಕೆ, ವಾರಕ್ಕೆ, ಅಥವಾ ತಿಂಗಳಿಗೆ?",
    en: "Is that per day, per week, or per month?",
  },
  pay_schedule: {
    hi: "पैसा कब मिलेगा? रोज़, हर हफ़्ते किसी दिन, या महीने में एक बार?",
    kn: "ಹಣ ಯಾವಾಗ ಸಿಗುತ್ತದೆ? ದಿನಾ, ವಾರಕ್ಕೊಮ್ಮೆ, ಅಥವಾ ತಿಂಗಳಿಗೊಮ್ಮೆ?",
    en: "When will the money be paid? Daily, weekly on a day, or monthly?",
  },
  work_hours: {
    hi: "रोज़ कितने घंटे काम होगा?",
    kn: "ದಿನಕ್ಕೆ ಎಷ್ಟು ಗಂಟೆ ಕೆಲಸ?",
    en: "How many hours of work per day?",
  },
  food_included: {
    hi: "क्या खाना शामिल है? हाँ या नहीं कहिए।",
    kn: "ಊಟ ಸೇರಿದೆಯೇ? ಹೌದು ಅಥವಾ ಇಲ್ಲ ಹೇಳಿ.",
    en: "Is food included? Say yes or no.",
  },
  late_penalty_per_day: {
    hi: "देर से पैसा देने पर रोज़ कितना जुर्माना? कुछ नहीं तो 'कुछ नहीं' कहिए।",
    kn: "ತಡವಾಗಿ ಹಣ ಕೊಟ್ಟರೆ ದಿನಕ್ಕೆ ಎಷ್ಟು ದಂಡ? ಇಲ್ಲದಿದ್ದರೆ 'ಏನಿಲ್ಲ' ಹೇಳಿ.",
    en: "How much late penalty per day? Say 'nothing' if there is none.",
  },
  start_date: {
    hi: "काम कब से शुरू होगा?",
    kn: "ಕೆಲಸ ಯಾವಾಗ ಶುರು?",
    en: "When does the work start?",
  },
};

const DAY_NAME: Record<string, Partial<Record<Lang, string>>> = {
  monday: { hi: "सोमवार", kn: "ಸೋಮವಾರ", en: "Monday" },
  tuesday: { hi: "मंगलवार", kn: "ಮಂಗಳವಾರ", en: "Tuesday" },
  wednesday: { hi: "बुधवार", kn: "ಬುಧವಾರ", en: "Wednesday" },
  thursday: { hi: "गुरुवार", kn: "ಗುರುವಾರ", en: "Thursday" },
  friday: { hi: "शुक्रवार", kn: "ಶುಕ್ರವಾರ", en: "Friday" },
  saturday: { hi: "शनिवार", kn: "ಶನಿವಾರ", en: "Saturday" },
  sunday: { hi: "रविवार", kn: "ಭಾನುವಾರ", en: "Sunday" },
  today: { hi: "आज", kn: "ಇಂದು", en: "today" },
  tomorrow: { hi: "कल", kn: "ನಾಳೆ", en: "tomorrow" },
};

const UNIT_NAME: Record<string, Partial<Record<Lang, string>>> = {
  day: { hi: "रोज़", kn: "ದಿನಕ್ಕೆ", en: "per day" },
  week: { hi: "हफ़्ते", kn: "ವಾರಕ್ಕೆ", en: "per week" },
  month: { hi: "महीने", kn: "ತಿಂಗಳಿಗೆ", en: "per month" },
};

/** Template-based readback. No translation API, no AI — contract rule 2.6.7. */
export function summary(deal: Deal, lang: Lang): string {
  if (deal.deal_type !== "wage" || !["hi", "kn", "en"].includes(lang)) return genericSummary(deal, lang);
  const t = deal.terms as unknown as WageTerms;
  const a = deal.parties.a.name;
  const b = deal.parties.b.name;
  const start = t.start_date ? (DAY_NAME[t.start_date]?.[lang] ?? t.start_date) : "";
  const unit = t.unit ? (UNIT_NAME[t.unit][lang] ?? "") : "";
  const payDay = t.pay_schedule?.startsWith("weekly_")
    ? (DAY_NAME[t.pay_schedule.replace("weekly_", "")]?.[lang] ?? "")
    : "";

  if (lang === "hi") {
    const pay =
      t.pay_schedule === "daily"
        ? "पेमेंट रोज़।"
        : t.pay_schedule === "monthly"
          ? "पेमेंट हर महीने।"
          : `पेमेंट हर ${payDay}।`;
    return [
      `${a} और ${b} के बीच: काम ${start} से शुरू।`,
      `₹${t.rate} ${unit}, रोज़ ${t.work_hours} घंटे।`,
      pay,
      t.food_included ? "खाना शामिल है।" : "खाना शामिल नहीं है।",
      t.late_penalty_per_day
        ? `देर से पेमेंट पर ₹${t.late_penalty_per_day} रोज़ अतिरिक्त।`
        : "देर से पेमेंट पर कोई जुर्माना नहीं।",
    ].join(" ");
  }

  if (lang === "kn") {
    const pay =
      t.pay_schedule === "daily"
        ? "ಪ್ರತಿ ದಿನ ಸಂಬಳ."
        : t.pay_schedule === "monthly"
          ? "ತಿಂಗಳಿಗೊಮ್ಮೆ ಸಂಬಳ."
          : `ಪ್ರತಿ ${payDay} ಸಂಬಳ.`;
    return [
      `${a} ಮತ್ತು ${b} ನಡುವೆ: ಕೆಲಸ ${start} ಇಂದ ಶುರು.`,
      `${unit} ₹${t.rate}, ದಿನಕ್ಕೆ ${t.work_hours} ಗಂಟೆ.`,
      pay,
      t.food_included ? "ಊಟ ಸೇರಿದೆ." : "ಊಟ ಸೇರಿಲ್ಲ.",
      t.late_penalty_per_day
        ? `ತಡವಾಗಿ ಕೊಟ್ಟರೆ ದಿನಕ್ಕೆ ₹${t.late_penalty_per_day} ಹೆಚ್ಚು.`
        : "ತಡವಾಗಿ ಕೊಟ್ಟರೆ ದಂಡ ಇಲ್ಲ.",
    ].join(" ");
  }

  const pay =
    t.pay_schedule === "daily"
      ? "Payment every day."
      : t.pay_schedule === "monthly"
        ? "Payment every month."
        : `Payment every ${payDay}.`;
  return [
    `Between ${a} and ${b}: work starts ${start}.`,
    `₹${t.rate} ${unit}, ${t.work_hours} hours a day.`,
    pay,
    t.food_included ? "Food is included." : "Food is not included.",
    t.late_penalty_per_day
      ? `₹${t.late_penalty_per_day} extra per day if payment is late.`
      : "No penalty for late payment.",
  ].join(" ");
}

/** Mock of templates.generic_summary: heading, then "label: value." per term. */
function genericSummary(deal: Deal, lang: Lang): string {
  const scenario = scenarioFor(deal.deal_type, lang);
  const words = catalogue?.readback[lang];
  if (!scenario || !words) return JSON.stringify(deal.terms);
  const { a, b } = deal.parties;
  const head = words.head
    .replace("{scenario}", scenario.name)
    .replace("{a}", a.name)
    .replace("{role_a}", scenario.roles.a.label)
    .replace("{b}", b.name)
    .replace("{role_b}", scenario.roles.b.label);
  const lines = scenario.fields
    .filter((f) => deal.terms[f.id] !== null && deal.terms[f.id] !== undefined)
    .map((f) => {
      const value = deal.terms[f.id];
      const shown = f.options.find((o) => o.value === value)?.label ?? String(value);
      return words.line.replace("{label}", f.label).replace("{value}", shown);
    });
  return [head, ...lines].join(" ");
}

/** Mock of Scenario.group_for: the terms one question about `field` covers. */
function groupFor(deal: Deal, field: string): string[] {
  const missing = Object.keys(deal.terms).filter((f) => deal.terms[f] === null);
  return (
    catalogue?.groups[deal.deal_type]?.find(
      (g) => g[0] === field && g.every((f) => missing.includes(f)),
    ) ?? [field]
  );
}

/** Mock of gaps.next_question — always asked in Party A's language. */
export function nextQuestion(deal: Deal): NextQuestion | null {
  const lang = deal.parties.a.lang;
  const order = Object.keys(deal.terms);
  const missing = order.filter((field) => deal.terms[field] === null);
  if (missing.length === 0) return null;
  const field = missing[0];
  const group = groupFor(deal, field);
  const key = group.join("_");
  const text =
    catalogue?.questions[lang]?.[group.length > 1 ? key : field] ??
    QUESTIONS[field as WageField]?.[lang] ??
    QUESTIONS[field as WageField]?.en ??
    field;
  const spec = fieldFor(deal, field, lang);
  return {
    field,
    fields: group,
    text,
    lang,
    kind: spec?.kind,
    options: group.length > 1 ? [] : (spec?.options ?? []),
  };
}

// ---- mock endpoints ----------------------------------------------------------

export const mockApi = {
  health: () => delay({ ok: true }),

  config: (): Promise<ConfigResponse> =>
    delay({ stt: "browser", tts: "browser", extractor: "rules" }),

  async createDeal(body: CreateDealRequest): Promise<Deal> {
    const cat = await loadCatalogue();
    const type = body.deal_type ?? "wage";
    const scenario = cat.scenarios.en.find((s) => s.id === type);
    if (!scenario) throw new ApiError(422, `deal_type: unknown deal_type: ${type}`);
    const deal = clone(dealNew) as Deal;
    deal.id = newId();
    deal.created_at = now();
    deal.deal_type = type;
    deal.parties = {
      a: { name: body.name_a, lang: body.lang_a, role: scenario.roles.a.id },
      b: { name: body.name_b, lang: body.lang_b, role: scenario.roles.b.id },
    };
    deal.terms = Object.fromEntries(scenario.fields.map((f) => [f.id, null]));
    deals.set(deal.id, deal);
    return delay(clone(deal));
  },

  async scenarios(lang: Lang): Promise<Scenario[]> {
    const cat = await loadCatalogue();
    return delay(clone(cat.scenarios[lang] ?? cat.scenarios.en));
  },

  getDeal(id: string): Promise<Deal> {
    const deal = deals.get(id);
    if (!deal) return Promise.reject(new ApiError(404, "deal not found"));
    return delay(clone(deal));
  },

  consent(id: string, party: PartyId, transcript: string): Promise<YesNoResponse> {
    const deal = deals.get(id);
    if (!deal) return Promise.reject(new ApiError(404, "deal not found"));
    const refusal = refuseIfClosed(deal);
    if (refusal) return Promise.reject(refusal);
    const result = detectYesNo(transcript);
    deal.transcripts.push({
      party,
      text: transcript,
      lang: deal.parties[party].lang,
      mode: "answer",
      field: null,
      at: now(),
    });
    if (result !== "unclear") deal.consent[party] = result === "yes";
    return delay({ result, deal: clone(deal) });
  },

  async utterance(
    id: string,
    party: PartyId,
    transcript: string,
    mode: UtteranceMode,
    expectedField: TermField | null,
  ): Promise<UtteranceResponse> {
    const deal = deals.get(id);
    if (!deal) return Promise.reject(new ApiError(404, "deal not found"));
    const refusal = refuseIfClosed(deal) ?? refuseIfNoConsent(deal);
    if (refusal) return Promise.reject(refusal);

    deal.transcripts.push({
      party,
      text: transcript,
      lang: deal.parties[party].lang,
      mode,
      field: expectedField,
      at: now(),
    });

    await loadCatalogue();
    const asked = expectedField ? groupFor(deal, expectedField) : [];
    const heard = extract(transcript, mode, expectedField, deal, asked);
    const terms = deal.terms as unknown as Record<string, unknown>;
    for (const [field, value] of Object.entries(heard)) {
      // initial/answer fill nulls only; correction overwrites.
      if (mode === "correction" || terms[field] === null) terms[field] = value;
    }
    if (mode === "correction") {
      deal.confirmations = { a: null, b: null };
    }

    const question = nextQuestion(deal);
    deal.status = question ? "drafting" : "confirming";
    return delay({ deal: clone(deal), next_question: question });
  },

  async readback(id: string, party: PartyId): Promise<ReadbackResponse> {
    await loadCatalogue();
    const deal = deals.get(id);
    if (!deal) return Promise.reject(new ApiError(404, "deal not found"));
    const lang = deal.parties[party].lang;
    return delay({ text: summary(deal, lang), lang });
  },

  confirm(id: string, party: PartyId, transcript: string): Promise<YesNoResponse> {
    const deal = deals.get(id);
    if (!deal) return Promise.reject(new ApiError(404, "deal not found"));
    const refusal = refuseIfClosed(deal) ?? refuseIfNoConsent(deal);
    if (refusal) return Promise.reject(refusal);
    const result = detectYesNo(transcript);
    deal.transcripts.push({
      party,
      text: transcript,
      lang: deal.parties[party].lang,
      mode: "answer",
      field: null,
      at: now(),
    });
    if (result !== "unclear") deal.confirmations[party] = result === "yes";
    return delay({ result, deal: clone(deal) });
  },

  audio(id: string, _file: Blob): Promise<{ sha256: string }> {
    const deal = deals.get(id);
    if (!deal) return Promise.reject(new ApiError(404, "deal not found"));
    if (deal.status === "sealed") {
      return Promise.reject(new ApiError(409, "deal is sealed and cannot be changed"));
    }
    const hash = Array.from(
      { length: 64 },
      () => "0123456789abcdef"[Math.floor(Math.random() * 16)],
    ).join("");
    deal.audio_hashes.push(hash);
    return delay({ sha256: hash });
  },

  seal(id: string): Promise<SealResponse> {
    const deal = deals.get(id);
    if (!deal) return Promise.reject(new ApiError(404, "deal not found"));
    if (deal.status === "sealed") {
      return Promise.reject(new ApiError(409, "deal is already sealed"));
    }
    if (deal.confirmations.a !== true || deal.confirmations.b !== true) {
      return Promise.reject(new ApiError(409, "both parties must confirm before sealing"));
    }
    const sealedAt = now();
    // The mock has no SHA-256 of its own; it borrows the fixture's hash so the
    // Sealed screen has something real-shaped to show. The true hash comes from
    // the backend (P3's seal.py).
    const hash = (dealSealed as unknown as Deal).seal!.hash;
    deal.seal = { hash, sealed_at: sealedAt };
    deal.status = "sealed";
    return delay({ hash, sealed_at: sealedAt });
  },

  receipt(id: string): Promise<Receipt> {
    const deal = deals.get(id);
    if (!deal) return Promise.reject(new ApiError(404, "deal not found"));
    if (!deal.seal) return Promise.reject(new ApiError(409, "deal is not sealed yet"));
    const payload: Receipt["payload"] = {
      id: deal.id,
      parties: clone(deal.parties),
      terms: clone(deal.terms),
      consent: clone(deal.consent),
      confirmations: clone(deal.confirmations),
      transcripts: clone(deal.transcripts),
      audio_hashes: clone(deal.audio_hashes),
      sealed_at: deal.seal.sealed_at,
    };
    return delay({ payload, hash: deal.seal.hash });
  },

  verify(receipt: Receipt): Promise<VerifyResponse> {
    const original = deals.get(receipt.payload.id);
    if (!original || !original.seal) {
      return delay({
        valid: false,
        reason: "No sealed deal with this id was found.",
        changed_fields: [],
      });
    }
    const originalTerms = original.terms as unknown as Record<string, unknown>;
    const changed = Object.entries(receipt.payload.terms)
      .filter(([field, value]) => JSON.stringify(value) !== JSON.stringify(originalTerms[field]))
      .map(([field, value]) => ({
        field,
        receipt_value: value,
        original_value: originalTerms[field],
      }));

    if (changed.length > 0 || receipt.hash !== original.seal.hash) {
      return delay({
        valid: false,
        reason: "This receipt does not match the sealed deal.",
        changed_fields: changed,
      });
    }
    return delay({
      valid: true,
      reason: "Seal matches. Nothing was changed.",
      changed_fields: [],
    });
  },
};

/**
 * Read a deal with no simulated latency. For tooling only — the stub server
 * checks a deal's state before handling a request, and should not pay the
 * mock's artificial delay twice on every call.
 */
export function peekDeal(id: string): Deal | null {
  return deals.get(id) ?? null;
}

/** Preload a mid-flow fixture so a screen can be built in isolation. */
export function seedDeal(fixture: Deal): Deal {
  const deal = clone(fixture);
  deals.set(deal.id, deal);
  return clone(deal);
}
