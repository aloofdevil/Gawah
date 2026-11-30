// Mounts the real app and walks a whole deal, twice:
//
//   1. typing, on mocks, with no speech API at all — the Firefox / blocked-mic
//      path, calling the mock functions in-process.
//   2. speaking, over real HTTP against the stub backend — exercises useSTT,
//      useTTS and every URL, body and status code in api.ts.
//
// What it still cannot prove: that Chrome's own recogniser hears Hindi and
// Kannada correctly, and that a real device has a Kannada voice. Those need a
// person, in Chrome, with a microphone.
//
// `npm run smoke`

import { build } from "esbuild";
import { JSDOM } from "jsdom";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createStubServer, loadMocks } from "./stub-server.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "..");
const STUB_PORT = 8787;
const STT_STUB_PORT = 8788;

// Point the live passes at a real backend instead of the stub:
//   GAWAH_API_BASE=http://127.0.0.1:8000/api npm run smoke
const EXTERNAL_BASE = process.env.GAWAH_API_BASE?.replace(/\/$/, "") ?? null;

// ---- environment -------------------------------------------------------------

function installDom() {
  const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {
    url: "http://localhost:5173/",
    pretendToBeVisual: true,
  });
  const { window } = dom;

  globalThis.window = window;
  globalThis.document = window.document;
  globalThis.HTMLElement = window.HTMLElement;
  globalThis.Element = window.Element;
  globalThis.Node = window.Node;
  globalThis.Event = window.Event;
  globalThis.CustomEvent = window.CustomEvent;
  globalThis.getComputedStyle = window.getComputedStyle;
  globalThis.requestAnimationFrame = window.requestAnimationFrame?.bind(window);
  globalThis.cancelAnimationFrame = window.cancelAnimationFrame?.bind(window);
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  // Node 24 makes navigator a getter-only global.
  Object.defineProperty(globalThis, "navigator", {
    value: window.navigator,
    configurable: true,
    writable: true,
  });

  return window;
}

/**
 * A recogniser and a voice, so the speaking path can be driven from here.
 *
 * `stagedVoices` reproduces what Chrome really does: the device's own voices
 * arrive first, its remote ones a moment later. Here English is there from the
 * start, Hindi arrives late, and Kannada never comes — which is the exact shape
 * of the laptop this was written on.
 */
function installSpeech(
  window,
  { stagedVoices = false, englishOnly = false, stuckPage = false, online = false, speakMs = 0 } = {},
) {
  let active = null;
  const heardIn = [];

  function results(text) {
    return {
      resultIndex: 0,
      results: {
        length: 1,
        0: { length: 1, isFinal: true, 0: { transcript: text, confidence: 1 } },
      },
    };
  }

  function finish(recognition) {
    if (active === recognition) active = null;
    recognition.onend?.(new window.Event("end"));
  }

  class FakeSpeechRecognition {
    constructor() {
      this.lang = "";
      this.continuous = false;
      this.interimResults = false;
      this.maxAlternatives = 1;
      this.onresult = null;
      this.onend = null;
      this.onstart = null;
      this.onerror = null;
    }

    start() {
      active = this;
      window.setTimeout(() => this.onstart?.(new window.Event("start")), 0);
    }

    stop() {
      // Chrome ignores stop() once the session has ended.
      if (active !== this) return;
      finish(this);
    }

    abort() {
      if (active === this) active = null;
    }
  }

  window.SpeechRecognition = FakeSpeechRecognition;
  globalThis.SpeechRecognition = FakeSpeechRecognition;

  const everyVoice = [
    { lang: "hi-IN", name: "Hindi test voice" },
    { lang: "kn-IN", name: "Kannada test voice" },
    { lang: "en-IN", name: "English test voice" },
  ];
  const english = everyVoice.filter((voice) => voice.lang.startsWith("en"));
  let voices = stagedVoices || englishOnly || stuckPage ? english : everyVoice;
  // The browser's online voices, as Chrome's "Google …" and Edge's "Microsoft
  // … Online" report themselves: a list with these in it is not stuck.
  if (online) voices = voices.map((voice) => ({ ...voice, localService: false }));
  let frames = 0;
  const spoken = [];
  const voiceListeners = new Set();
  // Chrome's Google voices apply cancel() asynchronously: an utterance queued
  // within a moment of one loses its beginning, and the person hears only the
  // last word (seen on the live link). Record it, so a walk can fail on it.
  const CLIPS_WITHIN_MS = 200;
  let lastCancel = -Infinity;
  const clipped = () => Date.now() - lastCancel < CLIPS_WITHIN_MS;

  if (stagedVoices) {
    window.setTimeout(() => {
      voices = [...english, ...everyVoice.filter((voice) => voice.lang === "hi-IN")];
      for (const listener of voiceListeners) listener();
    }, 500);
  }

  const synth = {
    getVoices: () => voices,
    speak: (utterance) => {
      spoken.push({ text: utterance.text, voice: utterance.voice?.lang ?? null, via: "page", clipped: clipped() });
      window.setTimeout(() => utterance.onend?.(), speakMs);
    },
    cancel: () => {
      lastCancel = Date.now();
    },
    addEventListener: (name, fn) => {
      if (name === "voiceschanged") voiceListeners.add(fn);
    },
    removeEventListener: (name, fn) => voiceListeners.delete(fn),
  };
  window.speechSynthesis = synth;
  globalThis.speechSynthesis = synth;

  class FakeUtterance {
    constructor(text) {
      this.text = text;
      this.onend = null;
      this.onerror = null;
    }
  }
  window.SpeechSynthesisUtterance = FakeUtterance;
  globalThis.SpeechSynthesisUtterance = FakeUtterance;

  // What real Chrome does about three launches in four: the page stays stuck on
  // the voices it saw at startup, while any frame created later sees them all.
  // Kannada is still nowhere, as on the machine this was measured on.
  if (online) {
    const create = window.document.createElement.bind(window.document);
    window.document.createElement = (tag, ...rest) => {
      if (String(tag).toLowerCase() === "iframe") frames += 1;
      return create(tag, ...rest);
    };
  }

  if (stuckPage) {
    const frameVoices = [...english, ...everyVoice.filter((voice) => voice.lang === "hi-IN")];
    const create = window.document.createElement.bind(window.document);
    window.document.createElement = (tag, ...rest) => {
      const element = create(tag, ...rest);
      if (String(tag).toLowerCase() !== "iframe") return element;
      frames += 1;
      class FrameUtterance {
        constructor(text) {
          this.text = text;
          this.onend = null;
          this.onerror = null;
        }
      }
      const frameSynth = {
        getVoices: () => frameVoices,
        speak: (utterance) => {
          spoken.push({
            text: utterance.text,
            voice: utterance.voice?.lang ?? null,
            via: "frame",
            clipped: clipped(),
            ownUtterance: utterance instanceof FrameUtterance,
          });
          window.setTimeout(() => utterance.onend?.(), 0);
        },
        cancel: () => {
          lastCancel = Date.now();
        },
        addEventListener: () => {},
        removeEventListener: () => {},
      };
      Object.defineProperty(element, "contentWindow", {
        get: () => ({ speechSynthesis: frameSynth, SpeechSynthesisUtterance: FrameUtterance }),
      });
      return element;
    };
  }

  return {
    /** Everything handed to speechSynthesis.speak, in order. */
    get spoken() {
      return spoken;
    },
    /** How many iframes the app made to look for voices. */
    get frames() {
      return frames;
    },
    /**
     * Add a voice and fire `voiceschanged`, the way Chrome does when its remote
     * voices finally arrive — sometimes long after the page gave up on them.
     */
    addVoice(lang, name) {
      voices = [...voices, { lang, name }];
      for (const listener of voiceListeners) listener();
    },
    /**
     * End the listening session having heard nothing and raised no error — what
     * real Chrome does when it has no model for the language. The person must
     * be told; they cannot see that the recogniser gave up.
     */
    endWithNothing() {
      if (!active) return false;
      const recognition = active;
      window.setTimeout(() => finish(recognition), 0);
      return true;
    },
    /** The locale each delivered phrase was listened for, in order. */
    get heardIn() {
      return heardIn;
    },
    /** Deliver a spoken phrase to whichever step is currently listening. */
    deliver(text) {
      if (!active) return false;
      const recognition = active;
      heardIn.push(recognition.lang);
      recognition.onresult?.(results(text));
      window.setTimeout(() => finish(recognition), 0);
      return true;
    },
    get listening() {
      return active !== null;
    },
  };
}

function removeSpeech(window) {
  delete window.SpeechRecognition;
  delete window.webkitSpeechRecognition;
  delete globalThis.SpeechRecognition;
  window.speechSynthesis = undefined;
  globalThis.speechSynthesis = undefined;
  return null;
}

// ---- bundling ----------------------------------------------------------------

let bundleCount = 0;

async function loadApp({ useMock, apiBase }) {
  const outDir = await mkdtemp(join(tmpdir(), "gawah-smoke-"));
  const outfile = join(outDir, `app-${(bundleCount += 1)}.mjs`);

  await build({
    stdin: {
      contents: `
        export { default as App } from "./src/App";
        export { default as Verify } from "./src/screens/Verify";
        export { default as Check } from "./src/screens/Check";
        export { useTTS } from "./src/hooks/useTTS";
        export * as React from "react";
        export * as ReactDOM from "react-dom/client";
      `,
      resolveDir: root,
      loader: "tsx",
    },
    bundle: true,
    format: "esm",
    platform: "browser",
    outfile,
    jsx: "automatic",
    loader: { ".json": "json" },
    define: {
      "process.env.NODE_ENV": '"development"',
      "import.meta.env": JSON.stringify({
        VITE_USE_MOCK: useMock ? "true" : "false",
        VITE_API_BASE: apiBase,
      }),
    },
    logLevel: "error",
  });

  const module = await import(pathToFileURL(outfile).href);
  return { ...module, cleanup: () => rm(outDir, { recursive: true, force: true }) };
}

// ---- the walk ----------------------------------------------------------------

async function walk({ label, useMock, apiBase, voice, refuseConsent }) {
  console.log(`\n— ${label}`);

  const window = installDom();
  // A real voice takes time to read a question; so does this one, so what the
  // screen says *while* it is being read can be checked.
  const speech = voice ? installSpeech(window, { speakMs: 700 }) : removeSpeech(window);
  const { App, React, ReactDOM, cleanup } = await loadApp({ useMock, apiBase });

  let failures = 0;

  const text = () => document.getElementById("root").textContent ?? "";
  const allByTag = (tag) => Array.from(document.querySelectorAll(tag));
  const buttonWith = (name) =>
    allByTag("button").find((node) => node.textContent?.includes(name));

  async function settle(ms = 400) {
    await React.act(async () => {
      await new Promise((done) => window.setTimeout(done, ms));
    });
  }

  async function interact(fn, ms = 400) {
    await React.act(async () => {
      fn();
    });
    await settle(ms);
  }

  function expect(what, condition, detail = "") {
    if (condition) return;
    failures += 1;
    console.log(`  FAIL ${what}${detail ? ` (${detail})` : ""}\n  --- screen ---\n${text().slice(0, 500)}\n`);
  }

  function click(name) {
    const button = buttonWith(name);
    if (!button) throw new Error(`no button "${name}"\n--- screen ---\n${text()}`);
    if (button.disabled) throw new Error(`button "${name}" is disabled`);
    button.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
  }

  /** Wait for a button to be enabled, then press it. */
  async function press(name, attempts = 12) {
    for (let i = 0; i < attempts; i += 1) {
      const button = buttonWith(name);
      if (button && !button.disabled) break;
      await settle(250);
    }
    await interact(() => click(name));
  }

  function prototypeFor(node) {
    if (node instanceof window.HTMLTextAreaElement) return window.HTMLTextAreaElement.prototype;
    if (node instanceof window.HTMLSelectElement) return window.HTMLSelectElement.prototype;
    return window.HTMLInputElement.prototype;
  }

  function setValue(node, value) {
    Object.getOwnPropertyDescriptor(prototypeFor(node), "value").set.call(node, value);
    const name = node instanceof window.HTMLSelectElement ? "change" : "input";
    node.dispatchEvent(new window.Event(name, { bubbles: true }));
  }

  /** Say it out loud when there is a recogniser, otherwise type it. */
  async function say(value) {
    if (voice) {
      for (let i = 0; i < 12; i += 1) {
        if (speech.listening) {
          await interact(() => speech.deliver(value), 600);
          return;
        }
        await settle(200);
      }
      throw new Error(`nothing was listening for "${value}"\n--- screen ---\n${text()}`);
    }
    const field =
      document.querySelector("textarea") ??
      allByTag("input").find((node) => node.type !== "file");
    if (!field) throw new Error(`no text field\n--- screen ---\n${text()}`);
    await interact(() => setValue(field, value), 0);
    await interact(() => click("Send"), 600);
  }

  // --- mount ---
  const reactRoot = ReactDOM.createRoot(document.getElementById("root"));
  await React.act(async () => {
    reactRoot.render(React.createElement(App));
  });
  await settle(600);

  expect("app mounts", text().includes("Gawah"));
  if (!voice) {
    expect("no-speech browsers are told to type", text().includes("cannot listen"));
  }

  // --- setup ---
  const [nameA, nameB] = allByTag("input").filter((node) => node.type !== "file");
  // By name: the header has its own language picker for the interface.
  const langA = document.querySelector('select[name="lang_a"]');
  const langB = document.querySelector('select[name="lang_b"]');
  await interact(() => setValue(nameA, "Suresh"), 0);
  await interact(() => setValue(nameB, "Raju"), 0);
  await interact(() => setValue(langA, "hi"), 0);
  await interact(() => setValue(langB, "kn"), 0);
  await press("Start the deal");

  expect("consent asks Suresh first", text().includes("Suresh"));
  if (voice) {
    // Speech starts a moment after the screen: useTTS lets a cancel settle first.
    for (let i = 0; i < 20 && speech.spoken.length === 0; i += 1) await settle(50);
    expect(
      "while the question is being read aloud, the screen does not claim there is no voice",
      speech.spoken.length > 0 && !text().includes("No voice for this language"),
    );
  }
  await say("haan");
  expect("consent moves to Raju", text().includes("Raju"));

  if (refuseConsent) {
    // Rule 2.6.1: either party saying no stops the deal, and nothing is kept.
    await say("illa");
    expect("a refusal stops the deal", text().includes("Deal stopped"));
    expect("nothing is recorded as agreed", text().includes("Nothing has been recorded"));
    expect("and it can be started again", Boolean(buttonWith("Start again")));

    await React.act(async () => reactRoot.unmount());
    await cleanup();
    console.log(failures === 0 ? "  ok" : `  ${failures} failed`);
    return failures;
  }

  await say("houdu");

  // --- the deal itself ---
  await say("Kal se kaam shuru, 800 rupaye roz, har shanivaar payment");
  expect("rate was heard", text().includes("800"));
  expect("a gap question is asked", text().includes("terms settled"));

  for (let i = 0; i < 6 && text().includes("terms settled"); i += 1) {
    if (text().includes("घंटे") || text().includes("ಗಂಟೆ")) await say("8 ghante");
    else if (text().includes("खाना") || text().includes("ಊಟ")) await say("haan khana milega");
    else if (text().includes("जुर्माना") || text().includes("ದಂಡ")) await say("50 rupaye roz");
    else await say("800 rupaye roz");
  }

  expect("readback reached", text().includes("Read back to Suresh"));
  await press("Suresh has heard it");
  await say("haan");

  expect("readback to Raju", text().includes("Read back to Raju"));
  await press("Raju has heard it");

  // --- Raju objects, and the correction must reach both of them ---
  await say("illa");
  expect("correction asked for", text().includes("Raju said no"));
  // Raju speaks Kannada, so he is asked — and heard — in Kannada. Listening
  // with hi-IN while he speaks Kannada is how Chrome mishears him.
  expect("Raju is asked in his own language", text().includes("ಉದಾಹರಣೆ"));
  await say("ಇಲ್ಲ, 900 ರೂಪಾಯಿ");
  if (voice) {
    expect("and the recogniser listens for Kannada", speech.heardIn.at(-1) === "kn-IN");
  }
  expect("rate corrected", text().includes("900"));
  if (voice) {
    const cut = speech.spoken.filter((u) => u.clipped);
    expect(
      "every line is spoken whole: none is queued in the instant after a cancel, where Chrome cuts its start",
      speech.spoken.length > 0 && cut.length === 0,
      `${cut.length} of ${speech.spoken.length} clipped, e.g. ${JSON.stringify(cut[0]?.text ?? "")}`,
    );
  }
  expect("both hear it again", text().includes("Read back to Suresh"));

  await press("Suresh has heard it");
  await say("haan");
  await press("Raju has heard it");
  await say("houdu");

  // --- seal ---
  expect("seal is offered, not automatic", Boolean(buttonWith("Seal the deal")));
  await press("Seal the deal");
  await settle(900);

  expect("deal is sealed", text().includes("Sealed"));
  expect("whatsapp link present", Boolean(document.querySelector('a[href^="https://wa.me/"]')));
  expect("qr code rendered", Boolean(document.querySelector("[data-qr] svg")));
  expect("receipt can be downloaded", Boolean(buttonWith("Download receipt")));

  await React.act(async () => reactRoot.unmount());
  await cleanup();

  console.log(failures === 0 ? "  ok" : `  ${failures} failed`);
  return failures;
}

// ---- making a sealed deal over HTTP -------------------------------------------

const ANSWER_FOR = {
  rate: "800 rupaye",
  unit: "roz",
  pay_schedule: "har shanivaar",
  work_hours: "8 ghante",
  food_included: "haan khana milega",
  late_penalty_per_day: "50 rupaye roz",
  start_date: "kal se",
};

async function post(base, path, body) {
  const response = await fetch(`${base}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body ?? {}),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(`POST ${path} -> ${response.status} ${JSON.stringify(payload)}`);
  }
  return payload;
}

/** Creates a deal and stops at a chosen point: "consent", "terms" or "sealed". */
async function buildDeal(base, stopAt = "sealed") {
  const deal = await post(base, "/deals", {
    name_a: "Suresh",
    lang_a: "hi",
    name_b: "Raju",
    lang_b: "kn",
  });
  const id = deal.id;
  if (stopAt === "consent") return id;

  await post(base, `/deals/${id}/consent`, { party: "a", transcript: "haan" });
  await post(base, `/deals/${id}/consent`, { party: "b", transcript: "houdu" });
  if (stopAt === "terms") return id;

  let { next_question: question } = await post(base, `/deals/${id}/utterance`, {
    party: "a",
    transcript: "Kal se kaam shuru, 800 rupaye roz, har shanivaar payment",
    mode: "initial",
    expected_field: null,
  });
  for (let i = 0; i < 8 && question; i += 1) {
    ({ next_question: question } = await post(base, `/deals/${id}/utterance`, {
      party: "a",
      transcript: ANSWER_FOR[question.field],
      mode: "answer",
      expected_field: question.field,
    }));
  }
  if (stopAt === "confirming") return id;

  await post(base, `/deals/${id}/confirm`, { party: "a", transcript: "haan" });
  await post(base, `/deals/${id}/confirm`, { party: "b", transcript: "houdu" });
  await post(base, `/deals/${id}/seal`, {});
  return id;
}

/** Walks a deal from creation to sealed, entirely through the contract. */
async function sealADeal(base) {
  return buildDeal(base, "sealed");
}

// ---- picking a deal back up --------------------------------------------------

/** Reload mid-deal: /?deal=<id> must land on the right step, not back at Setup. */
async function resumeADeal(apiBase) {
  console.log("\n— reloading mid-deal");

  const cases = [
    ["consent", "Suresh", "asks for consent again"],
    // The prompt itself is in Hindi (party A's language); the step label is not.
    ["terms", "Speak the deal", "goes back to stating the terms"],
    ["confirming", "Read back to Suresh", "reads the deal back"],
    ["sealed", "Sealed", "shows the sealed deal"],
  ];

  let failed = 0;

  for (const [stopAt, needle, what] of cases) {
    const id = await buildDeal(apiBase, stopAt);

    const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {
      url: `http://localhost:5173/?deal=${id}`,
      pretendToBeVisual: true,
    });
    globalThis.window = dom.window;
    globalThis.document = dom.window.document;
    Object.defineProperty(globalThis, "navigator", {
      value: dom.window.navigator,
      configurable: true,
      writable: true,
    });
    delete dom.window.SpeechRecognition;
    dom.window.speechSynthesis = undefined;
    globalThis.speechSynthesis = undefined;

    const { App, React, ReactDOM, cleanup } = await loadApp({ useMock: false, apiBase });
    const reactRoot = ReactDOM.createRoot(document.getElementById("root"));
    await React.act(async () => {
      reactRoot.render(React.createElement(App));
    });
    await React.act(async () => {
      await new Promise((done) => dom.window.setTimeout(done, 1500));
    });

    const text = document.getElementById("root").textContent ?? "";
    if (!text.includes(needle)) {
      failed += 1;
      console.log(`  FAIL after ${stopAt}, it ${what}\n  --- screen ---\n${text.slice(0, 400)}\n`);
    }

    await React.act(async () => reactRoot.unmount());
    await cleanup();
  }

  console.log(failed === 0 ? "  ok" : `  ${failed} failed`);
  return failed;
}

// ---- someone else changes the deal underneath us -----------------------------

/**
 * Two phones, one deal. While this screen is open, the deal is stopped (or
 * sealed) from elsewhere. The next thing we send comes back 409, and the app
 * must move to where the deal actually is instead of showing a dead end.
 */
async function loseTheRace(apiBase) {
  console.log("\n— another device changes the deal underneath us");

  let failed = 0;

  async function mount(id) {
    const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {
      url: `http://localhost:5173/?deal=${id}`,
      pretendToBeVisual: true,
    });
    globalThis.window = dom.window;
    globalThis.document = dom.window.document;
    Object.defineProperty(globalThis, "navigator", {
      value: dom.window.navigator,
      configurable: true,
      writable: true,
    });
    delete dom.window.SpeechRecognition;
    dom.window.speechSynthesis = undefined;
    globalThis.speechSynthesis = undefined;

    const loaded = await loadApp({ useMock: false, apiBase });
    const reactRoot = loaded.ReactDOM.createRoot(document.getElementById("root"));
    await loaded.React.act(async () => {
      reactRoot.render(loaded.React.createElement(loaded.App));
    });
    const wait = async (ms) => {
      await loaded.React.act(async () => {
        await new Promise((done) => dom.window.setTimeout(done, ms));
      });
    };
    await wait(1200);
    return { ...loaded, dom, reactRoot, wait };
  }

  function screen() {
    return document.getElementById("root").textContent ?? "";
  }

  function type(dom, value) {
    const field =
      document.querySelector("textarea") ??
      Array.from(document.querySelectorAll("input")).find((node) => node.type !== "file");
    const proto =
      field instanceof dom.window.HTMLTextAreaElement
        ? dom.window.HTMLTextAreaElement.prototype
        : dom.window.HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, "value").set.call(field, value);
    field.dispatchEvent(new dom.window.Event("input", { bubbles: true }));
  }

  function clickText(dom, label) {
    const button = Array.from(document.querySelectorAll("button")).find((node) =>
      node.textContent?.includes(label),
    );
    if (!button || button.disabled) throw new Error(`cannot press "${label}"`);
    button.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true }));
  }

  // 1. The deal is refused elsewhere while this screen asks for consent.
  {
    const id = await buildDeal(apiBase, "consent");
    const app = await mount(id);
    await app.React.act(async () => {
      await post(apiBase, `/deals/${id}/consent`, { party: "b", transcript: "illa" });
    });

    await app.React.act(async () => type(app.dom, "haan"));
    await app.React.act(async () => clickText(app.dom, "Send"));
    await app.wait(1500);

    if (!screen().includes("Deal stopped")) {
      failed += 1;
      console.log(
        `  FAIL a refusal elsewhere should stop this screen too\n  --- screen ---\n${screen().slice(0, 400)}\n`,
      );
    }
    await app.React.act(async () => app.reactRoot.unmount());
    await app.cleanup();
  }

  // 2. The deal is sealed elsewhere while this screen is confirming.
  {
    const id = await buildDeal(apiBase, "confirming");
    const app = await mount(id);
    await app.React.act(async () => {
      await post(apiBase, `/deals/${id}/confirm`, { party: "a", transcript: "haan" });
      await post(apiBase, `/deals/${id}/confirm`, { party: "b", transcript: "houdu" });
      await post(apiBase, `/deals/${id}/seal`, {});
    });

    await app.React.act(async () => clickText(app.dom, "Suresh has heard it"));
    await app.wait(600);
    await app.React.act(async () => type(app.dom, "haan"));
    await app.React.act(async () => clickText(app.dom, "Send"));
    await app.wait(1500);

    if (!screen().includes("Sealed")) {
      failed += 1;
      console.log(
        `  FAIL a seal elsewhere should bring this screen to the sealed deal\n  --- screen ---\n${screen().slice(0, 400)}\n`,
      );
    }
    await app.React.act(async () => app.reactRoot.unmount());
    await app.cleanup();
  }

  console.log(failed === 0 ? "  ok" : `  ${failed} failed`);
  return failed;
}

// ---- the QR scan --------------------------------------------------------------

/** Someone scans the code on the sealed screen: no file, just /verify?id=... */
async function scanTheQr(apiBase) {
  console.log("\n— scanning the sealed deal's QR code");

  // A sealed deal to point at, made through the API itself — so this works
  // against the stub and against a real backend without changing anything.
  const id = await sealADeal(apiBase);

  const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {
    url: `http://localhost:5173/verify?id=${id}`,
    pretendToBeVisual: true,
  });
  globalThis.window = dom.window;
  globalThis.document = dom.window.document;
  Object.defineProperty(globalThis, "navigator", {
    value: dom.window.navigator,
    configurable: true,
    writable: true,
  });

  const { Verify, React, ReactDOM, cleanup } = await loadApp({ useMock: false, apiBase });

  const reactRoot = ReactDOM.createRoot(document.getElementById("root"));
  await React.act(async () => {
    reactRoot.render(React.createElement(Verify));
  });
  await React.act(async () => {
    await new Promise((done) => dom.window.setTimeout(done, 1200));
  });

  const text = document.getElementById("root").textContent ?? "";
  let failed = 0;
  for (const [what, condition] of [
    ["the seal checks out", text.includes("Untouched")],
    ["the agreed rate is shown", text.includes("900") || text.includes("800")],
    ["both names are shown", text.includes("Suresh") && text.includes("Raju")],
  ]) {
    if (condition) continue;
    failed += 1;
    console.log(`  FAIL ${what}\n  --- screen ---\n${text.slice(0, 400)}\n`);
  }

  await React.act(async () => reactRoot.unmount());
  await cleanup();
  console.log(failed === 0 ? "  ok" : `  ${failed} failed`);
  return failed;
}

// ---- a voice that arrives after we gave up on it ------------------------------

/**
 * Chrome fills its voice list in two stages, and on a cold profile the second
 * stage can be slow enough that we have already concluded a language has no
 * voice. The conclusion is cached per language so the wait is paid once — which
 * is right, until the voice turns up. If the cache is never cleared, a Hindi
 * speaker reads big text for the rest of the session while a working Hindi
 * voice sits in the list.
 *
 * This drives the hook directly, because the bug lives between "the list
 * changed" and "we speak", and no screen shows that gap.
 */
async function aVoiceThatArrivesLate() {
  console.log("\n— a voice that arrives after we gave up on it");

  const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {
    url: "http://localhost:5173/",
    pretendToBeVisual: true,
  });
  const { window } = dom;
  globalThis.window = window;
  globalThis.document = window.document;
  globalThis.Event = window.Event;
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  Object.defineProperty(globalThis, "navigator", {
    value: window.navigator,
    configurable: true,
    writable: true,
  });
  const speech = installSpeech(window, { englishOnly: true });

  const { useTTS, React, ReactDOM, cleanup } = await loadApp({
    useMock: true,
    apiBase: "/api",
  });

  let failed = 0;
  function expect(what, condition) {
    if (condition) return;
    failed += 1;
    console.log(`  FAIL ${what}`);
  }

  let tts = null;
  function Probe() {
    tts = useTTS("browser");
    return null;
  }

  const reactRoot = ReactDOM.createRoot(document.getElementById("root"));
  await React.act(async () => {
    reactRoot.render(React.createElement(Probe));
  });

  const settle = async (ms) => {
    await React.act(async () => {
      await new Promise((done) => window.setTimeout(done, ms));
    });
  };

  // Past the settle window, so the hook has drawn its conclusion.
  await settle(2800);
  expect("with English only, Hindi is reported missing", tts.missingVoices.includes("hi"));

  let first = null;
  await React.act(async () => {
    first = await tts.speak("कल से काम शुरू", "hi");
  });
  expect("speaking Hindi fails, so the screen can show big text", first === false);
  expect("and nothing was handed to the synthesiser", speech.spoken.length === 0);

  // Chrome's remote voices arrive.
  await React.act(async () => {
    speech.addVoice("hi-IN", "Late Hindi voice");
  });
  await settle(100);
  expect("once it arrives, Hindi is no longer reported missing", !tts.missingVoices.includes("hi"));

  let second = null;
  await React.act(async () => {
    second = await tts.speak("कल से काम शुरू", "hi");
  });
  expect("a late voice is used, not written off for the session", second === true);
  expect("and it really is the Hindi voice", speech.spoken.at(-1)?.voice === "hi-IN");

  await React.act(async () => reactRoot.unmount());
  await cleanup();
  console.log(failed === 0 ? "  ok" : `  ${failed} failed`);
  return failed;
}

// ---- a page stuck on the voices it saw at startup -----------------------------

/**
 * Measured in real Chrome: about three launches in four, a page opened while
 * Chrome is starting never sees Chrome's own voices — the only Hindi voice on
 * that machine — though a frame made later sees them all and speaks Hindi.
 * Gawah is one long-lived page, so without asking a fresh frame every Hindi
 * line would be big text with a working voice in the browser.
 */
async function aPageStuckOnItsStartupVoices() {
  console.log(`\n— a page stuck on the voices it saw at startup`);

  const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {
    url: "http://localhost:5173/",
    pretendToBeVisual: true,
  });
  const { window } = dom;
  globalThis.window = window;
  globalThis.document = window.document;
  globalThis.Event = window.Event;
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  Object.defineProperty(globalThis, "navigator", {
    value: window.navigator,
    configurable: true,
    writable: true,
  });
  const speech = installSpeech(window, { stuckPage: true });
  const { useTTS, React, ReactDOM, cleanup } = await loadApp({ useMock: true, apiBase: "/api" });

  let failed = 0;
  function expect(what, condition) {
    if (condition) return;
    failed += 1;
    console.log(`  FAIL ${what}`);
  }

  let tts = null;
  function Probe() {
    tts = useTTS("browser");
    return null;
  }
  const reactRoot = ReactDOM.createRoot(document.getElementById("root"));
  await React.act(async () => {
    reactRoot.render(React.createElement(Probe));
  });
  const settle = async (ms) => {
    await React.act(async () => {
      await new Promise((done) => window.setTimeout(done, ms));
    });
  };

  await settle(2800);
  await settle(300);
  expect("before saying Hindi has no voice, a fresh frame is asked", speech.frames >= 1);
  expect("and the frame's Hindi voice is reported, not missing", !tts.missingVoices.includes("hi"));
  expect(
    "Kannada has no voice of its own, and is read by the Hindi voice rather than reported missing",
    !tts.missingVoices.includes("kn") && tts.borrowedVoices.includes("kn"),
  );

  let ok = null;
  await React.act(async () => {
    ok = await tts.speak("कल से काम शुरू", "hi");
  });
  const hindi = speech.spoken.at(-1);
  expect("Hindi is spoken, not shown as big text", ok === true);
  expect("through the frame, in the Hindi voice", hindi?.via === "frame" && hindi?.voice === "hi-IN");
  expect("with the frame's own utterance, not the page's", hindi?.ownUtterance === true);

  await React.act(async () => {
    ok = await tts.speak("Work starts tomorrow", "en");
  });
  expect("once adopted, the frame speaks English too", ok === true && speech.spoken.at(-1)?.via === "frame");

  const framesBefore = speech.frames;
  await React.act(async () => {
    ok = await tts.speak("ನಾಳೆಯಿಂದ ಕೆಲಸ", "kn");
  });
  const kannada = speech.spoken.at(-1);
  expect("Kannada is spoken, by the Hindi voice", ok === true && kannada?.voice === "hi-IN");
  expect(
    "in Devanagari, so the Hindi voice can read it",
    kannada?.text === "नाळेयिंद केलस",
  );
  expect("and a missing Kannada voice does not make a frame per line", speech.frames === framesBefore);

  await React.act(async () => reactRoot.unmount());
  await cleanup();
  console.log(failed === 0 ? "  ok" : `  ${failed} failed`);
  return failed;
}

/**
 * Edge has no Punjabi voice, and making a fresh frame for every Punjabi line
 * loaded all 326 of its voices each time until the tab crashed — after which
 * nothing at all was spoken. Frames are only for a list that looks stuck (no
 * online voices); a list that has them is the whole truth already.
 */
async function aMissingLanguageInABrowserWithOnlineVoices() {
  console.log(`\n— a language with no voice, in a browser that has online voices`);

  const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {
    url: "http://localhost:5173/",
    pretendToBeVisual: true,
  });
  const { window } = dom;
  globalThis.window = window;
  globalThis.document = window.document;
  globalThis.Event = window.Event;
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  Object.defineProperty(globalThis, "navigator", {
    value: window.navigator,
    configurable: true,
    writable: true,
  });
  const speech = installSpeech(window, { englishOnly: true, online: true });
  const { useTTS, React, ReactDOM, cleanup } = await loadApp({ useMock: true, apiBase: "/api" });

  let failed = 0;
  function expect(what, condition) {
    if (condition) return;
    failed += 1;
    console.log(`  FAIL ${what}`);
  }

  let tts = null;
  function Probe() {
    tts = useTTS("browser");
    return null;
  }
  const reactRoot = ReactDOM.createRoot(document.getElementById("root"));
  await React.act(async () => {
    reactRoot.render(React.createElement(Probe));
  });
  const settle = async (ms) => {
    await React.act(async () => {
      await new Promise((done) => window.setTimeout(done, ms));
    });
  };

  await settle(3000);
  expect("Hindi is honestly reported missing", tts.missingVoices.includes("hi"));
  for (let line = 0; line < 3; line += 1) {
    let ok = null;
    await React.act(async () => {
      ok = await tts.speak("ਕੱਲ੍ਹ ਤੋਂ ਕੰਮ ਸ਼ੁਰੂ", "pa");
    });
    expect(`line ${line + 1} with no voice falls back to big text`, ok === false);
    // Past the re-probe interval, so only the stuck-list rule can stop a frame.
    await settle(10_500);
  }
  expect("and no frame is made: the list has online voices, so it is not stuck", speech.frames === 0);
  let english = null;
  await React.act(async () => {
    english = await tts.speak("Work starts tomorrow", "en");
  });
  expect("and the voices that exist still speak", english === true);

  await React.act(async () => reactRoot.unmount());
  await cleanup();
  console.log(failed === 0 ? "  ok" : `  ${failed} failed`);
  return failed;
}

// ---- the device check page ----------------------------------------------------

/**
 * /check is the page a human opens in Chrome before the demo. It is also the
 * one page whose whole job is to report the truth about the device, so a
 * mistake in it is worse than no page: it would tell us Hindi works when it
 * does not. This drives it with the fake recogniser and checks it reports what
 * actually came back.
 */
async function theDeviceCheck(apiBase) {
  console.log("\n— the device check page");

  const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {
    url: "http://localhost:5173/check",
    pretendToBeVisual: true,
  });
  const { window } = dom;
  globalThis.window = window;
  globalThis.document = window.document;
  globalThis.Event = window.Event;
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  Object.defineProperty(globalThis, "navigator", {
    value: window.navigator,
    configurable: true,
    writable: true,
  });
  const speech = installSpeech(window, { stagedVoices: true });

  const { Check, React, ReactDOM, cleanup } = await loadApp({ useMock: false, apiBase });
  const reactRoot = ReactDOM.createRoot(document.getElementById("root"));
  await React.act(async () => {
    reactRoot.render(React.createElement(Check));
  });

  const text = () => document.getElementById("root").textContent ?? "";
  let failed = 0;
  function expect(what, condition) {
    if (condition) return;
    failed += 1;
    console.log(`  FAIL ${what}\n  --- screen ---\n${text().slice(0, 600)}\n`);
  }

  async function settle(ms = 400) {
    await React.act(async () => {
      await new Promise((done) => window.setTimeout(done, ms));
    });
  }

  await settle(200);

  expect("it reports that this browser can listen", text().includes("Can listen"));
  // Nothing is known about the voices for the first moment, and "not yet" must
  // not be shown as "not available".
  expect("it says nothing about voices until it knows", text().includes("checking"));

  // Hindi arrives late, Kannada never does. Waiting out Chrome's second stage
  // is the whole point: concluding early tells a Hindi speaker to have the deal
  // read out loud when the device could have read it to them.
  await settle(3200);
  // Scoped to the report line, which names languages, not to the page text:
  // "voice found" appears for English either way, so a loose check proves
  // nothing. Hindi must have its own voice now, and Kannada, which has none,
  // must be reported as read by the Hindi voice: not missing, not "found".
  expect(
    "a late-arriving voice is picked up; a language without one is read by the Hindi voice",
    text().includes("voices missing: none") && text().includes("read by the Hindi voice: kn"),
  );
  expect("it names all three languages", text().includes("ಕನ್ನಡ") && text().includes("हिंदी"));
  expect("it shows the sentence to say", text().includes("800"));

  // Say the Hindi sentence, in the script Chrome would actually return.
  const sayIt = [...document.querySelectorAll("button")].filter(
    (button) => button.textContent.trim() === "Say it",
  );
  expect("there is a button per language", sayIt.length === 3);
  if (sayIt.length === 0) {
    await React.act(async () => reactRoot.unmount());
    await cleanup();
    removeSpeech(window);
    console.log(`  ${failed + 1} failed`);
    return failed + 1;
  }

  await React.act(async () => {
    sayIt[0].click();
  });
  await settle(100);
  expect("it starts listening", speech.listening);
  // A person pauses before answering. The mic must still be open 3 s later:
  // it used to close after 2 s of silence counted from when it opened.
  await settle(3000);
  expect("and it is still listening after 3 s of quiet before they speak", speech.listening);

  // Real Chrome can end a session having heard speech and still return nothing,
  // with no error at all. Silence from us is the wrong answer to that.
  await React.act(async () => {
    speech.endWithNothing();
  });
  await settle(400);
  expect("a session that returns nothing says so", text().includes("did not catch that"));

  await React.act(async () => {
    sayIt[0].click();
  });
  await settle(100);

  await React.act(async () => {
    speech.deliver("कल से काम शुरू, ८०० रुपये रोज़, हर शनिवार पेमेंट");
  });
  await settle(1500);

  const after = text();
  expect("it shows what it heard", after.includes("It heard") && after.includes("शनिवार"));
  expect("it shows the terms it understood", after.includes("It understood"));
  expect("the rate came through", after.includes("800"));
  expect("the unit came through", after.includes("day"));
  expect("it reaches a verdict", after.includes("This language works"));
  // The report is what a human pastes into the group chat, so it has to carry
  // the answer and not just the transcript.
  expect("the report grades the language", after.includes("hi: good"));
  expect("the report carries the terms", after.includes("rate=800"));
  expect("the untested languages say so", after.includes("kn: not tested"));

  await React.act(async () => reactRoot.unmount());
  await cleanup();
  removeSpeech(window);
  console.log(failed === 0 ? "  ok" : `  ${failed} failed`);
  return failed;
}

// ---- a server that can transcribe ----------------------------------------------

/** A recorder that always has a recording, so there is audio to send. */
function installRecorder(window) {
  class FakeMediaRecorder {
    constructor() {
      this.mimeType = "audio/webm";
      this.ondataavailable = null;
      this.onstop = null;
    }
    start() {}
    stop() {
      window.setTimeout(() => {
        this.ondataavailable?.({ data: new Blob(["spoken audio"], { type: "audio/webm" }) });
        this.onstop?.();
      }, 0);
    }
  }
  globalThis.MediaRecorder = FakeMediaRecorder;
  window.MediaRecorder = FakeMediaRecorder;
  Object.defineProperty(window.navigator, "mediaDevices", {
    value: { getUserMedia: async () => ({ getTracks: () => [{ stop() {} }] }) },
    configurable: true,
  });
  return () => {
    delete globalThis.MediaRecorder;
    delete window.MediaRecorder;
  };
}

/**
 * With a Sarvam key, /api/config says stt: "sarvam". The spoken answer is
 * still heard live by Chrome, then the recording goes to /api/stt and the
 * server's text wins — and when Chrome returns nothing at all, the server is
 * what rescues the answer. Any server failure must fall back to Chrome's text.
 */
async function aServerThatCanTranscribe(mocks) {
  console.log(`\n— a server that can transcribe (Sarvam STT)`);

  const calls = [];
  const replies = [];
  const server = createStubServer(mocks, {
    config: { stt: "sarvam", tts: "browser", extractor: "rules" },
    stt: async (raw, contentType) => {
      const lang = /name="lang"\r\n\r\n(\w+)/.exec(raw)?.[1] ?? null;
      calls.push({ lang, multipart: contentType.startsWith("multipart/form-data") });
      return replies.shift() ?? [200, { text: "" }];
    },
  });
  await new Promise((up) => server.listen(STT_STUB_PORT, "127.0.0.1", up));

  const window = installDom();
  const speech = installSpeech(window);
  const removeRecorder = installRecorder(window);
  const { App, React, ReactDOM, cleanup } = await loadApp({
    useMock: false,
    apiBase: `http://127.0.0.1:${STT_STUB_PORT}/api`,
  });

  let failed = 0;
  const text = () => document.getElementById("root").textContent ?? "";
  const expect = (what, condition) => {
    if (condition) return;
    failed += 1;
    console.log(`  FAIL ${what}\n  --- screen ---\n${text().slice(0, 400)}\n`);
  };
  const settle = async (ms = 300) => {
    await React.act(async () => {
      await new Promise((done) => window.setTimeout(done, ms));
    });
  };
  const until = async (condition, ms = 5000) => {
    for (let waited = 0; waited < ms; waited += 200) {
      if (condition()) return true;
      await settle(200);
    }
    return condition();
  };
  const listening = () => until(() => speech.listening, 4000);
  const set = (node, value) => {
    const proto =
      node instanceof window.HTMLSelectElement
        ? window.HTMLSelectElement.prototype
        : window.HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, "value").set.call(node, value);
    node.dispatchEvent(
      new window.Event(node instanceof window.HTMLSelectElement ? "change" : "input", { bubbles: true }),
    );
  };

  const reactRoot = ReactDOM.createRoot(document.getElementById("root"));
  await React.act(async () => {
    reactRoot.render(React.createElement(App));
  });
  await settle(600);

  const [nameA, nameB] = Array.from(document.querySelectorAll("input")).filter((n) => n.type !== "file");
  const langA = document.querySelector('select[name="lang_a"]');
  const langB = document.querySelector('select[name="lang_b"]');
  await React.act(async () => {
    set(nameA, "Suresh");
    set(nameB, "Raju");
    set(langA, "hi");
    set(langB, "kn");
  });
  await settle(100);
  await React.act(async () => {
    Array.from(document.querySelectorAll("button"))
      .find((b) => b.textContent?.includes("Start the deal"))
      .dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
  });
  await settle(600);

  // 1. Chrome mishears Suresh; the server's transcript is what counts.
  replies.push([200, { text: "हाँ" }]);
  expect("Suresh's consent is being listened for", await listening());
  await React.act(async () => {
    speech.deliver("hmm");
  });
  expect(
    "the server's transcript is used, not Chrome's",
    await until(() => calls.length >= 1 && text().includes("Raju") && !text().includes("Suresh, क्या आप")),
  );
  expect("the recording was sent as multipart", calls[0]?.multipart === true);
  expect("in Suresh's language", calls[0]?.lang === "hi");

  // 2. Chrome hears Raju and returns nothing at all; the server rescues it.
  replies.push([200, { text: "ಹೌದು" }]);
  expect("Raju's consent is being listened for", await listening());
  await React.act(async () => {
    speech.endWithNothing();
  });
  expect(
    "a session Chrome gave up on is rescued by the server",
    await until(() => calls.length >= 2 && !text().includes("did not catch that") && !text().includes("Raju, ")),
  );
  expect("in Raju's language", calls[1]?.lang === "kn");

  // 3. The server fails; what Chrome heard is used instead.
  replies.push([502, { detail: "sarvam stt failed: upstream 503" }]);
  expect("the deal itself is being listened for", await listening());
  await React.act(async () => {
    speech.deliver("Kal se kaam shuru, 800 rupaye roz, har shanivaar payment");
  });
  // The terms table, not the screen: the on-screen hint itself says "800".
  expect("a failed server falls back to Chrome's words", await until(() => text().includes("rate800")));
  expect("and shows no error for it", !text().includes("sarvam stt failed"));

  await React.act(async () => reactRoot.unmount());
  await cleanup();
  removeRecorder();
  removeSpeech(window);
  await new Promise((done) => server.close(done));
  console.log(failed === 0 ? "  ok" : `  ${failed} failed`);
  return failed;
}

// ---- run the passes ----------------------------------------------------------

// The stub only runs when there is no real backend to talk to.
const stub = EXTERNAL_BASE ? null : await loadMocks();
const server = stub ? createStubServer(stub.module) : null;
if (server) {
  await new Promise((listening) => server.listen(STUB_PORT, "127.0.0.1", listening));
}

const liveBase = EXTERNAL_BASE ?? `http://127.0.0.1:${STUB_PORT}/api`;
const liveName = EXTERNAL_BASE ? `the backend at ${EXTERNAL_BASE}` : "the stub backend";

let failures = 0;

failures += await walk({
  label: "typing, on mocks, no speech API (Firefox / blocked mic)",
  useMock: true,
  apiBase: "/api",
  voice: false,
});

failures += await walk({
  label: `speaking, over HTTP against ${liveName}`,
  useMock: false,
  apiBase: liveBase,
  voice: true,
});

failures += await walk({
  label: `refusing consent, against ${liveName}`,
  useMock: false,
  apiBase: liveBase,
  voice: false,
  refuseConsent: true,
});

failures += await resumeADeal(liveBase);

failures += await loseTheRace(liveBase);

failures += await scanTheQr(liveBase);

failures += await theDeviceCheck(liveBase);
failures += await aVoiceThatArrivesLate();
failures += await aPageStuckOnItsStartupVoices();
failures += await aMissingLanguageInABrowserWithOnlineVoices();
failures += await aServerThatCanTranscribe(stub ? stub.module : (await loadMocks()).module);

if (server) await new Promise((closed) => server.close(closed));
if (stub) await stub.cleanup();

console.log(
  failures === 0
    ? "\nsmoke: all eleven passes completed"
    : `\nsmoke: ${failures} failed`,
);
process.exit(failures === 0 ? 0 : 1);
