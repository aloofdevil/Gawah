# Gawah

**A witness for spoken agreements.** Two people agree on something out loud, each in
their own language: a day's wage, a crop sale, a hotel room, how to take a medicine.
Gawah writes down the terms, asks about anything left out, reads the whole agreement
back to each person in their own language, and seals it once both say "yes". Anyone
holding the receipt can check later whether it was changed.

- 10 kinds of agreement (scenarios), from construction work to injury support
- 11 languages: English, Hindi, Kannada, Tamil, Telugu, Malayalam, Marathi, Bengali,
  Gujarati, Punjabi and Urdu (right-to-left)
- Works with **no API keys**; keys only improve speech and understanding
- Tamper-evident: SHA-256 seal; the verify page names every changed field

## Contents

[Problem](#the-problem) · [Objectives](#objectives) · [Features](#key-features) ·
[Languages](#supported-languages) · [Scenarios](#available-scenarios) ·
[How it works](#how-a-deal-works) · [Architecture](#architecture) · [Stack](#technology-stack) ·
[Layout](#project-structure) · [Quick start](#quick-start-docker) ·
[Local development](#local-development) · [Configuration](#configuration-and-api-keys) ·
[Tests](#tests-and-checks) · [Add a language](#adding-a-language) ·
[Add a scenario](#adding-a-scenario) · [API](#api) · [Security](#security) ·
[Limitations](#known-limitations) · [Roadmap](#future-enhancements) ·
[Contributing](#contributing) · [License](#license)

## The problem

Across India, millions of agreements are made by word of mouth between people who do
not share a language: a contractor and a migrant worker, a trader and a farmer, a
household and a domestic worker. When there is a dispute later (unpaid wages, a lower
price at delivery, a promised day off), there is no record, and the weaker party
usually loses. Written contracts do not help someone who cannot read the language they
are written in, and a translation app's free-form output is not something either side
can safely agree to.

## Objectives

1. Let two people agree **by voice, each in their own language**, on a phone.
2. Capture every term that matters, **asking only for what is missing**.
3. Make sure **both people hear exactly the same agreement** before they agree to it.
4. Produce a record that **cannot be quietly changed** and can be checked by anyone.
5. Run **keyless**, so it works for anyone who clones it, and never depend on an AI
   for anything a person hears or agrees to.

## Key features

- **Scenario menu**: pick the kind of agreement; Gawah shows up front what it will record.
- **One sentence first, then only the gaps**: party A says the whole deal in one go;
  Gawah extracts every term it can and asks only about what is missing.
- **Related questions asked together**: amount and "per day/week/month" are one question.
- **Tap-to-answer buttons** for yes/no, days and fixed options, in the speaker's language.
- **Readback in each person's language**, from fixed templates; nothing is machine-translated.
- **Consent first, confirmation last**: both say yes before anything is recorded, and
  both confirm the final version. A "no" lets that person correct one term; then both
  hear the whole agreement again.
- **Seal and verify**: SHA-256 over terms, transcripts, audio hashes and timestamps; the
  receipt goes on WhatsApp, as a QR code and as a downloadable file.
- **Interface language picker** in the header (independent of each party's language).
- **Typing works everywhere**: every voice step has a text box; Firefox and a blocked
  microphone still complete a deal.
- **Responsive**: sidebar menu on desktop, scrolling chips on phones; 44 px tap targets.

## Supported languages

| Code | Language | Script | Speech locale | Sarvam voice |
|---|---|---|---|---|
| en | English | Latin | en-IN | yes |
| hi | Hindi | Devanagari | hi-IN | yes |
| kn | Kannada | Kannada | kn-IN | yes |
| ta | Tamil | Tamil | ta-IN | yes |
| te | Telugu | Telugu | te-IN | yes |
| ml | Malayalam | Malayalam | ml-IN | yes |
| mr | Marathi | Devanagari | mr-IN | yes |
| bn | Bengali | Bengali | bn-IN | yes |
| gu | Gujarati | Gujarati | gu-IN | yes |
| pa | Punjabi | Gurmukhi | pa-IN | yes |
| ur | Urdu | Nastaliq (RTL) | ur-IN | no: browser voice only |

Each party picks their own language, so a deal can be Tamil ↔ Urdu or Hindi ↔ Kannada.
The construction texts in Hindi, Kannada and English were checked by native speakers
during the hackathon. **Everything else (the newer scenarios and all eight new languages)
was written for this release and still needs a native speaker's review** before real
use (see [Known limitations](#known-limitations)).

## Available scenarios

| Icon | Scenario | Party A (says the terms) | Party B | What gets recorded |
|---|---|---|---|---|
| 🏗️ | Construction work (`wage`) | Employer | Worker | wage, per day/week/month, pay day, hours, food, late-payment penalty, start |
| 🌾 | Crop sale (`farm`) | Trader | Farmer | price per quintal, quintals, who pays transport, paid within N days, delivery |
| 🏠 | Household work (`domestic`) | Household | Worker | monthly salary, hours, weekly day off, paid leave days, pay date, start |
| 🚚 | Goods transport (`transport`) | Customer | Transporter | fare, advance, loading included, waiting charge/hour, delivery |
| 🩺 | Medicine instructions (`clinic`) | Doctor or nurse | Patient | times a day, tablets each time, before/after food, days, next check-up |
| 🏨 | Room booking (`hotel`) | Hotel staff | Guest | rate per night, nights, guests, breakfast, advance, check-in |
| 🛍️ | Shop order (`shop`) | Shopkeeper | Customer | total price, quantity, advance, delivery, warranty months |
| 📚 | Tuition (`tuition`) | Teacher | Parent or student | monthly fee, classes a week, hours per class, fee date, start |
| 🏭 | Factory shift (`factory`) | Supervisor | Worker | wage, per day/week/month, shift hours, overtime/hour, safety gear, pay day, start |
| 🚑 | Injury support (`injury`) | Employer | Worker | employer pays treatment, paid rest days, compensation |

Every answer is a number, yes/no, a day or a fixed option, so no free text ever has to
cross languages. Each scenario has an example opening sentence in every language; the
tests check that each one is understood in full.

"Emergency assistance" is covered by **Injury support**: after an accident at work,
the urgent things to agree on are who pays for treatment, paid rest and compensation.
Medicine instructions is a record of what was said; it is not medical advice.

## How a deal works

```
choose scenario → names + languages → consent (A, then B, each in their language)
→ A says the deal in one sentence → Gawah asks only what is missing (A's language)
→ readback to A → A confirms → readback to B → B confirms
   (a "no" → that person corrects one term → both hear it again)
→ seal (SHA-256) → WhatsApp summary · QR · receipt file → /verify names any change
```

Example (Room booking, English): *"1500 rupees a night, 3 nights, 2 guests, breakfast
included"* fills four terms at once; Gawah then asks only *"How much is paid in
advance?"* and *"When is check-in?"*, each with buttons for the fixed answers.

## Architecture

```
Browser (React)                         FastAPI (one process)                    optional upstreams
─────────────────────────────           ───────────────────────────────────      ───────────────────
Scenario menu ── GET /api/scenarios ──▶ scenarios.py (registry, Terms models)
Setup ─────────── POST /api/deals ────▶ models.py ── store.py (SQLite)
Voice steps:                            routes_deal.py
  Chrome Web Speech (STT/TTS)             ├ extract/base.py ─ rules.py (keyless) ─┐
  or ─ POST /api/stt, /api/tts ───────▶   │                  llm.py ─────────────┼─▶ Gemini (optional)
                                          ├ gaps.py (next question, groups, buttons)
                                          ├ templates.py (every spoken sentence) ◀─ i18n/<lang>.py
                                          └ confirm.py (yes / no / unclear)
Sealed / Verify ─ /seal /receipt /verify ▶ seal.py (canonical JSON, SHA-256, diff)
                                        voice/sarvam.py ───────────────────────────▶ Sarvam AI (optional)
```

Design rules (unchanged from the original build plan):

1. **The AI never writes what people hear.** Questions and readbacks come only from
   `templates.py` and the language packs. Gemini, when enabled, only *reads* terms out of
   what was said; its output is validated and can never overwrite a term outside a
   correction.
2. **Nothing is guessed.** A term that was not clearly heard stays empty and is asked.
3. **Keyless mode is complete**: browser speech plus the rule-based extractor.
4. **Data, not code**: scenarios are field lists in `scenarios.py`; languages are one file
   each in `app/i18n/`. The frontend reads both through the API, so adding a scenario
   needs no frontend change.
5. **Backward compatible**: construction keeps the id `wage` and its original Terms model,
   so the contract fixtures and every receipt sealed before scenarios existed still verify.

## Technology stack

| Part | Technology |
|---|---|
| Frontend | React 18, TypeScript, Vite, Tailwind CSS, react-router, qrcode.react |
| Backend | Python 3.11, FastAPI, Pydantic v2, SQLite, slowapi (rate limits), httpx |
| Speech | Chrome Web Speech API (default), Sarvam AI STT/TTS (optional) |
| Understanding | Rule-based multilingual extractor (default), Google Gemini (optional) |
| Packaging | One Docker image (Node builds the frontend; Python serves it and the API) |
| Hosting | Render blueprint (`render.yaml`) |

## Project structure

```
├─ Dockerfile, docker-compose.yml, render.yaml, .env.example
├─ contract/                 shared JSON fixtures (deal at each step, receipts, catalogue.json)
├─ backend/
│  ├─ app/
│  │  ├─ main.py             app, /api/health, /api/config, error shape, SPA fallback
│  │  ├─ config.py           keys, speech locales, rate limiter
│  │  ├─ models.py           Deal, Party, TermsBase, construction Terms
│  │  ├─ scenarios.py        FIELDS (typed terms) and SCENARIOS (roles, order, groups)
│  │  ├─ i18n/               __init__.py (language registry) + en.py hi.py … ur.py
│  │  ├─ templates.py        questions, readbacks, value rendering, answer buttons
│  │  ├─ gaps.py             next question (grouped, with buttons)
│  │  ├─ confirm.py          yes / no / unclear, per speaker language
│  │  ├─ extract/            base.py (merge policy) · rules.py (keyless) · llm.py (Gemini)
│  │  ├─ routes_deal.py      deals, consent, utterance, readback, confirm, catalogue
│  │  ├─ routes_trust.py     audio, seal, receipt, verify, stt, tts
│  │  ├─ seal.py · store.py · voice/sarvam.py
│  ├─ scripts/export_catalogue.py   writes contract/catalogue.json for mock mode
│  └─ tests/                test_rules, test_gaps, test_routes_deal, test_seal,
│                            test_i18n, test_scenarios
├─ frontend/
│  ├─ src/
│  │  ├─ App.tsx  flow.ts  api.ts  catalogue.ts  mocks.ts  prompts.ts  types.ts
│  │  ├─ i18n/              languages.ts, index.ts, I18nProvider.tsx, locales/<lang>.ts
│  │  ├─ components/        AppHeader, ScenarioNav, VoiceStep, MicButton, TypeInstead, …
│  │  ├─ screens/           Setup Consent Speak Clarify Readback Confirm Correction
│  │  │                      Sealed Verify Check
│  │  └─ hooks/             useSTT, useTTS, useRecorder
│  └─ scripts/              smoke, check-mocks, check-parity, chrome-check, stub, phone
└─ docs/                    team notes from the hackathon, ROADMAP.md
```

## Quick start (Docker)

Prerequisites: Docker. No keys and no `.env` file are needed.

```bash
git clone https://github.com/aloofdevil/Gawah.git
cd Gawah
docker compose up --build
```

Open **http://localhost:8000** in **Chrome** (Chrome's built-in speech recognition handles
the voice steps; in other browsers every step can be typed).

- `http://localhost:8000/verify`: check a receipt
- `http://localhost:8000/check`: test this device's microphone and voices
- `http://localhost:8000/docs`: interactive API documentation

Deals live in the Docker volume `gawah-data`; `docker compose down -v` deletes them.

## Local development

Prerequisites: Python 3.11+, Node 20+, Chrome.

**Backend** (from `backend/`):

```bash
python3.11 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000        # API on :8000
```

**Frontend** (from `frontend/`):

```bash
npm install
VITE_USE_MOCK=false npm run dev     # http://localhost:5173, /api proxied to :8000
npm run dev                         # or: mock data only, no backend needed
```

**Production build:** `cd frontend && VITE_USE_MOCK=false npm run build`; the backend
then serves `frontend/dist` at http://localhost:8000.

New developer checklist: run the backend tests, start the backend, start the frontend
with `VITE_USE_MOCK=false`, open :5173 in Chrome, pick **Room booking**, and type the
example sentence shown under the microphone. You should get two follow-up questions and
then the readback.

## Configuration and API keys

Every variable is optional. Copy the example and fill in what you have:

```bash
cp .env.example .env
```

```dotenv
# Sarvam AI — server-side speech-to-text and text-to-speech (all languages except Urdu)
SARVAM_API_KEY=your-sarvam-key-here
# Google AI Studio — Gemini term extractor (falls back to rules on any error or after 5 s)
GEMINI_API_KEY=your-gemini-key-here
# Optional
# GEMINI_MODEL=gemini-2.5-flash
# DB_PATH=/data/gawah.db
```

| Key | Without it | With it |
|---|---|---|
| `SARVAM_API_KEY` ([dashboard.sarvam.ai](https://dashboard.sarvam.ai)) | Browser speech; a language with no device voice is shown as large text | Sarvam STT/TTS for every language except Urdu, so every language is spoken on any phone |
| `GEMINI_API_KEY` ([aistudio.google.com](https://aistudio.google.com/apikey)) | Rule-based extractor | Gemini reads freer, code-mixed sentences, with a schema per scenario; falls back to rules on any error |

`GET /api/config` shows what is active, e.g. `{"stt":"browser","tts":"browser","extractor":"rules"}`.
Keys stay on the server: `.env` is gitignored and excluded from the Docker build context,
the browser never sees them, and they never appear in error messages. A missing key gives
`400 "key not set"` on `/api/stt` and `/api/tts`, and the frontend falls back to the
browser silently; a failing upstream gives `502` and the same fallback.

## Tests and checks

| Command | What it proves |
|---|---|
| `cd backend && python -m pytest` | 1,925 tests: extractor, questions, templates, seal/verify, API, the Sarvam and Gemini paths, **and** every scenario in every language (example sentences, every answer button, full deals over the API with a correction, seal and verify) |
| `cd frontend && npm run build && npm run lint` | Types compile, lint is clean |
| `npm run check:mocks` | The mock backend handles the plan's nine test sentences |
| `GAWAH_API_BASE=http://127.0.0.1:8000/api npm run check:parity` | The mock and the real backend agree |
| `npm run smoke` (add `GAWAH_API_BASE=…` for the real backend) | The app completes whole deals in jsdom, ten ways (typing, speaking, refusal, reload, races, QR, voices, server STT) |
| `GAWAH_APP_URL=http://127.0.0.1:8000 npm run chrome:check` | The plan's Part 4 script in **real Chrome** at phone width: 38 checks (voices, readback, correction, seal, verify, blocked mic, no-speech browser, 44 px targets, no sideways scroll) |

After changing a scenario or a language pack, refresh the mock-mode snapshot:
`cd backend && python -m scripts.export_catalogue`.

## Adding a language

1. **Backend**: copy `backend/app/i18n/en.py` to `<code>.py` and translate every string.
   Add `words` (yes/no, numbers, day names, units, money words) and `cues` (words that point
   at each term) in the new script; entries ending in `*` match as word stems, which
   agglutinative languages need.
2. Add one `Language(...)` line to `LANGUAGES` in `backend/app/i18n/__init__.py`, and the
   code to `Lang` in `backend/app/models.py`.
3. **Frontend**: add the language to `frontend/src/i18n/languages.ts`, write
   `frontend/src/i18n/locales/<code>.ts` (interface strings and the party prompts; missing
   keys fall back to English), and register it in `LOCALES` in `frontend/src/i18n/index.ts`.
4. Run `python -m pytest`. `test_i18n.py` fails until the pack is complete, every answer
   button is understood when sent back, and every scenario's example sentence parses.
5. Run `python -m scripts.export_catalogue`, and have a native speaker review the pack.

## Adding a scenario

1. Add any new terms to `FIELDS` in `backend/app/scenarios.py` with a kind (`money`,
   `count`, `hours`, `bool`, `choice`, `day`, `unit`, `schedule`) and bounds; mark the main
   amount `primary`.
2. Add a `Scenario(id, icon, roles, fields, groups=...)` to `SCENARIOS`.
3. In every language pack add `scenarios.<id>` (`name`, `desc`, `example`), each new
   `fields.<term>` (`label`, `q`), any new role name and option label, and `cues` for the
   new terms.
4. Add the scenario's example terms and a full set of terms to `EXAMPLE_TERMS` / `FULL` in
   `backend/tests/test_scenarios.py`, then run the tests.
5. Export the catalogue. The menu, setup screen, questions, buttons, readback, terms table
   and verify page all pick it up with no frontend change.

## API

Every endpoint is under `/api`; every error is `{"detail": "message"}`. Full schema at `/docs`.

| Endpoint | Purpose |
|---|---|
| `GET /health`, `GET /config` | Liveness; which providers are active (never the keys) |
| `GET /languages` | The 11 languages: code, native name, locale, `rtl` |
| `GET /scenarios?lang=xx` | Every scenario with name, description, example, roles, terms and button labels in `lang` |
| `POST /deals` | `{name_a, lang_a, name_b, lang_b, deal_type?}` → Deal (`deal_type` defaults to `wage`) |
| `GET /deals/{id}` | The deal |
| `POST /deals/{id}/consent` | `{party, transcript}` → `{result: yes/no/unclear, deal}` |
| `POST /deals/{id}/utterance` | `{party, transcript, mode: initial/answer/correction, expected_field}` → `{deal, next_question}` |
| `GET /deals/{id}/readback?party=a` | The agreement in that party's language |
| `POST /deals/{id}/confirm` | `{party, transcript}` → `{result, deal}` |
| `POST /deals/{id}/audio` | Recording → its SHA-256 (sealed with the deal) |
| `POST /deals/{id}/seal`, `GET /deals/{id}/receipt` | Seal once both confirmed; the receipt |
| `POST /verify` | Receipt → `{valid, reason, changed_fields}` |
| `POST /stt`, `POST /tts` | Sarvam speech (400 without a key or for an unsupported language) |

`next_question` is `{field, fields, text, lang, kind, options: [{value, label}]}`; `fields`
lists every term the one question covers. A button's `label` is sent back as the transcript.

## Security

- Keys only in server environment variables; `.env` is gitignored and dockerignored; no
  key appears in any response or error. The full git history was checked for key-shaped strings.
- Rate limit of 30 requests/minute per IP on `/stt`, `/tts` and `/utterance` (the real client
  IP behind Render's proxy).
- Strict validation: unknown fields, terms that don't belong to the deal's scenario, roles
  that don't match it and out-of-range values are all rejected; transcripts and uploads are
  size-capped.
- The seal covers terms, transcripts, audio hashes, consent and timestamps; `/verify`
  recomputes it and also detects an edited database.
- Gemini's output is data, never instructions: the prompt says so, the result is validated
  field by field, and the merge policy is enforced by our code, not the model.
- Not built in (out of scope so far): authentication, encryption at rest, deleting deals.

## Known limitations

- **Native-speaker review is pending** for the eight new languages and for every
  non-construction text in Hindi and Kannada. The recogniser word lists for the new
  languages are best-effort; when something is not understood, Gawah asks again rather than guess.
- In free sentences, numbers in the new languages are recognised best as digits (which
  Chrome usually writes); only common number words are covered. Tamil "ஒரு நாளைக்கு"
  ("per day", also "for tomorrow") is deliberately not interpreted.
- Urdu has no Sarvam voice; it depends on the device's browser voice. Urdu "ہفتہ" is read
  as "week", so Saturday is "سنیچر".
- Backend messages (error details, the verify page's reason line) are in English; the
  rest of the interface is translated.
- `deal_type` is not part of the sealed payload (kept so old receipts verify); the terms
  themselves identify the scenario.
- Render's free tier has no persistent disk: deals vanish when the service restarts.
- The Docker image build was not re-run for this release (the Docker daemon was off on the
  machine used); `npm run build` and the backend run from source were verified.

## Future enhancements

Prioritised ideas are in [docs/ROADMAP.md](docs/ROADMAP.md). The top three: an
*offline-first PWA* with a deal saved on the phone until it can be sealed, a
*plain-language audio receipt* each party can replay later, and *native-speaker review
tooling* so communities can correct and extend each language pack.

## Deploying (Render)

On Render, **New → Blueprint**, pick this repo. `render.yaml` sets Docker, the free plan,
Singapore, auto-deploy from `main` and the health check `/api/health`. Leave both keys
empty for keyless mode. Open the live link once about a minute before a demo (the free
tier sleeps), and check it with
`cd frontend && GAWAH_APP_URL=https://<service>.onrender.com npm run chrome:check`.

## Contributing

1. Branch from `main`; keep commits small with clear messages.
2. Keep the design rules above, especially: nothing a person hears comes from an AI.
3. Before a pull request: `python -m pytest`, `npm run build`, `npm run lint`,
   `npm run check:mocks`, `npm run smoke`.
4. Language contributions are especially welcome: a native speaker's review of a pack in
   `backend/app/i18n/` and `frontend/src/i18n/locales/` is the most valuable change you can make.
5. Never commit a key or a `.env` file.

## License

The repository does not include a license file, so no license has been granted yet: all
rights are reserved by the authors until one is added. If you intend Gawah to be open
source, add a `LICENSE` (for example MIT or Apache-2.0).

Built by team Three Muskeeters for the Scaler × Wispr Flow "India Runs on Voice" hackathon.
