// Mounts the real app in jsdom and walks the whole deal by typing — the path a
// judge takes when the mic is blocked or the browser is not Chrome.
//
// It is not a substitute for clicking through in Chrome (no speech API, no
// audio here), but it catches the mistakes a type-check cannot: a screen that
// crashes on mount, a step that never advances, a seal that never appears.
//
// `npm run smoke`

import { build } from "esbuild";
import { JSDOM } from "jsdom";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "..");

// ---- a browser-shaped environment -------------------------------------------

const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {
  url: "http://localhost:5173/",
  pretendToBeVisual: true,
});

const { window } = dom;
globalThis.window = window;
globalThis.document = window.document;
// Node 24 defines navigator as a getter-only global.
Object.defineProperty(globalThis, "navigator", {
  value: window.navigator,
  configurable: true,
  writable: true,
});
globalThis.HTMLElement = window.HTMLElement;
globalThis.Element = window.Element;
globalThis.Node = window.Node;
globalThis.Event = window.Event;
globalThis.CustomEvent = window.CustomEvent;
globalThis.getComputedStyle = window.getComputedStyle;
globalThis.requestAnimationFrame = window.requestAnimationFrame?.bind(window);
globalThis.cancelAnimationFrame = window.cancelAnimationFrame?.bind(window);
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

// No speech recognition and no voices: exactly the Firefox / blocked-mic case.
delete window.SpeechRecognition;
delete window.webkitSpeechRecognition;
window.speechSynthesis = undefined;

// ---- build and load ----------------------------------------------------------

const outDir = await mkdtemp(join(tmpdir(), "gawah-smoke-"));
const outfile = join(outDir, "app.mjs");

await build({
  stdin: {
    contents: `
      export { default as App } from "./src/App";
      export * as React from "react";
      export * as ReactDOM from "react-dom/client";
      export * as act from "react-dom/test-utils";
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
  define: { "process.env.NODE_ENV": '"development"' },
  logLevel: "error",
});

const { App, React, ReactDOM } = await import(pathToFileURL(outfile).href);

// ---- tiny test helpers -------------------------------------------------------

let failures = 0;

function fail(message) {
  failures += 1;
  console.log(`FAIL ${message}`);
}

function text() {
  return document.getElementById("root").textContent ?? "";
}

function allByTag(tag) {
  return Array.from(document.querySelectorAll(tag));
}

/** Let React flush effects and the mock's 350 ms latency settle. */
async function settle(ms = 500) {
  await React.act(async () => {
    await new Promise((resolve) => window.setTimeout(resolve, ms));
  });
}

/** Run an interaction inside act(), then let everything settle. */
async function interact(fn, ms = 500) {
  await React.act(async () => {
    fn();
  });
  await settle(ms);
}

function buttonWith(label) {
  return allByTag("button").find((node) => node.textContent?.includes(label));
}

function click(label) {
  const button = buttonWith(label);
  if (!button) throw new Error(`no button labelled "${label}"\n--- screen ---\n${text()}`);
  if (button.disabled) throw new Error(`button "${label}" is disabled`);
  button.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
}

function prototypeFor(node) {
  if (node instanceof window.HTMLTextAreaElement) return window.HTMLTextAreaElement.prototype;
  if (node instanceof window.HTMLSelectElement) return window.HTMLSelectElement.prototype;
  return window.HTMLInputElement.prototype;
}

/** Set a value the way a person would, so React's onChange sees it. */
function setValue(node, value) {
  const setter = Object.getOwnPropertyDescriptor(prototypeFor(node), "value").set;
  setter.call(node, value);
  const eventName = node instanceof window.HTMLSelectElement ? "change" : "input";
  node.dispatchEvent(new window.Event(eventName, { bubbles: true }));
}

/** Type into the step's "type instead" field and send it. */
async function say(value) {
  const field =
    document.querySelector("textarea") ??
    allByTag("input").find((node) => node.type !== "file");
  if (!field) throw new Error(`no text field on screen\n--- screen ---\n${text()}`);
  await interact(() => setValue(field, value), 0);
  await interact(() => click("Send"));
}

/** Wait until a button exists and is enabled — requests take a moment. */
async function waitForButton(label, attempts = 10) {
  for (let i = 0; i < attempts; i += 1) {
    const button = buttonWith(label);
    if (button && !button.disabled) return;
    await settle(300);
  }
}

function expect(label, condition) {
  if (!condition) fail(`${label}\n--- screen ---\n${text().slice(0, 600)}`);
}

// ---- the walk ----------------------------------------------------------------

const container = document.getElementById("root");
const root_ = ReactDOM.createRoot(container);

await React.act(async () => {
  root_.render(React.createElement(App));
});
await settle();

expect("app mounts", text().includes("Gawah"));
expect(
  "no-speech browsers are told to type",
  text().includes("Use Chrome for voice") || text().includes("cannot listen"),
);

// Setup
const [nameA, nameB] = allByTag("input").filter((node) => node.type !== "file");
const [langA, langB] = allByTag("select");
await interact(() => setValue(nameA, "Suresh"), 0);
await interact(() => setValue(nameB, "Raju"), 0);
await interact(() => setValue(langA, "hi"), 0);
await interact(() => setValue(langB, "kn"), 0);

await interact(() => click("Start the deal"));
expect("consent asks Suresh first", text().includes("Suresh"));

await say("haan");
expect("consent moves to Raju", text().includes("Raju"));

await say("houdu");
expect("speak step reached", text().includes("Suresh") && text().includes("type"));

await say("Kal se kaam shuru, 800 rupaye roz, har shanivaar payment");
expect("rate was heard", text().includes("800"));
expect("a gap question is asked", text().includes("of 7 terms settled"));

// Answer whatever is still missing, one question at a time.
for (let i = 0; i < 6 && text().includes("terms settled"); i += 1) {
  if (text().includes("ghante") || text().includes("घंटे")) await say("8 ghante");
  else if (text().includes("खाना") || text().includes("ಊಟ")) await say("haan khana milega");
  else if (text().includes("जुर्माना") || text().includes("ದಂಡ")) await say("50 rupaye extra roz");
  else await say("800 rupaye roz");
}

expect("readback reached", text().includes("Read back to Suresh"));
await waitForButton("Suresh has heard it");
await interact(() => click("Suresh has heard it"));

await say("haan");
expect("readback to Raju", text().includes("Read back to Raju"));
await waitForButton("Raju has heard it");
await interact(() => click("Raju has heard it"));

// Raju objects — the correction must reset both confirmations.
await say("illa");
expect("correction asked for", text().includes("Raju said no"));

await say("nahi, 900 rupaye");
expect("rate corrected", text().includes("900"));
expect("both hear it again", text().includes("Read back to Suresh"));

await waitForButton("Suresh has heard it");
await interact(() => click("Suresh has heard it"));
await say("haan");
await waitForButton("Raju has heard it");
await interact(() => click("Raju has heard it"));
await say("houdu");

expect("seal is offered, not automatic", Boolean(buttonWith("Seal the deal")));
await interact(() => click("Seal the deal"), 900);

expect("deal is sealed", text().includes("Sealed"));
expect("whatsapp link present", Boolean(document.querySelector('a[href^="https://wa.me/"]')));
expect("qr code rendered", Boolean(document.querySelector("svg")));
expect("receipt can be downloaded", Boolean(buttonWith("Download receipt")));

await rm(outDir, { recursive: true, force: true });

if (failures === 0) console.log("smoke: full deal completed by typing, sealed, no crashes");
else console.log(`\nsmoke: ${failures} failed`);
process.exit(failures === 0 ? 0 : 1);
