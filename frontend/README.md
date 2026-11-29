# Gawah — frontend

React 18 + Vite + TypeScript + Tailwind. Owned by P1.

In production the whole thing is static: FastAPI serves this build at `/` and the
API at `/api/*` on port 8000. In development Vite runs on 5173 and proxies
`/api` to 8000.

## Languages and scenarios

- Interface strings: `src/i18n/locales/<lang>.ts` (English is the source; others fall
  back to it key by key). `t()` is the interface language picked in the header;
  `say(lang, …)` is what a party hears in *their* language.
- Scenarios, terms, questions and answer buttons come from the backend
  (`GET /api/scenarios?lang=`, `next_question.options`), never from this code.
- Mock mode reads `src/contract/catalogue.json`, a snapshot exported by
  `backend/scripts/export_catalogue.py`, loaded lazily so production never ships it.
  In mock mode only construction understands a free sentence; other scenarios ask
  every term (the real backend parses them all).

## Running it

```bash
npm install
npm run dev          # http://localhost:5173, mock backend, no keys, no Python
```

It starts on **mock data**, so the entire deal — consent, questions, readback,
correction, seal, verify — works with no backend running at all.

Against a real backend:

```bash
VITE_USE_MOCK=false npm run dev                 # /api proxied to localhost:8000
npm run stub                                    # or: a stub backend on 8787
VITE_USE_MOCK=false VITE_API_BASE=http://127.0.0.1:8787/api npm run dev
```

`npm run stub` serves the Part 2.5 contract over real HTTP, backed by the same
mock logic. It is for frontend work before the backend is up, and for checking
that a disagreement is the backend's and not ours.

To run the checks against a real backend instead of the stub:

```bash
GAWAH_API_BASE=http://127.0.0.1:8000/api npm run smoke
```

## Checks

| Command | What it proves |
| --- | --- |
| `npm run build` | Types compile and the bundle builds |
| `npm run lint` | ESLint is clean |
| `npm run check:mocks` | The nine Part 4 sentences give the right terms, and the backend's refusals are refused |
| `npm run check:parity` | The mock extractor agrees with the real backend, in the scripts Chrome actually returns |
| `npm run smoke` | The app completes a whole deal, ten ways |
| `npm run chrome:check` | The plan's **Part 4 script in real Chrome**, at phone width, and what this device's voices actually are |
| `npm run phone` | Serves the build to a phone over LAN HTTPS, or over USB with no certificate |

`npm run smoke` mounts the real app in jsdom and walks a full deal — setup, both
consents, the spoken sentence, every gap question, readback to each party, a
**no** from Raju, the correction to 900, both confirmations, the seal — three
times over:

1. **by typing, with no speech API at all** — the Firefox and blocked-mic path
2. **by speaking, over HTTP against the stub** — exercises `useSTT`, `useTTS`
   and every URL, body and status code in `api.ts`
3. **refusing consent** — a "no" must stop the deal and keep nothing
4. **reloading mid-deal** — `/?deal=…` resumes at the right step, from four
   different points in the flow
5. **losing a race** — the deal is stopped or sealed from another device while
   this screen is open; the 409 must move the screen, not show a dead end
6. **scanning the QR** — `/verify?id=…` pulls the receipt and checks the seal
7. **the device check page** — `/check` must report what actually came back, not
   what we hoped would
8. **a voice that arrives after we gave up on it** — Chrome's remote voices can
   land after we have already concluded a language has none; the next thing we
   speak must still use them
9. **a page stuck on the voices it saw at startup** — what real Chrome does to a
   page opened while it is starting: no Hindi in the page, Hindi in any frame
   made later. The app must find it and speak through the frame
10. **a server that can transcribe** — with a Sarvam key, the recording goes to
    `/api/stt` and its text wins; a session Chrome gave up on is rescued; a
    failing server falls back to what Chrome heard

What none of it proves: that Chrome's recogniser really hears Hindi and Kannada,
and that a device has a Kannada voice. **Those need a person, in Chrome, with a
microphone** — which is what `/check` is for.

## In real Chrome, not jsdom

```bash
npm run build && npm run chrome:check                                   # on mocks
GAWAH_API_BASE=http://127.0.0.1:8000/api npm run chrome:check           # against a real backend
```

With `GAWAH_API_BASE` it builds a non-mock bundle into `.dist-live/`
(gitignored) and proxies `/api` to that backend through its own origin, so the
whole run below happens against the real server. With `GAWAH_APP_URL` it builds
and serves nothing: Chrome opens that URL — `http://127.0.0.1:8000` for the
Docker container, or the live link — so what is tested is exactly the frontend
that deployment serves:

```bash
GAWAH_APP_URL=https://<your-service>.onrender.com npm run chrome:check
```

It runs the plan's Part 4 script, typed, at a phone's width (360 px):

1. Suresh (hi) and Raju (kn) consent; Suresh says sentence #1; the hours, food
   and late-payment questions are answered
2. readback to Suresh in Hindi — *spoken*, checked against what Chrome is
   really handed
3. Raju says ಇಲ್ಲ and corrects it to `ಇಲ್ಲ, 900 ರೂಪಾಯಿ`, asked and heard in
   Kannada; the corrected deal goes back to both of them
4. seal; QR; the WhatsApp message carries 900
5. the receipt really downloads; the untouched file verifies ✅; with the rate
   edited to 800, `/verify` shows ❌ naming rate, 800 against 900
6. step 7: no speech recognition at all (Firefox's case — there is no Firefox
   here, so it is removed from real Chrome before the app loads) and the
   microphone refused, in a second browser started with
   `--deny-permission-prompts`: the person is told, and typing carries on
7. every screen above: nothing scrolls sideways, and every tap target is at
   least 44 px tall

Everything above runs in jsdom with a fake recogniser and a made-up voice list.
jsdom is not Chrome, and a made-up voice list cannot tell you whether this
laptop has a Kannada voice — which decides what the demo looks like. This drives
real Chrome over the DevTools protocol (using Node's built-in WebSocket, so no
dependency), walks a whole deal by typing, and reports the device's actual
voices — both the page's own list and what a fresh frame sees, because a page
opened while Chrome starts can be stuck without Chrome's own voices. It asks for
voices the instant it attaches, which reproduces that, and it records every
utterance Chrome is really handed: the readback must be *spoken* in Hindi, once,
start to end, not merely free of a "no voice" message. On Windows it also synthesizes an English WAV and feeds it to Chrome as
a fake microphone, which proves the audio path: the mic opens and Chrome hears
speech in it.

It stops short of judging whether Hindi is transcribed *correctly*. That needs
Hindi audio, and Chrome's own Hindi voice cannot be captured back into Chrome's
own microphone. That measurement is a person at `/check`, and nothing else.

It launches Chrome with `--remote-debugging-port=0` and reads the port Chrome
chose out of `DevToolsActivePort` in the profile directory it just made. Never
give it a fixed port: whatever is already listening there answers, and the
harness would then report another browser's voices as this machine's. It did,
once. See `docs/P1_FINDINGS.md`.

## On a phone, without waiting for a deployment

```bash
npm run build && npm run phone
```

Prints an `https://<this-machine>:5174` URL to open on a phone on the same
Wi-Fi. HTTPS because a microphone needs a secure context and `http://192.168.…`
is not one; the certificate is self-signed, so accept the warning once. Against
the real backend:

```bash
VITE_USE_MOCK=false npm run build
GAWAH_API_BASE=http://127.0.0.1:8000/api npm run phone
```

`/api` is proxied through the same HTTPS origin, so nothing is blocked as mixed
content. Layout at real phone size, touch targets, typing a whole deal and
scanning the QR with a second phone all work this way.

The microphone may not, if the browser refuses it on an untrusted certificate.
There is a way round that needs no certificate at all, and no deployment: the
script also serves the app over plain HTTP on the next port up, on loopback only.
Plug the phone in over USB, turn on USB debugging, open `chrome://inspect` on
this machine, add a port-forwarding rule for that port, and open
`http://localhost:<port>` on the phone. localhost is a secure context every
browser trusts. `npm run phone` prints the four steps.

## `/check` — before the demo

Open `/check` in the browser you plan to demo with. It reports whether this
browser can listen, which of the three languages have a voice installed, and
then — the part that matters — what the recogniser actually heard and which terms
the extractor pulled out of it. It posts through the real API, so it tests the
whole chain and not just the microphone, and **Copy report** gives you something
to paste into the group chat.

It exists because Chrome's recogniser returns the speaker's own script: hi-IN
gives Devanagari, kn-IN gives Kannada, and spoken numbers often arrive as native
digits (`२००`). A transcript we cannot extract from is not a transcription
problem, it is a broken deal, so it is worth knowing which languages work on the
actual device half an hour before the demo rather than during it.

`npm run check:parity` is the automated half of the same worry: it holds the mock
extractor to what the real backend answered, case by case, in those scripts. See
`docs/P1_FINDINGS.md` for what that turned up.

## Layout

```
src/
├─ types.ts         the Deal object and every API shape (contract 2.4, 2.5)
├─ api.ts           one function per endpoint; mocks unless VITE_USE_MOCK=false
├─ mocks.ts         a stateful mock backend: extractor, templates, seal, verify
├─ flow.ts          the state machine — what comes after what, in one place
├─ prompts.ts       the app's own spoken lines (consent, unclear, correction)
├─ contract/        generated copies of /contract — see below
├─ hooks/           useSTT (Chrome speech) · useTTS (voice/Sarvam) · useRecorder
├─ components/      VoiceStep · MicButton · TranscriptBox · TypeInstead ·
│                   YesNoButtons · ProviderBanner · Progress · Spinner · Toast
└─ screens/         Setup Consent Speak Clarify Readback Confirm Correction
                    Sealed Verify Check
```

### Two rules this code keeps

**The app never writes what people agree to.** Questions and readbacks come from
the backend's `templates.py`; `prompts.ts` only holds the app's own lines
(consent, "please say haan or nahi", the correction prompt). Nothing is
translated at runtime and nothing is generated.

**No voice step may dead-end.** Every one of them shows a text field as well as
the mic, and `smoke` proves the whole deal can be done without speech at all.

### `src/contract/`

Generated copies of the fixtures in `/contract`, which P1 owns and which P2 and
P3 test against. `npm run dev` and `npm run build` re-sync them first, so edit
the originals in `/contract` — never these. They are committed so the frontend
builds from `frontend/` alone, which is what P3's Docker stage copies.
