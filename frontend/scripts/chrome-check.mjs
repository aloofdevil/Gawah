// Runs the built app in real Chrome, and answers the questions jsdom cannot.
//
//   npm run build && npm run chrome:check
//
// Why: every other check in this repo runs in jsdom with a fake recogniser and
// a fake voice list. jsdom is not Chrome, and a fake voice list cannot tell you
// whether this laptop has a Kannada voice. That question decides what the demo
// looks like, so it should not be answered by guessing.
//
// It drives Chrome over the DevTools protocol using Node's built-in WebSocket,
// so it adds no dependency — a browser-automation package would be a bigger
// install than the whole app.
//
// What it cannot do: judge whether Chrome's recogniser hears Hindi correctly.
// That needs Hindi audio, and a machine with no Hindi voice cannot produce any.
// It goes as far as the audio path — the mic opens, Chrome hears speech in it —
// and reports the transcript if the recogniser returns one. Open /check and
// speak for the rest.

import { spawn } from "node:child_process";
import { createReadStream, existsSync, readFileSync, writeFileSync } from "node:fs";
import { mkdir, mkdtemp, readdir, rm, stat } from "node:fs/promises";
import { createServer, request as httpRequest } from "node:http";
import { tmpdir } from "node:os";
import { dirname, extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "..");
const dist = join(root, "dist");
// With GAWAH_API_BASE set, everything below runs against that backend instead
// of the mocks: a non-mock bundle is built into .dist-live and /api is proxied
// through this same origin.
const API = process.env.GAWAH_API_BASE?.replace(/\/$/, "") ?? null;
const served = API ? join(root, ".dist-live") : dist;
// With GAWAH_APP_URL set, nothing is built or served here: Chrome opens that
// URL — a running container, the live link — so what is tested is exactly the
// frontend that deployment serves, talking to its own backend.
const APP_URL = process.env.GAWAH_APP_URL?.replace(/\/$/, "") ?? null;
const PORT = Number(process.env.GAWAH_CHROME_PORT ?? 8901);

const CHROME_CANDIDATES = [
  process.env.CHROME_PATH,
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
  join(process.env.LOCALAPPDATA ?? "", "Google\\Chrome\\Application\\chrome.exe"),
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
].filter(Boolean);

let failures = 0;
function expect(what, condition, detail = "") {
  if (condition) {
    console.log(`  ok   ${what}`);
    return;
  }
  failures += 1;
  console.log(`  FAIL ${what}${detail ? `\n       ${detail}` : ""}`);
}

// ---- a static server with SPA fallback, so /check and /verify resolve --------

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
};

function proxyApi(request, response) {
  const target = new URL(API);
  const upstream = httpRequest(
    {
      hostname: target.hostname,
      port: target.port || 80,
      path: target.pathname.replace(/\/$/, "") + request.url.replace(/^\/api/, ""),
      method: request.method,
      headers: { ...request.headers, host: target.host },
    },
    (answer) => {
      response.writeHead(answer.statusCode ?? 502, answer.headers);
      answer.pipe(response);
    },
  );
  upstream.on("error", () => {
    response.writeHead(502, { "content-type": "application/json" });
    response.end(JSON.stringify({ detail: `cannot reach the backend at ${API}` }));
  });
  request.pipe(upstream);
}

function serveDist() {
  return createServer(async (request, response) => {
    if (API && request.url?.startsWith("/api")) return proxyApi(request, response);
    const path = decodeURIComponent(new URL(request.url, "http://x").pathname);
    let file = join(served, path === "/" ? "index.html" : path.replace(/^\/+/, ""));
    try {
      if (!(await stat(file)).isFile()) throw new Error("not a file");
    } catch {
      file = join(served, "index.html"); // client-side routes
    }
    response.writeHead(200, { "content-type": MIME[extname(file)] ?? "application/octet-stream" });
    createReadStream(file).pipe(response);
  });
}

// ---- the devtools protocol, over the built-in WebSocket ----------------------

/**
 * The port Chrome actually chose. Never hard-code one: if another Chrome is
 * already listening on it — a leftover from an earlier run, or the person's own
 * browser — we would attach to that instead and report its voices and its
 * speech models as this machine's. That happened, and it put a voice in a
 * report that a freshly launched Chrome does not have. So Chrome is launched
 * with `--remote-debugging-port=0` and tells us the port by writing it into
 * DevToolsActivePort inside the profile directory we just made, which no other
 * browser can be using.
 */
let debugPort = null;

async function discoverPort(profileDir) {
  const file = join(profileDir, "DevToolsActivePort");
  for (let i = 0; i < 160; i += 1) {
    try {
      const first = readFileSync(file, "utf8").split("\n")[0].trim();
      if (first && Number(first) > 0) return Number(first);
    } catch {
      /* not written yet */
    }
    await new Promise((done) => setTimeout(done, 250));
  }
  throw new Error("Chrome never reported a debugging port");
}

async function devtools(path) {
  for (let i = 0; i < 80; i += 1) {
    try {
      const response = await fetch(`http://127.0.0.1:${debugPort}${path}`);
      if (response.ok) return await response.json();
    } catch {
      /* chrome not listening yet */
    }
    await new Promise((done) => setTimeout(done, 250));
  }
  throw new Error(`Chrome's devtools endpoint never answered ${path}`);
}

async function attach(url) {
  let target = null;
  for (let i = 0; i < 60; i += 1) {
    const list = await devtools("/json/list");
    target = list.find((t) => t.type === "page" && t.url.startsWith(url));
    if (target?.webSocketDebuggerUrl) break;
    await new Promise((done) => setTimeout(done, 250));
  }
  if (!target) throw new Error(`Chrome never opened a page at ${url}`);

  const socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((open, bad) => {
    socket.onopen = open;
    socket.onerror = () => bad(new Error("could not attach to the page"));
  });
  // Past the handshake, a socket error means Chrome is going away, which is
  // what we asked for during teardown. Do not let it become an exit code.
  socket.onerror = () => {};

  let nextId = 0;
  const waiting = new Map();
  socket.onmessage = (event) => {
    const message = JSON.parse(event.data);
    const pending = waiting.get(message.id);
    if (!pending) return;
    waiting.delete(message.id);
    if (message.error) pending.bad(new Error(JSON.stringify(message.error)));
    else pending.good(message.result);
  };

  function send(method, params = {}) {
    const id = (nextId += 1);
    socket.send(JSON.stringify({ id, method, params }));
    return new Promise((good, bad) => waiting.set(id, { good, bad }));
  }

  async function evaluate(expression) {
    // A page that navigates while we talk to it — the first load, still
    // committing when we attach — destroys the context mid-call. That is the
    // harness's timing, not the app's, so wait for the new page and ask again.
    let result;
    for (let attempt = 0; ; attempt += 1) {
      try {
        result = await send("Runtime.evaluate", {
          expression,
          returnByValue: true,
          awaitPromise: true,
        });
        break;
      } catch (error) {
        const gone = /Execution context was destroyed|Cannot find context/.test(String(error.message));
        if (!gone || attempt >= 8) throw error;
        await new Promise((done) => setTimeout(done, 500));
      }
    }
    if (result.exceptionDetails) {
      throw new Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text);
    }
    return result.result.value;
  }

  await send("Runtime.enable");
  await send("Page.enable");
  return { send, evaluate, close: () => socket.close() };
}

// ---- the page-side driver ----------------------------------------------------
//
// Defined in the page rather than reached into from here: clicking a real button
// and waiting for the DOM to catch up is what a person does, and it needs no
// act() or fake timers.

const DRIVER = `
window.__g = {
  text: () => ((document.getElementById("root") || document.body || document.documentElement)?.textContent) || "",
  buttons: () => Array.from(document.querySelectorAll("button")),
  find: (name) => window.__g.buttons().find((b) => (b.textContent || "").includes(name)),
  async wait(fn, ms = 10000) {
    const started = Date.now();
    for (;;) {
      const value = fn();
      if (value) return value;
      if (Date.now() - started > ms) throw new Error("timed out waiting; screen was: " + window.__g.text().slice(0, 300));
      await new Promise((done) => setTimeout(done, 100));
    }
  },
  async press(name, ms = 10000) {
    const button = await window.__g.wait(() => {
      const found = window.__g.find(name);
      return found && !found.disabled ? found : null;
    }, ms);
    button.click();
    return true;
  },
  set(node, value) {
    const proto =
      node instanceof HTMLTextAreaElement
        ? HTMLTextAreaElement.prototype
        : node instanceof HTMLSelectElement
          ? HTMLSelectElement.prototype
          : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, "value").set.call(node, value);
    node.dispatchEvent(new Event(node instanceof HTMLSelectElement ? "change" : "input", { bubbles: true }));
  },
  async type(value) {
    const field =
      document.querySelector("textarea") ||
      Array.from(document.querySelectorAll("input")).find((i) => i.type !== "file");
    if (!field) throw new Error("no text field; screen was: " + window.__g.text().slice(0, 300));
    window.__g.set(field, value);
    await window.__g.press("Send");
    await new Promise((done) => setTimeout(done, 500));
    return true;
  },
  voices: () =>
    (window.speechSynthesis ? speechSynthesis.getVoices() : []).map((v) => ({ lang: v.lang, name: v.name })),
  /** What a brand-new frame can see — the page's own list can be stuck. */
  frameVoices: () =>
    new Promise((done) => {
      const f = document.createElement("iframe");
      f.style.display = "none";
      document.body.appendChild(f);
      const synth = f.contentWindow.speechSynthesis;
      const read = () => {
        const list = synth.getVoices().map((v) => ({ lang: v.lang, name: v.name }));
        f.remove();
        done(list);
      };
      if (synth.getVoices().length) return read();
      synth.addEventListener("voiceschanged", read);
      setTimeout(read, 3000);
    }),
  /**
   * Record every utterance Chrome is actually handed, in the page and in the
   * app's voice frames, with the events Chrome fires for it. "The screen does
   * not say no voice" is not proof of speech — this is.
   */
  recordSpeech() {
    window.__g.said = [];
    const patch = (view, where) => {
      const proto = view && view.SpeechSynthesis && view.SpeechSynthesis.prototype;
      if (!proto || proto.__gawahPatched) return;
      const original = proto.speak;
      proto.speak = function (u) {
        const entry = { where, text: u.text, voice: u.voice ? u.voice.lang + " " + u.voice.name : null, events: [] };
        window.__g.said.push(entry);
        u.addEventListener("start", () => entry.events.push("start"));
        u.addEventListener("end", () => entry.events.push("end"));
        u.addEventListener("error", (e) => entry.events.push("error:" + e.error));
        return original.call(this, u);
      };
      proto.__gawahPatched = true;
    };
    patch(window, "page");
    for (const f of document.querySelectorAll('iframe[title="voices"]')) patch(f.contentWindow, "frame");
    return true;
  },
  said: [],
  /** Does the page scroll sideways, and which tap targets are small? */
  layout() {
    const overflow = document.documentElement.scrollWidth - window.innerWidth;
    const small = Array.from(
      document.querySelectorAll("button, a[href], select, input:not([type=file]), textarea"),
    )
      .filter((n) => n.offsetParent !== null)
      .map((n) => {
        const r = n.getBoundingClientRect();
        const name = (n.textContent || n.getAttribute("aria-label") || n.getAttribute("placeholder") || n.tagName)
          .trim()
          .replace(/\\s+/g, " ")
          .slice(0, 28);
        return { what: n.tagName.toLowerCase() + ' "' + name + '"', h: Math.round(r.height) };
      })
      .filter((t) => t.h > 0 && t.h < 44);
    return { overflow, small };
  },
  /** Frames the app itself made to find voices the page could not see. */
  appFrames: () => document.querySelectorAll('iframe[title="voices"]').length,
  mic: { events: [], heard: null, error: null, started: false, ended: false },
  listen(lang) {
    const Ctor = window.SpeechRecognition || window.webkitSpeechRecognition;
    window.__g.mic = { events: [], heard: null, error: null, started: false, ended: false };
    if (!Ctor) { window.__g.mic.error = "no recogniser"; return false; }
    const r = new Ctor();
    r.lang = lang;
    r.continuous = true;
    r.interimResults = true;
    r.onstart = () => { window.__g.mic.started = true; };
    for (const name of ["audiostart", "soundstart", "speechstart", "speechend", "soundend", "audioend", "nomatch"]) {
      r.addEventListener(name, () => window.__g.mic.events.push(name));
    }
    r.onresult = (e) => {
      let text = "";
      for (let i = 0; i < e.results.length; i += 1) text += e.results[i][0].transcript;
      window.__g.mic.heard = text;
    };
    r.onerror = (e) => { window.__g.mic.error = e.error; };
    r.onend = () => { window.__g.mic.ended = true; };
    r.start();
    return true;
  },
};
true;
`;

// ---- optional: a WAV to feed Chrome as a microphone --------------------------

/**
 * Windows can synthesize English locally, which is enough to prove the audio
 * path. It cannot synthesize Hindi or Kannada unless those voices are
 * installed — and if they were, this check would not be needed.
 */
async function makeWav(directory) {
  if (process.platform !== "win32") return null;
  const file = join(directory, "spoken.wav");
  const script = [
    "Add-Type -AssemblyName System.Speech;",
    "$s = New-Object System.Speech.Synthesis.SpeechSynthesizer;",
    "$f = New-Object System.Speech.AudioFormat.SpeechAudioFormatInfo(16000,",
    "  [System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen,",
    "  [System.Speech.AudioFormat.AudioChannel]::Mono);",
    `$s.SetOutputToWaveFile('${file}', $f);`,
    "$s.Rate = -2;",
    "$s.Speak('Work starts tomorrow. Eight hundred rupees a day. Payment every Saturday.');",
    "$s.SetOutputToNull(); $s.Dispose();",
  ].join(" ");
  const done = await new Promise((resolve_) => {
    const child = spawn("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", script], {
      stdio: "ignore",
    });
    child.on("exit", (code) => resolve_(code === 0));
    child.on("error", () => resolve_(false));
  });
  return done && existsSync(file) ? file : null;
}

// ---- run ---------------------------------------------------------------------

if (APP_URL) {
  console.log(`testing the app served at ${APP_URL}`);
} else if (API) {
  console.log(`building a non-mock bundle for ${API} ...`);
  const built = await new Promise((done) => {
    const child = spawn(
      "npx",
      ["vite", "build", "--outDir", served, "--emptyOutDir", "--logLevel", "error"],
      {
        cwd: root,
        stdio: "inherit",
        shell: process.platform === "win32",
        env: { ...process.env, VITE_USE_MOCK: "false", VITE_API_BASE: "/api" },
      },
    );
    child.on("exit", (code) => done(code === 0));
    child.on("error", () => done(false));
  });
  if (!built) {
    console.error("The non-mock build failed.");
    process.exit(1);
  }
} else if (!existsSync(join(dist, "index.html"))) {
  console.error("No dist/ to serve. Run `npm run build` first.");
  process.exit(1);
}

const chromePath = CHROME_CANDIDATES.find((candidate) => existsSync(candidate));
if (!chromePath) {
  console.error(
    "Could not find Chrome. Set CHROME_PATH to it.\nLooked in:\n  " + CHROME_CANDIDATES.join("\n  "),
  );
  process.exit(1);
}

const server = APP_URL ? null : serveDist();
if (server) await new Promise((up) => server.listen(PORT, "127.0.0.1", up));
const origin = APP_URL ?? `http://127.0.0.1:${PORT}`;
// Against a deployment the deal is real, so the verify step reloads like a person would.
const live = Boolean(API || APP_URL);

const profile = await mkdtemp(join(tmpdir(), "gawah-chrome-"));
const wav = await makeWav(profile);

const chrome = spawn(
  chromePath,
  [
    "--remote-debugging-port=0",
    `--user-data-dir=${profile}`,
    "--no-first-run",
    "--no-default-browser-check",
    "--disable-sync",
    // Grant the mic without a prompt and feed it a file instead of a device.
    "--use-fake-ui-for-media-stream",
    "--use-fake-device-for-media-stream",
    ...(wav ? [`--use-file-for-fake-audio-capture=${wav}`] : []),
    "--autoplay-policy=no-user-gesture-required",
    "--window-size=420,900",
    origin,
  ],
  { stdio: "ignore" },
);

let page;
let second = null;
let secondProfile = null;
try {
  debugPort = await discoverPort(profile);
  const version = await devtools("/json/version");
  console.log(`\n${version.Browser}`);
  console.log(wav ? "microphone: a synthesized WAV" : "microphone: silent fake device");

  page = await attach(origin);
  // Into every document from now on, not just this one: the first load can
  // still be committing, and a navigation would otherwise take the driver with
  // it — the next call then finds window.__g undefined.
  await page.send("Page.addScriptToEvaluateOnNewDocument", { source: DRIVER });
  // Ask for voices the moment we can, the way a page opened while Chrome is
  // still starting does. That is what leaves a page stuck on the five
  // operating-system voices, and the app has to recover from it.
  const askedEarly = await page.evaluate(
    "window.speechSynthesis ? speechSynthesis.getVoices().length : -1",
  );
  await page.evaluate(DRIVER);
  await page.evaluate('window.__g.wait(() => window.__g.text().includes("Gawah"))');

  // ---- what this device can actually do ----
  console.log("\n— this device");
  // Chrome fills the voice list asynchronously, and useTTS settles at 2.5s and
  // then asks a fresh frame — let it.
  await page.evaluate("window.__g.wait(() => window.__g.voices().length > 0, 8000).then(() => true)");
  await new Promise((done) => setTimeout(done, 4500));
  const pageVoices = await page.evaluate("window.__g.voices()");
  const frameVoices = await page.evaluate("window.__g.frameVoices()");
  const voices = frameVoices.length > pageVoices.length ? frameVoices : pageVoices;
  const stuck = frameVoices.length > pageVoices.length;
  const appFrames = await page.evaluate("window.__g.appFrames()");
  console.log(
    `  page's own list: ${pageVoices.length} voices` +
      (stuck ? ` — STUCK; a fresh frame sees ${frameVoices.length}` : " — not stuck") +
      ` (asked at ${askedEarly} voices)`,
  );
  if (stuck) {
    expect("the app noticed and made a frame to find the rest", appFrames >= 1);
  }
  const forLang = (prefix) => voices.filter((v) => v.lang.toLowerCase().startsWith(prefix));
  const missing = [];
  for (const [lang, label] of [["hi", "Hindi"], ["kn", "Kannada"], ["en", "English"]]) {
    const found = forLang(lang);
    if (found.length === 0) missing.push(label);
    console.log(
      `  ${label.padEnd(8)} ${found.length ? found.map((v) => `${v.lang} ${v.name}`).join(", ") : "NO VOICE — the app will show big text instead"}`,
    );
  }
  // A language with no voice of its own is read by the Hindi voice when it is
  // in a Brahmic script (transliterate.ts); only the rest are shown as big text.
  const hindiHere = !missing.includes("Hindi");
  const borrowed = hindiHere ? missing.filter((l) => l === "Kannada") : [];
  const bigText = missing.filter((l) => !borrowed.includes(l));
  expect("the app loads in real Chrome", await page.evaluate('window.__g.text().includes("Gawah")'));
  expect(
    "a recogniser exists",
    await page.evaluate("Boolean(window.SpeechRecognition || window.webkitSpeechRecognition)"),
  );

  // ---- a whole deal, by typing, in a real browser ----
  // The rest runs at a phone's width, and every screen is measured on the way.
  await page.send("Emulation.setDeviceMetricsOverride", {
    width: 360,
    height: 740,
    deviceScaleFactor: 2,
    mobile: true,
  });
  const layouts = [];
  const layout = async (label) => {
    await new Promise((done) => setTimeout(done, 300));
    layouts.push({ label, ...(await page.evaluate("window.__g.layout()")) });
  };
  const screenText = () => page.evaluate("window.__g.text()");
  const waitFor = (expression, ms = 10000) =>
    page.evaluate(`window.__g.wait(() => ${expression}, ${ms}).then(() => true, () => false)`);

  console.log(
    APP_URL
      ? `\n— the Part 4 script, typed, in real Chrome, on ${APP_URL}`
      : API
        ? `\n— the Part 4 script, typed, in real Chrome, against ${API}`
        : "\n— the Part 4 script, typed, in real Chrome, on mocks",
  );
  await page.evaluate("window.__g.recordSpeech()");
  await layout("setup");
  await page.evaluate(`(async () => {
    const [nameA, nameB] = Array.from(document.querySelectorAll("input")).filter((i) => i.type !== "file");
    // By name: the header has its own picker for the interface language.
    const langA = document.querySelector('select[name="lang_a"]');
    const langB = document.querySelector('select[name="lang_b"]');
    window.__g.set(nameA, "Suresh");
    window.__g.set(nameB, "Raju");
    window.__g.set(langA, "hi");
    window.__g.set(langB, "kn");
    await window.__g.press("Start the deal");
    return true;
  })()`);

  await page.evaluate('window.__g.wait(() => window.__g.text().includes("Suresh"))');
  if (!missing.includes("Hindi")) {
    // A real voice takes seconds to read a question. What does the screen say
    // while it does?
    const midway = await page.evaluate(`window.__g.wait(
      () => window.__g.said.find((e) => e.events.includes("start") && !e.events.includes("end")),
      8000,
    ).then(() => window.__g.text(), () => null)`);
    expect(
      "while Chrome reads the question aloud, the screen does not claim there is no voice",
      midway !== null && !midway.includes("No voice for this language"),
      midway === null ? "nothing was spoken" : midway.slice(0, 300),
    );
  }
  await layout("consent");
  await page.evaluate('window.__g.type("haan")');
  await page.evaluate('window.__g.type("houdu")');
  await page.evaluate(
    'window.__g.type("Kal se kaam shuru, 800 rupaye roz, har shanivaar payment")',
  );
  // The terms table, not the screen: the hint under the mic itself says "800".
  // The terms table shows each term by its label and value: "Wage ₹800".
  expect("the rate reached the terms", /Wage\s*₹800/.test(await screenText()));
  await layout("a question");

  for (let i = 0; i < 6; i += 1) {
    const screen = await page.evaluate("window.__g.text()");
    if (!screen.includes("terms settled")) break;
    if (screen.includes("घंटे") || screen.includes("ಗಂಟೆ")) await page.evaluate('window.__g.type("8 ghante")');
    else if (screen.includes("खाना") || screen.includes("ಊಟ")) await page.evaluate('window.__g.type("haan khana milega")');
    else if (screen.includes("जुर्माना") || screen.includes("ದಂಡ")) await page.evaluate('window.__g.type("50 rupaye roz")');
    else await page.evaluate('window.__g.type("800 rupaye roz")');
  }

  await page.evaluate('window.__g.wait(() => window.__g.text().includes("Read back to Suresh"))');
  expect("the readback is reached", true);

  // The readback is where a missing voice shows itself. On a device with no
  // Hindi voice the app must say so rather than stand there silently.
  const readbackScreen = await page.evaluate(
    'window.__g.wait(() => window.__g.text()).then(() => window.__g.text())',
  );
  if (missing.includes("Hindi")) {
    expect(
      "with no Hindi voice, the readback asks a human to read it out",
      readbackScreen.includes("No voice for this language"),
      `screen was: ${readbackScreen.slice(0, 300)}`,
    );
  } else {
    // Wait for Chrome to start speaking *the readback* — matched on its text,
    // because the consent and question screens before it speak Hindi too, and
    // any of those would satisfy a looser check.
    const readbackText = await page.evaluate(`window.__g.wait(
      () => document.querySelector('p[lang="hi"]')?.textContent?.trim(),
      10000,
    ).then((t) => t, () => null)`);
    await page.evaluate(`window.__g.rb = ${JSON.stringify(readbackText ?? "")}`);
    // The app speaks a long readback a sentence at a time (Chrome's Google
    // voices stop on their own ~15 s into one utterance), so the readback is
    // the Hindi utterances that are pieces of it, in order.
    await page.evaluate(`window.__g.pieces = () => window.__g.said.filter((e) => {
      const t = (e.text || "").trim();
      return t && /^hi/i.test(e.voice || "") && window.__g.rb.includes(t);
    })`);
    const hindi = await page.evaluate(`window.__g.wait(
      () => window.__g.pieces().find((e) => e.events.includes("start")),
      15000,
    ).then((e) => e, () => null)`);
    expect("the readback text is on the screen", Boolean(readbackText));
    // Let the readback run its course before the harness moves on, so an
    // "interrupted" on it can only mean the app cut itself off.
    await page.evaluate(`window.__g.wait(
      () => {
        const p = window.__g.pieces();
        return p.map((e) => e.text.trim()).join(" ") === window.__g.rb &&
          p.every((e) => e.events.some((x) => x === "end" || x.startsWith("error")));
      },
      45000,
    ).then(() => true, () => false)`);
    const said = await page.evaluate("window.__g.said");
    const pieces = await page.evaluate("window.__g.pieces()");
    if (process.env.GAWAH_SHOW_SPEECH) console.log("       utterances:", JSON.stringify(said));
    expect(
      stuck
        ? "the page was stuck without Hindi, and Chrome still speaks the readback in Hindi"
        : "Chrome speaks the readback in Hindi",
      Boolean(hindi),
      `utterances: ${JSON.stringify(said)}`,
    );
    if (hindi) {
      const texts = pieces.map((e) => e.text.trim());
      console.log(`       spoken in ${hindi.voice}, from the ${hindi.where}, in ${pieces.length} piece(s)`);
      expect(
        "the readback is spoken once, not restarted",
        new Set(texts).size === texts.length,
        `pieces: ${JSON.stringify(texts)}`,
      );
      expect(
        "and every word of it is handed to Chrome, start to finish",
        texts.join(" ") === readbackText,
        `pieces: ${JSON.stringify(texts)}`,
      );
      const unfinished = pieces.filter((e) => !e.events.includes("end"));
      expect(
        "and Chrome reads every piece to the end",
        unfinished.length === 0,
        `events: ${JSON.stringify(pieces.map((e) => e.events))}`,
      );
      if (stuck) expect("and it came through the app's frame", hindi.where === "frame");
    }
    expect(
      "and the screen does not ask a human to read it out",
      !(await page.evaluate("window.__g.text()")).includes("No voice for this language"),
    );
  }

  await layout("readback");
  await page.evaluate('window.__g.press("Suresh has heard it")');
  await page.evaluate('window.__g.type("haan")');
  await page.evaluate('window.__g.wait(() => window.__g.text().includes("Read back to Raju"))');
  await page.evaluate('window.__g.press("Raju has heard it")');

  // Part 4, step 4: Raju says no, and corrects it in Kannada.
  await page.evaluate('window.__g.type("illa")');
  expect(
    "Raju's no opens a correction, not a seal",
    await waitFor('window.__g.text().includes("Raju said no")'),
  );
  expect("Raju is asked in Kannada", (await screenText()).includes("ಉದಾಹರಣೆ"));
  await layout("correction");
  await page.evaluate('window.__g.type("ಇಲ್ಲ, 900 ರೂಪಾಯಿ")');
  expect(
    "the corrected deal goes back to both of them",
    await waitFor('window.__g.text().includes("Read back to Suresh")'),
  );
  expect("at the corrected rate", /Wage\s*₹900/.test(await screenText()));
  await page.evaluate('window.__g.press("Suresh has heard it")');
  await page.evaluate('window.__g.type("haan")');
  await page.evaluate('window.__g.wait(() => window.__g.text().includes("Read back to Raju"))');
  await page.evaluate('window.__g.press("Raju has heard it")');
  await page.evaluate('window.__g.type("houdu")');

  await page.evaluate('window.__g.press("Seal the deal")');
  await page.evaluate('window.__g.wait(() => window.__g.text().includes("Sealed"), 15000)');
  expect("the deal seals", true);

  // A real browser paints when it paints; there is no act() to flush. Each of
  // these waits rather than sampling once, which is also the honest test — a
  // person would wait a moment too.
  const sealed = {
    qr: await page.evaluate(
      "window.__g.wait(() => document.querySelector('[data-qr] svg'), 8000).then(() => true, () => false)",
    ),
    download: await page.evaluate(
      'window.__g.wait(() => window.__g.find("Download receipt"), 8000).then(() => true, () => false)',
    ),
    whatsapp: await page.evaluate(
      `window.__g.wait(() => document.querySelector('a[href^="https://wa.me/"]'), 8000).then(() => true, () => false)`,
    ),
  };
  const sealedScreen = await page.evaluate("window.__g.text()");
  expect("the QR code is drawn", sealed.qr, `screen: ${sealedScreen.slice(0, 400)}`);
  expect("the receipt can be downloaded", sealed.download, `screen: ${sealedScreen.slice(0, 400)}`);
  expect("the WhatsApp link is there", sealed.whatsapp, `screen: ${sealedScreen.slice(0, 400)}`);
  await layout("sealed");

  const whatsapp = await page.evaluate(
    `decodeURIComponent((document.querySelector('a[href^="https://wa.me/"]')?.getAttribute("href") || "").replace("https://wa.me/?text=", ""))`,
  );
  expect("the WhatsApp message carries the corrected rate", whatsapp.includes("900"), whatsapp.slice(0, 200));

  // Part 4, step 5-6: download the real receipt, change it, and check it.
  const downloads = join(profile, "downloads");
  await mkdir(downloads, { recursive: true });
  await page.send("Page.setDownloadBehavior", { behavior: "allow", downloadPath: downloads });
  await page.evaluate('window.__g.press("Download receipt")');
  let receiptFile = null;
  for (let i = 0; i < 40 && !receiptFile; i += 1) {
    const names = (await readdir(downloads)).filter((name) => name.endsWith(".json"));
    if (names.length) receiptFile = join(downloads, names[0]);
    else await new Promise((done) => setTimeout(done, 250));
  }
  expect("the receipt really downloads", Boolean(receiptFile));
  const receipt = receiptFile ? JSON.parse(readFileSync(receiptFile, "utf8")) : null;
  expect(
    "and it is the sealed deal, at 900",
    receipt?.payload?.terms?.rate === 900 && /^[0-9a-f]{64}$/.test(receipt?.hash ?? ""),
    JSON.stringify(receipt?.payload?.terms ?? receipt).slice(0, 200),
  );

  if (receipt) {
    const tampered = join(downloads, "tampered.json");
    writeFileSync(
      tampered,
      JSON.stringify(
        { ...receipt, payload: { ...receipt.payload, terms: { ...receipt.payload.terms, rate: 800 } } },
        null,
        2,
      ),
    );
    await page.send("DOM.enable");
    const upload = async (file) => {
      if (live) {
        await page.send("Page.navigate", { url: `${origin}/verify` });
        await new Promise((done) => setTimeout(done, 1200));
        await page.evaluate(DRIVER);
      } else {
        // The mock store lives in this page's memory; a reload would forget the
        // deal. Move within the app, the way its own links do before a reload.
        await page.evaluate(
          'history.pushState({}, "", "/verify?x=" + Date.now()); dispatchEvent(new PopStateEvent("popstate")); true',
        );
        await new Promise((done) => setTimeout(done, 600));
      }
      await page.evaluate('window.__g.wait(() => window.__g.text().includes("Check a deal"))');
      const { result } = await page.send("Runtime.evaluate", {
        expression: "document.querySelector('input[type=file]')",
      });
      await page.send("DOM.setFileInputFiles", { files: [file], objectId: result.objectId });
    };

    // Untouched first: if the verifier did not know this deal, every receipt
    // would be "changed", and the tamper check below would pass for nothing.
    await upload(receiptFile);
    expect(
      "the untouched receipt verifies",
      await waitFor('window.__g.text().includes("Untouched")'),
      (await screenText()).slice(0, 300),
    );

    await upload(tampered);
    expect(
      "a receipt with the rate changed is caught",
      await waitFor('window.__g.text().includes("This has been changed")'),
      (await screenText()).slice(0, 300),
    );
    const caught = await screenText();
    expect(
      "and the change is named: rate, 800 against 900",
      /Wage|rate/.test(caught) && caught.includes("800") && caught.includes("900") && !caught.includes("No sealed deal"),
      caught.slice(0, 300),
    );
    await layout("verify, changed");
  }

  // ---- the microphone path ----
  console.log("\n— the microphone, in real Chrome");
  await page.evaluate('window.__g.listen("en-IN")');
  const mic = await page.evaluate(`(async () => {
    const started = Date.now();
    while (Date.now() - started < 20000) {
      const m = window.__g.mic;
      if (m.heard || m.error || m.ended) break;
      await new Promise((d) => setTimeout(d, 250));
    }
    return window.__g.mic;
  })()`);
  expect("the mic opens without a prompt", mic.started, JSON.stringify(mic));
  if (wav) {
    expect(
      "Chrome hears speech in the audio",
      mic.events.includes("speechstart"),
      `events: ${mic.events.join(", ") || "none"}`,
    );
  }
  if (mic.heard) {
    console.log(`  ok   the recogniser returned a transcript: ${JSON.stringify(mic.heard)}`);
  } else {
    console.log(
      `  --   no transcript (events: ${mic.events.join(", ") || "none"}, error: ${mic.error ?? "none"}).`,
    );
    console.log(
      "       Chrome's recogniser can hear audio and still return nothing — a fresh\n" +
        "       profile has no on-device model. The app must cope with that, which is\n" +
        "       what the `a session that returns nothing says so` smoke assertion covers.\n" +
        "       Whether Hindi and Kannada transcribe correctly needs a person: open\n" +
        "       /check in your own Chrome and speak.",
    );
  }

  // ---- the /check page itself ----
  console.log("\n— /check");
  await page.send("Page.navigate", { url: `${origin}/check` });
  await new Promise((done) => setTimeout(done, 1200));
  await page.evaluate(DRIVER);
  await page.evaluate('window.__g.wait(() => window.__g.text().includes("Device check"))');
  // Each language says "checking…" until the voice list settles (2.5 s, then a
  // fresh frame if one is missing). Read before that and the voice check below
  // compares this device with a page that has not decided yet.
  await page.evaluate(
    'window.__g.wait(() => !window.__g.text().includes("checking…"), 10000).then(() => true, () => false)',
  );
  const checkScreen = await page.evaluate("window.__g.text()");
  await layout("/check");
  expect("/check loads", checkScreen.includes("Device check"));
  expect("/check reports the browser", checkScreen.includes("Can listen"));
  expect(
    "/check agrees with this device about voices",
    // The per-language marker, not "no voice": the page's own explanation says that too.
    bigText.length === 0
      ? !checkScreen.includes("no voice — big text")
      : checkScreen.includes("no voice — big text"),
    `big text here: ${bigText.join(", ") || "none"}`,
  );
  expect(
    "/check says which languages the Hindi voice reads for them",
    // The per-language marker; the copyable report says "read by the Hindi voice: none".
    borrowed.length === 0
      ? !/read by the Hindi voice(?!:)/.test(checkScreen)
      : /read by the Hindi voice(?!:)/.test(checkScreen),
    `read by the Hindi voice here: ${borrowed.join(", ") || "none"}`,
  );

  // ---- no speech recognition at all (Part 4, step 7: Firefox) ----
  // No Firefox on this machine. What Firefox lacks is SpeechRecognition, so
  // this removes it before the app loads, in real Chrome. It proves the app's
  // side of that path, not Firefox's layout or audio.
  console.log("\n— a browser with no speech recognition (Firefox's case), in real Chrome");
  await page.send("Page.addScriptToEvaluateOnNewDocument", {
    source: "delete window.SpeechRecognition; delete window.webkitSpeechRecognition;",
  });
  await page.evaluate("sessionStorage.clear(); true");
  await page.send("Page.navigate", { url: `${origin}/` });
  await new Promise((done) => setTimeout(done, 1500));
  await page.evaluate(DRIVER);
  await page.evaluate('window.__g.wait(() => window.__g.text().includes("Start the deal"))');
  expect(
    "there really is no recogniser",
    await page.evaluate("!(window.SpeechRecognition || window.webkitSpeechRecognition)"),
  );
  expect("the person is told to type", (await screenText()).includes("cannot listen"));
  await page.evaluate(`(async () => {
    const [nameA, nameB] = Array.from(document.querySelectorAll("input")).filter((i) => i.type !== "file");
    window.__g.set(nameA, "Suresh");
    window.__g.set(nameB, "Raju");
    await window.__g.press("Start the deal");
    return true;
  })()`);
  await page.evaluate('window.__g.wait(() => window.__g.text().includes("Suresh"))');
  await page.evaluate('window.__g.type("haan")');
  expect("and typing moves the deal on", await waitFor('window.__g.text().includes("Raju,")'));
  await layout("no recogniser");

  // ---- the microphone blocked (Part 4, step 7) ----
  // Its own browser: the one above is launched to accept the mic without a
  // prompt, and a permission set over the protocol does not override that
  // (measured: getUserMedia and the permission query both still said granted).
  // --deny-permission-prompts refuses it the way a person tapping Block does.
  console.log("\n— the microphone blocked, in real Chrome");
  {
    const blockedProfile = await mkdtemp(join(tmpdir(), "gawah-chrome-blocked-"));
    second = spawn(
      chromePath,
      [
        "--remote-debugging-port=0",
        `--user-data-dir=${blockedProfile}`,
        "--no-first-run",
        "--no-default-browser-check",
        "--disable-sync",
        "--deny-permission-prompts",
        "--use-fake-device-for-media-stream",
        "--autoplay-policy=no-user-gesture-required",
        "--window-size=420,900",
        origin,
      ],
      { stdio: "ignore" },
    );
    secondProfile = blockedProfile;
    debugPort = await discoverPort(blockedProfile);
    const blocked = await attach(origin);
    await blocked.send("Page.addScriptToEvaluateOnNewDocument", { source: DRIVER });
    try {
      // Attached while its first page may still be loading: a navigation then
      // wipes whatever was injected, so retry until the page has settled.
      let ready = false;
      for (let i = 0; i < 20 && !ready; i += 1) {
        try {
          await blocked.evaluate(DRIVER);
          await blocked.evaluate('window.__g.wait(() => window.__g.text().includes("Start the deal"), 3000)');
          ready = true;
        } catch {
          await new Promise((done) => setTimeout(done, 500));
        }
      }
      expect("the second browser loads the app", ready);
      const permission = await blocked.evaluate(
        "navigator.mediaDevices.getUserMedia({ audio: true }).then(() => 'granted', (e) => e.name)",
      );
      expect("this browser really refuses the microphone", permission !== "granted", `getUserMedia: ${permission}`);
      await blocked.evaluate(`(async () => {
        const [nameA, nameB] = Array.from(document.querySelectorAll("input")).filter((i) => i.type !== "file");
        window.__g.set(nameA, "Suresh");
        window.__g.set(nameB, "Raju");
        await window.__g.press("Start the deal");
        return true;
      })()`);
      const told = await blocked.evaluate(
        'window.__g.wait(() => window.__g.text().includes("microphone is blocked"), 20000).then(() => true, () => false)',
      );
      expect(
        "the person is told the microphone is blocked",
        told,
        (await blocked.evaluate("window.__g.text()")).slice(0, 300),
      );
      await blocked.evaluate('window.__g.type("haan")');
      expect(
        "and typing still moves the deal on",
        await blocked.evaluate(
          'window.__g.wait(() => window.__g.text().includes("Raju,"), 10000).then(() => true, () => false)',
        ),
      );
    } finally {
      blocked.close();
    }
  }

  console.log("\n— at a phone's width (360 px), every screen above");
  const wide = layouts.filter((l) => l.overflow > 0);
  expect(
    "no screen scrolls sideways",
    wide.length === 0,
    wide.map((l) => `${l.label}: ${l.overflow}px too wide`).join("; "),
  );
  const short = [...new Set(layouts.flatMap((l) => l.small.map((t) => `${l.label}: ${t.what} ${t.h}px`)))];
  expect("every tap target is at least 44 px tall", short.length === 0, short.join("; "));

  if (borrowed.length) {
    console.log(
      `\nAnswer for the group chat: this machine has no ${borrowed.join(" or ")} voice of its own, so\n` +
        "the Hindi voice reads it out (converted to Devanagari): understandable, with a Hindi accent.\n" +
        "Microsoft Edge has real voices for 10 of the 11 languages.",
    );
  }
  if (bigText.length) {
    console.log(
      `\nAnswer for the group chat: this machine has no ${bigText.join(" or ")} voice, so those\n` +
        "languages read back as big text, not speech. That is a working path — but demo it\n" +
        "knowing that, or install the voices first.",
    );
  }
} finally {
  // Order matters, and so does swallowing errors here. Killing Chrome while a
  // CDP write is still in flight surfaces as an undici error and, on Windows, a
  // libuv assertion — which exits non-zero and reads exactly like a failed
  // check. Detach first, let the socket finish closing, and only then kill.
  try {
    page?.close();
  } catch {
    /* already gone */
  }
  await new Promise((done) => setTimeout(done, 250));
  try {
    chrome.kill();
  } catch {
    /* already gone */
  }
  try {
    second?.kill();
  } catch {
    /* already gone */
  }
  if (secondProfile) await rm(secondProfile, { recursive: true, force: true }).catch(() => {});
  server?.close();
  await rm(profile, { recursive: true, force: true }).catch(() => {});
}

console.log(failures === 0 ? "\nchrome: ok" : `\nchrome: ${failures} failed`);
process.exit(failures === 0 ? 0 : 1);
