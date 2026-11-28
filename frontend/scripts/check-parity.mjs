// Does the mock extractor agree with the real backend?
//
// Why this exists: `npm run dev` runs on mocks, and so does the keyless demo
// path. A mock that disagrees with the backend about what someone said is worse
// than no mock at all — you build against one meaning and ship another.
//
// The cases below are what Chrome's recogniser actually returns: hi-IN gives
// Devanagari, kn-IN gives Kannada, and spoken numbers come back as native
// digits. `expected` is what P2's backend really answered, recorded from a run
// against it, so this check works offline:
//
//   npm run check:parity                                  mock vs the recording
//   GAWAH_API_BASE=http://127.0.0.1:8000/api npm run check:parity
//                                      ...and the recording vs the live backend
//
// A failure in the first mode means the mock drifted. A failure in the second
// means the backend changed and the recording is stale — re-record, and check
// the mock still agrees.

import { loadMocks } from "./stub-server.mjs";

const BASE = process.env.GAWAH_API_BASE?.replace(/\/$/, "") ?? null;

// field: null means "the whole sentence" (expected_field null, mode initial).
// expected: the term values that must come back. Only the listed fields are
// compared, so a case can be about one thing.
const CASES = [
  // ---- the Part 4 sentences, in the script Chrome returns ------------------
  {
    what: "whole deal, romanized hindi (Part 4 #1)",
    lang: "hi",
    say: "Kal se kaam shuru, 800 rupaye roz, har shanivaar payment",
    expect: { rate: 800, unit: "day", pay_schedule: "weekly_saturday", start_date: "tomorrow" },
  },
  {
    what: "whole deal, devanagari",
    lang: "hi",
    say: "कल से काम शुरू, 800 रुपये रोज़, हर शनिवार पेमेंट",
    expect: { rate: 800, unit: "day", pay_schedule: "weekly_saturday", start_date: "tomorrow" },
  },
  {
    what: "whole deal, devanagari digits",
    lang: "hi",
    say: "कल से काम शुरू, ८०० रुपये रोज, हर शनिवार पेमेंट",
    expect: { rate: 800, unit: "day", pay_schedule: "weekly_saturday", start_date: "tomorrow" },
  },
  {
    what: "whole deal, number spelled in devanagari",
    lang: "hi",
    say: "कल से काम शुरू, आठ सौ रुपये रोज, हर शनिवार पेमेंट",
    expect: { rate: 800, unit: "day", pay_schedule: "weekly_saturday", start_date: "tomorrow" },
  },
  {
    what: "whole deal, kannada (Part 4 #4)",
    lang: "kn",
    say: "ನಾಳೆಯಿಂದ ಕೆಲಸ, ದಿನಕ್ಕೆ 800 ರೂಪಾಯಿ, ಪ್ರತಿ ಶನಿವಾರ ಸಂಬಳ",
    expect: { rate: 800, unit: "day", pay_schedule: "weekly_saturday", start_date: "tomorrow" },
  },
  {
    what: "whole deal, english",
    lang: "en",
    say: "Work starts tomorrow, 800 rupees a day, payment every Saturday",
    expect: { rate: 800, unit: "day", pay_schedule: "weekly_saturday", start_date: "tomorrow" },
  },

  // ---- rate and unit, every phrasing --------------------------------------
  { what: "rate, kannada digits", lang: "kn", say: "೮೦೦ ರೂಪಾಯಿ ದಿನಕ್ಕೆ", expect: { rate: 800, unit: "day" } },
  { what: "rate, kannada spelled", lang: "kn", say: "ಎಂಟು ನೂರು ರೂಪಾಯಿ ದಿನಕ್ಕೆ", expect: { rate: 800, unit: "day" } },
  { what: "rate, thousand romanized", lang: "hi", say: "ek hazaar rupaye hafte ka", expect: { rate: 1000, unit: "week" } },
  { what: "rate, thousand devanagari", lang: "hi", say: "एक हज़ार रुपये हफ्ते का", expect: { rate: 1000, unit: "week" } },
  { what: "rate, fifteen hundred devanagari", lang: "hi", say: "पंद्रह सौ रुपये महीने का", expect: { rate: 1500, unit: "month" } },
  { what: "rate, thousands separator", lang: "en", say: "1,200 rupees per day", expect: { rate: 1200, unit: "day" } },
  { what: "unit, din ka", lang: "hi", say: "दिन का 800 रुपये", expect: { rate: 800, unit: "day" } },
  { what: "unit, pratidin", lang: "hi", say: "800 रुपये प्रतिदिन", expect: { rate: 800, unit: "day" } },
  { what: "unit, month devanagari", lang: "hi", say: "800 रुपये महीना", expect: { rate: 800, unit: "month" } },
  { what: "unit, week kannada", lang: "kn", say: "ವಾರಕ್ಕೆ 800 ರೂಪಾಯಿ", expect: { rate: 800, unit: "week" } },
  { what: "unit, month kannada", lang: "kn", say: "ತಿಂಗಳಿಗೆ 800 ರೂಪಾಯಿ", expect: { rate: 800, unit: "month" } },

  // ---- single-field answers ----------------------------------------------
  { what: "hours, romanized", lang: "hi", field: "work_hours", say: "8 ghante", expect: { work_hours: 8 } },
  { what: "hours, devanagari digits", lang: "hi", field: "work_hours", say: "८ घंटे", expect: { work_hours: 8 } },
  { what: "hours, spelled devanagari", lang: "hi", field: "work_hours", say: "आठ घंटे", expect: { work_hours: 8 } },
  { what: "hours, kannada", lang: "kn", field: "work_hours", say: "ಎಂಟು ಗಂಟೆ", expect: { work_hours: 8 } },
  { what: "hours, english", lang: "en", field: "work_hours", say: "eight hours", expect: { work_hours: 8 } },
  { what: "food yes, devanagari", lang: "hi", field: "food_included", say: "हाँ खाना मिलेगा", expect: { food_included: true } },
  { what: "food no, devanagari", lang: "hi", field: "food_included", say: "खाना नहीं", expect: { food_included: false } },
  { what: "food yes, kannada", lang: "kn", field: "food_included", say: "ಊಟ ಕೊಡ್ತೀವಿ", expect: { food_included: true } },
  { what: "food no, kannada", lang: "kn", field: "food_included", say: "ಊಟ ಇಲ್ಲ", expect: { food_included: false } },
  { what: "late, devanagari", lang: "hi", field: "late_penalty_per_day", say: "50 रुपये रोज", expect: { late_penalty_per_day: 50 } },
  { what: "late, nothing devanagari", lang: "hi", field: "late_penalty_per_day", say: "कुछ नहीं", expect: { late_penalty_per_day: 0 } },
  { what: "late, nothing kannada", lang: "kn", field: "late_penalty_per_day", say: "ಏನಿಲ್ಲ", expect: { late_penalty_per_day: 0 } },
  { what: "late, the word zero", lang: "en", field: "late_penalty_per_day", say: "zero", expect: { late_penalty_per_day: 0 } },

  // ---- schedule and start date -------------------------------------------
  { what: "pay, every saturday devanagari", lang: "hi", say: "हर शनिवार सैलरी", expect: { pay_schedule: "weekly_saturday" } },
  { what: "pay, daily devanagari", lang: "hi", say: "रोज पेमेंट", expect: { pay_schedule: "daily" } },
  { what: "pay, monthly english", lang: "en", say: "monthly salary", expect: { pay_schedule: "monthly" } },
  { what: "start, today devanagari", lang: "hi", say: "आज से", expect: { start_date: "today" } },
  { what: "start, tomorrow kannada", lang: "kn", say: "ನಾಳೆಯಿಂದ", expect: { start_date: "tomorrow" } },
  { what: "start, monday devanagari", lang: "hi", say: "सोमवार से", expect: { start_date: "monday" } },
];

// Consent / confirmation words, which take a different route than terms.
const YESNO = [
  { say: "हाँ", expect: "yes" },
  { say: "हां", expect: "yes" },
  { say: "जी हाँ", expect: "yes" },
  { say: "नहीं", expect: "no" },
  { say: "गलत", expect: "no" },
  { say: "ಹೌದು", expect: "yes" },
  { say: "ಇಲ್ಲ", expect: "no" },
  { say: "ಬೇಡ", expect: "no" },
  { say: "hmm", expect: "unclear" },
];

// The one place the mock deliberately differs, with the reason. Checked in both
// directions so neither side can change without this check noticing.
const KNOWN_DIVERGENCE = [
  {
    what: 'late penalty said as the digit "0"',
    lang: "hi",
    field: "late_penalty_per_day",
    say: "0 rupaye",
    mock: 0,
    backend: null,
    why:
      "backend extract/rules.py:260 drops a number span when the value is 0 " +
      '("if value > 0"), so a spoken zero — which Chrome writes as "0" — leaves ' +
      "the field unanswered and the question repeats. The mock answers 0. " +
      "Reported to P2; delete this entry when rules.py is fixed.",
  },
];

let failures = 0;
const log = (line) => console.log(line);
function fail(what, detail) {
  failures += 1;
  log(`  FAIL ${what}\n        ${detail}`);
}

// ---- the two backends --------------------------------------------------------

function mockRunner(mockApi) {
  return {
    name: "the mock",
    async terms({ lang, say, field }) {
      const deal = await mockApi.createDeal({
        name_a: "A",
        lang_a: lang,
        name_b: "B",
        lang_b: lang,
      });
      await mockApi.consent(deal.id, "a", "haan");
      await mockApi.consent(deal.id, "b", "haan");
      const response = await mockApi.utterance(
        deal.id,
        "a",
        say,
        field ? "answer" : "initial",
        field ?? null,
      );
      return response.deal.terms;
    },
    async yesno(say) {
      const deal = await mockApi.createDeal({
        name_a: "A",
        lang_a: "hi",
        name_b: "B",
        lang_b: "hi",
      });
      return (await mockApi.consent(deal.id, "a", say)).result;
    },
  };
}

function httpRunner(base) {
  async function post(path, body) {
    const response = await fetch(`${base}${path}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    const text = await response.text();
    if (!response.ok) throw new Error(`${response.status} ${text}`);
    return JSON.parse(text);
  }
  async function newDeal(lang) {
    const deal = await post("/deals", { name_a: "A", lang_a: lang, name_b: "B", lang_b: lang });
    return deal.id;
  }
  return {
    name: `the backend at ${base}`,
    async terms({ lang, say, field }) {
      const id = await newDeal(lang);
      await post(`/deals/${id}/consent`, { party: "a", transcript: "haan" });
      await post(`/deals/${id}/consent`, { party: "b", transcript: "haan" });
      const response = await post(`/deals/${id}/utterance`, {
        party: "a",
        transcript: say,
        mode: field ? "answer" : "initial",
        expected_field: field ?? null,
      });
      return response.deal.terms;
    },
    async yesno(say) {
      const id = await newDeal("hi");
      return (await post(`/deals/${id}/consent`, { party: "a", transcript: say })).result;
    },
  };
}

// ---- run ---------------------------------------------------------------------

async function run(runner, divergenceKey) {
  log(`\n— ${runner.name}`);
  for (const testCase of CASES) {
    let terms;
    try {
      terms = await runner.terms(testCase);
    } catch (caught) {
      fail(testCase.what, `request failed: ${caught.message}`);
      continue;
    }
    for (const [field, want] of Object.entries(testCase.expect)) {
      if (terms[field] !== want) {
        fail(testCase.what, `${field}: wanted ${JSON.stringify(want)}, got ${JSON.stringify(terms[field])} — said "${testCase.say}"`);
      }
    }
  }
  for (const { say, expect } of YESNO) {
    let got;
    try {
      got = await runner.yesno(say);
    } catch (caught) {
      fail(`yes/no "${say}"`, `request failed: ${caught.message}`);
      continue;
    }
    if (got !== expect) fail(`yes/no "${say}"`, `wanted ${expect}, got ${got}`);
  }
  for (const divergence of KNOWN_DIVERGENCE) {
    const want = divergence[divergenceKey];
    let terms;
    try {
      terms = await runner.terms(divergence);
    } catch (caught) {
      fail(divergence.what, `request failed: ${caught.message}`);
      continue;
    }
    const got = terms[divergence.field];
    if (got !== want) {
      fail(
        `known divergence — ${divergence.what}`,
        `${divergenceKey} was expected to answer ${JSON.stringify(want)} but answered ${JSON.stringify(got)}.\n        ${divergence.why}`,
      );
    }
  }
}

const mocks = await loadMocks();
await run(mockRunner(mocks.module.mockApi), "mock");
await mocks.cleanup();

if (BASE) {
  await run(httpRunner(BASE), "backend");
} else {
  log("\n— skipping the live backend (set GAWAH_API_BASE to include it)");
}

for (const divergence of KNOWN_DIVERGENCE) {
  log(`\nknown divergence: ${divergence.what}\n  ${divergence.why}`);
}

log(failures === 0 ? "\nparity: ok" : `\nparity: ${failures} failed`);
process.exit(failures === 0 ? 0 : 1);
