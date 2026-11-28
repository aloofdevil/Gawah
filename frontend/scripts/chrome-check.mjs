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
import { createReadStream, existsSync, readFileSync } from "node:fs";
import { mkdtemp, rm, stat } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { dirname, extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "..");
const dist = join(root, "dist");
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

function serveDist() {
  return createServer(async (request, response) => {
    const path = decodeURIComponent(new URL(request.url, "http://x").pathname);
    let file = join(dist, path === "/" ? "index.html" : path.replace(/^\/+/, ""));
    try {
      if (!(await stat(file)).isFile()) throw new Error("not a file");
    } catch {
      file = join(dist, "index.html"); // client-side routes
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
    const result = await send("Runtime.evaluate", {
      expression,
      returnByValue: true,
      awaitPromise: true,
    });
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
  text: () => (document.getElementById("root") || document.body).textContent || "",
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

if (!existsSync(join(dist, "index.html"))) {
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

const server = serveDist();
await new Promise((up) => server.listen(PORT, "127.0.0.1", up));
const origin = `http://127.0.0.1:${PORT}`;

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
try {
  debugPort = await discoverPort(profile);
  const version = await devtools("/json/version");
  console.log(`\n${version.Browser}`);
  console.log(wav ? "microphone: a synthesized WAV" : "microphone: silent fake device");

  page = await attach(origin);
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
  expect("the app loads in real Chrome", await page.evaluate('window.__g.text().includes("Gawah")'));
  expect(
    "a recogniser exists",
    await page.evaluate("Boolean(window.SpeechRecognition || window.webkitSpeechRecognition)"),
  );

  // ---- a whole deal, by typing, in a real browser ----
  console.log("\n— a whole deal, typed, in real Chrome");
  await page.evaluate("window.__g.recordSpeech()");
  await page.evaluate(`(async () => {
    const [nameA, nameB] = Array.from(document.querySelectorAll("input")).filter((i) => i.type !== "file");
    const [langA, langB] = Array.from(document.querySelectorAll("select"));
    window.__g.set(nameA, "Suresh");
    window.__g.set(nameB, "Raju");
    window.__g.set(langA, "hi");
    window.__g.set(langB, "kn");
    await window.__g.press("Start the deal");
    return true;
  })()`);

  await page.evaluate('window.__g.wait(() => window.__g.text().includes("Suresh"))');
  await page.evaluate('window.__g.type("haan")');
  await page.evaluate('window.__g.type("houdu")');
  await page.evaluate(
    'window.__g.type("Kal se kaam shuru, 800 rupaye roz, har shanivaar payment")',
  );
  expect("the rate reached the screen", (await page.evaluate("window.__g.text()")).includes("800"));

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
    const hindi = await page.evaluate(`window.__g.wait(
      () => window.__g.said.find((e) =>
        (e.text || "").trim() === window.__g.rb && /^hi/i.test(e.voice || "") && e.events.includes("start")),
      15000,
    ).then((e) => e, () => null)`);
    expect("the readback text is on the screen", Boolean(readbackText));
    // Let the readback run its course before the harness moves on, so an
    // "interrupted" on it can only mean the app cut itself off.
    await page.evaluate(`window.__g.wait(
      () => window.__g.said.filter((e) => (e.text || "").trim() === window.__g.rb)
        .every((e) => e.events.some((x) => x === "end" || x.startsWith("error"))),
      30000,
    ).then(() => true, () => false)`);
    const said = await page.evaluate("window.__g.said");
    if (process.env.GAWAH_SHOW_SPEECH) console.log("       utterances:", JSON.stringify(said));
    expect(
      stuck
        ? "the page was stuck without Hindi, and Chrome still speaks the readback in Hindi"
        : "Chrome speaks the readback in Hindi",
      Boolean(hindi),
      `utterances: ${JSON.stringify(said)}`,
    );
    if (hindi) {
      const runs = said.filter((e) => e.text === hindi.text);
      console.log(`       spoken in ${hindi.voice}, from the ${hindi.where}`);
      expect("the readback is spoken once, not restarted", runs.length === 1, `${runs.length} runs`);
      // `hindi` was captured when it started; read its events again now.
      const finalEvents = runs.at(-1)?.events ?? [];
      expect(
        "and Chrome reads it to the end",
        finalEvents.includes("end"),
        `events: ${finalEvents.join(", ")}`,
      );
      if (stuck) expect("and it came through the app's frame", hindi.where === "frame");
    }
    expect(
      "and the screen does not ask a human to read it out",
      !(await page.evaluate("window.__g.text()")).includes("No voice for this language"),
    );
  }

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
      "window.__g.wait(() => document.querySelector('svg'), 8000).then(() => true, () => false)",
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
  const checkScreen = await page.evaluate("window.__g.text()");
  expect("/check loads", checkScreen.includes("Device check"));
  expect("/check reports the browser", checkScreen.includes("Can listen"));
  expect(
    "/check agrees with this device about voices",
    missing.length === 0
      ? !checkScreen.includes("no voice")
      : checkScreen.includes("no voice"),
    `missing here: ${missing.join(", ") || "none"}`,
  );

  if (missing.length) {
    console.log(
      `\nAnswer for the group chat: this machine has no ${missing.join(" or ")} voice, so those\n` +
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
  server.close();
  await rm(profile, { recursive: true, force: true }).catch(() => {});
}

console.log(failures === 0 ? "\nchrome: ok" : `\nchrome: ${failures} failed`);
process.exit(failures === 0 ? 0 : 1);
