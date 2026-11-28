# Gawah — frontend

React 18 + Vite + TypeScript + Tailwind. Owned by P1.

In production the whole thing is static: FastAPI serves this build at `/` and the
API at `/api/*` on port 8000. In development Vite runs on 5173 and proxies
`/api` to 8000.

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
| `npm run check:mocks` | All nine Part 4 test sentences give the right terms |
| `npm run smoke` | The app completes a whole deal three different ways |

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

What none of it proves: that Chrome's recogniser really hears Hindi and Kannada,
and that a device has a Kannada voice. **Those need a person, in Chrome, with a
microphone.**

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
                    Sealed Verify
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
