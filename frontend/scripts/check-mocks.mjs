// Runs the Part 4 test sentences against the mock backend.
//
// The real coverage lives in P2's pytest suite; this guards the mock the whole
// frontend is built on, so a screen that works on mocks is not working against
// fiction. `npm run check:mocks` — no test runner, just esbuild and node.

import { build } from "esbuild";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const entry = resolve(here, "..", "src", "mocks.ts");

const outDir = await mkdtemp(join(tmpdir(), "gawah-mocks-"));
const outfile = join(outDir, "mocks.mjs");

await build({
  entryPoints: [entry],
  bundle: true,
  format: "esm",
  platform: "node",
  outfile,
  loader: { ".json": "json" },
  logLevel: "error",
});

const { mockApi, detectYesNo } = await import(pathToFileURL(outfile).href);

let pass = 0;
let fail = 0;

function check(label, actual, expected) {
  if (JSON.stringify(actual) === JSON.stringify(expected)) {
    pass += 1;
    return;
  }
  fail += 1;
  console.log(
    `FAIL ${label}\n  expected ${JSON.stringify(expected)}\n  actual   ${JSON.stringify(actual)}`,
  );
}

async function newDeal(langA = "hi") {
  const deal = await mockApi.createDeal({
    name_a: "Suresh",
    lang_a: langA,
    name_b: "Raju",
    lang_b: "kn",
  });
  await mockApi.consent(deal.id, "a", "haan");
  await mockApi.consent(deal.id, "b", "houdu");
  return deal.id;
}

async function initial(text, langA = "hi") {
  const id = await newDeal(langA);
  const response = await mockApi.utterance(id, "a", text, "initial", null);
  return { id, terms: response.deal.terms, next: response.next_question };
}

// 1 — the whole deal in one sentence
{
  const { terms } = await initial("Kal se kaam shuru, 800 rupaye roz, har shanivaar payment");
  check("#1 rate", terms.rate, 800);
  check("#1 unit", terms.unit, "day");
  check("#1 pay_schedule", terms.pay_schedule, "weekly_saturday");
  check("#1 start_date", terms.start_date, "tomorrow");
}

// 2, 3 — spoken numbers
{
  const { terms } = await initial("aath sau roz milega");
  check("#2 rate", terms.rate, 800);
  check("#2 unit", terms.unit, "day");
}
{
  const { terms } = await initial("ek hazaar rupaye hafte ka");
  check("#3 rate", terms.rate, 1000);
  check("#3 unit", terms.unit, "week");
}

// 4 — the same deal in Kannada
{
  const { terms } = await initial("ನಾಳೆಯಿಂದ ಕೆಲಸ, ದಿನಕ್ಕೆ 800 ರೂಪಾಯಿ, ಪ್ರತಿ ಶನಿವಾರ ಸಂಬಳ", "kn");
  check("#4 rate", terms.rate, 800);
  check("#4 unit", terms.unit, "day");
  check("#4 pay_schedule", terms.pay_schedule, "weekly_saturday");
  check("#4 start_date", terms.start_date, "tomorrow");
}

// 5, 6, 7 — answers to gap questions
{
  const id = await newDeal();
  const response = await mockApi.utterance(id, "a", "8 ghante", "answer", "work_hours");
  check("#5 work_hours", response.deal.terms.work_hours, 8);
}
for (const [text, expected] of [
  ["haan khana milega", true],
  ["khana nahi milega", false],
  ["ಊಟ ಕೊಡ್ತೀವಿ", true],
]) {
  const id = await newDeal();
  const response = await mockApi.utterance(id, "a", text, "answer", "food_included");
  check(`#6 food "${text}"`, response.deal.terms.food_included, expected);
}
for (const [text, expected] of [
  ["50 rupaye extra roz", 50],
  ["kuch nahi", 0],
]) {
  const id = await newDeal();
  const response = await mockApi.utterance(id, "a", text, "answer", "late_penalty_per_day");
  check(`#7 late "${text}"`, response.deal.terms.late_penalty_per_day, expected);
}

// 8 — yes / no / unclear
for (const [text, expected] of [
  ["haan manzoor", "yes"],
  ["ಹೌದು", "yes"],
  ["nahi galat hai", "no"],
  ["haan nahi", "no"],
  ["hmm", "unclear"],
]) {
  check(`#8 confirm "${text}"`, detectYesNo(text), expected);
}

// 9 — correction, reseal, and the tamper check
{
  const id = await newDeal();
  await mockApi.utterance(
    id,
    "a",
    "Kal se kaam shuru, 800 rupaye roz, har shanivaar payment",
    "initial",
    null,
  );
  await mockApi.utterance(id, "a", "8 ghante", "answer", "work_hours");
  await mockApi.utterance(id, "a", "haan khana milega", "answer", "food_included");
  const filled = await mockApi.utterance(
    id,
    "a",
    "50 rupaye extra roz",
    "answer",
    "late_penalty_per_day",
  );
  check("#9 no gaps left", filled.next_question, null);
  check("#9 status", filled.deal.status, "confirming");

  await mockApi.confirm(id, "a", "haan");
  await mockApi.confirm(id, "b", "houdu");

  const corrected = await mockApi.utterance(id, "a", "nahi, 900 rupaye", "correction", "rate");
  check("#9 rate overwritten", corrected.deal.terms.rate, 900);
  check("#9 confirmations reset", corrected.deal.confirmations, { a: null, b: null });

  let refused = false;
  await mockApi.seal(id).catch(() => {
    refused = true;
  });
  check("#9 seal refused before re-confirm", refused, true);

  await mockApi.confirm(id, "a", "haan");
  await mockApi.confirm(id, "b", "houdu");
  const seal = await mockApi.seal(id);
  check("#9 sealed", typeof seal.hash === "string" && seal.hash.length === 64, true);

  const receipt = await mockApi.receipt(id);
  check("#9 untouched receipt is valid", (await mockApi.verify(receipt)).valid, true);

  const tampered = JSON.parse(JSON.stringify(receipt));
  tampered.payload.terms.rate = 650;
  const verdict = await mockApi.verify(tampered);
  check("#9 tampered receipt is invalid", verdict.valid, false);
  check("#9 tampered field is named", verdict.changed_fields, [
    { field: "rate", receipt_value: 650, original_value: 900 },
  ]);
}

// The refusals the backend makes. A mock that accepts what the backend rejects
// is how a flow works all week in dev and breaks the first time it runs live.
async function refusal(label, run, status, message) {
  try {
    await run();
    check(label, "accepted", `${status} ${message}`);
  } catch (caught) {
    check(label, `${caught.status} ${caught.message}`, `${status} ${message}`);
  }
}

{
  const bare = await mockApi.createDeal({
    name_a: "Suresh",
    lang_a: "hi",
    name_b: "Raju",
    lang_b: "kn",
  });
  await refusal(
    "refuses an utterance before consent",
    () => mockApi.utterance(bare.id, "a", "800 roz", "initial", null),
    409,
    "both parties must give consent first",
  );
  await refusal(
    "404s an unknown deal",
    () => mockApi.getDeal("d_00000000"),
    404,
    "deal not found",
  );
}

{
  const stopped = await mockApi.createDeal({
    name_a: "Suresh",
    lang_a: "hi",
    name_b: "Raju",
    lang_b: "kn",
  });
  await mockApi.consent(stopped.id, "a", "haan");
  await mockApi.consent(stopped.id, "b", "nahi");
  for (const [label, run] of [
    ["refuses an utterance on a stopped deal", () =>
      mockApi.utterance(stopped.id, "a", "800 roz", "initial", null)],
    ["refuses more consent on a stopped deal", () =>
      mockApi.consent(stopped.id, "a", "haan")],
    ["refuses a confirmation on a stopped deal", () =>
      mockApi.confirm(stopped.id, "a", "haan")],
  ]) {
    await refusal(label, run, 409, "deal stopped: consent was refused");
  }
}

{
  const id = await newDeal();
  await mockApi.utterance(
    id,
    "a",
    "Kal se kaam shuru, 800 rupaye roz, har shanivaar payment",
    "initial",
    null,
  );
  await mockApi.utterance(id, "a", "8 ghante", "answer", "work_hours");
  await mockApi.utterance(id, "a", "haan khana milega", "answer", "food_included");
  await mockApi.utterance(id, "a", "kuch nahi", "answer", "late_penalty_per_day");
  await mockApi.confirm(id, "a", "haan");
  await mockApi.confirm(id, "b", "houdu");
  await mockApi.seal(id);

  await refusal(
    "refuses a correction after sealing",
    () => mockApi.utterance(id, "a", "900 rupaye", "correction", "rate"),
    409,
    "deal is sealed and can no longer change",
  );
  await refusal("refuses a second seal", () => mockApi.seal(id), 409, "deal is already sealed");
}

// Gap questions come in the contract's order.
{
  const id = await newDeal();
  const response = await mockApi.utterance(id, "a", "kuch samajh nahi aaya", "initial", null);
  check("gap order starts at rate", response.next_question?.field, "rate");
}

await rm(outDir, { recursive: true, force: true });

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail === 0 ? 0 : 1);
