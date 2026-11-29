# Gawah

**A witness for spoken work deals.** A contractor and a daily-wage worker agree on a
job out loud, each in their own language. Gawah writes down the terms, asks about
anything left out, reads the deal back to each person in their own language, and
seals it once both say "haan". Anyone holding the receipt can check later whether
it was changed.

The flow: the contractor speaks the deal in Hindi → Gawah extracts the terms → asks
out loud about what's missing → reads it back in Hindi and in Kannada → both say yes →
sealed with SHA-256 and a timestamp → WhatsApp summary → the verify page catches tampering.

Languages: Hindi, Kannada and English. Deal type: daily wage.

## Run it

You need Docker. No keys and no `.env` file are needed.

```bash
git clone https://github.com/aloofdevil/Gawah.git
cd Gawah
docker compose up --build
```

Open **http://localhost:8000** in **Chrome**. Chrome's built-in speech recognition
handles the voice steps. In other browsers, or with the mic blocked, every voice
step also has a text box, so the whole deal can be done by typing.

The other pages:
- `http://localhost:8000/verify`: upload a receipt to check it
- `http://localhost:8000/docs`: the API

Deals are stored in a Docker volume (`gawah-data`), so they survive restarts.
`docker compose down -v` deletes them.

## Adding keys (optional)

Keys only improve quality. Without them Gawah runs fully **keyless**: the browser
does the speech, and a rule-based extractor reads the terms.

```bash
cp .env.example .env    # then fill in either key, or both
docker compose up --build
```

| Key | Without it | With it |
|---|---|---|
| `SARVAM_API_KEY` ([Sarvam AI](https://dashboard.sarvam.ai)) | Browser speech. If the device has no Kannada voice, the Kannada readback is shown as large text. | Sarvam speech-to-text and text-to-speech for `hi-IN`, `kn-IN` and `en-IN`, so Kannada is spoken on any phone. |
| `GEMINI_API_KEY` ([Google AI Studio](https://aistudio.google.com/apikey)) | Rule-based extractor (word lists in Hindi, Kannada and English). | Gemini reads freer, code-mixed sentences. On any error, or after 5 s, it falls back to the rules. |

`GET /api/config` shows what is active, for example
`{"stt":"browser","tts":"browser","extractor":"rules"}`.

What a key never changes: **everything a person hears is a fixed template**
(`backend/app/templates.py`). Gemini only reads terms out of what was said. Its
output is checked field by field, and it can never overwrite a term outside an
explicit correction. Sarvam only turns those template sentences into audio.

`.env` is gitignored and excluded from the Docker build context. Keys live only on
the server; the browser never sees them.

## How the seal works

At sealing, Gawah takes these fields: `id`, `parties`, `terms`, `consent`,
`confirmations`, `transcripts`, `audio_hashes` and `sealed_at`. It serializes them
as JSON with sorted keys, no spaces and `ensure_ascii=False`, and hashes the result
with SHA-256 (`backend/app/seal.py`). The receipt is `{payload, hash}`.

`POST /api/verify` does not trust the receipt. It:
1. finds the sealed deal by id,
2. checks that the stored deal still matches its own seal, which catches an edited
   database,
3. compares every field of the receipt with the stored deal and names each one that
   differs (`rate: 900 → 800`),
4. checks the receipt's hash against the hash stored at seal time.

Editing the receipt and recomputing its hash does not help: the stored hash still
disagrees.

## Development

Backend (Python 3.11), from `backend/`:

```bash
cd backend
python3.11 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000     # API on :8000
python -m pytest                              # all backend tests
```

Frontend (Node 20+), from `frontend/`:

```bash
cd frontend
npm install
VITE_USE_MOCK=false npm run dev               # http://localhost:5173, /api proxied to :8000
```

On its own, `npm run dev` uses mock data and needs no backend (see `frontend/README.md`).
If `frontend/dist` exists (`npm run build`), the backend also serves it at :8000.

## Checks

| Command | What it proves |
|---|---|
| `cd backend && python -m pytest` | Extractor, gap questions, templates, deal API (P2), plus seal, verify, trust routes, Sarvam error handling, the Gemini fallback and app wiring (P3) |
| `docker compose up --build`, then open :8000 | A fresh clone starts with one command and no keys |
| `cd frontend && GAWAH_API_BASE=http://127.0.0.1:8000/api npm run smoke` | P1's app completes whole deals against the real backend: spoken, refused, sealed, and verified from the QR |

Manual test script: Part 4 of the build plan (Suresh in Hindi and Raju in Kannada;
B corrects the rate to 900; the tampered receipt shows ❌ `rate`).

## Deploying (Render)

**Quickest:** on Render, **New → Blueprint**, pick this repo. `render.yaml` sets
everything: Docker, free plan, Singapore, branch `main` with auto-deploy, health
check `/api/health`. Render asks for `SARVAM_API_KEY` and `GEMINI_API_KEY`;
leave them empty for keyless mode. Their values never go into git.

**By hand**, the same thing:

1. On Render, create a **New → Web Service** from this repo. Runtime: **Docker**.
   Branch: `main`, with auto-deploy on.
2. Optionally, add `SARVAM_API_KEY` and `GEMINI_API_KEY` under **Environment**.
3. Health check path: `/api/health`.

**Checking the live link:** open it once to wake it, then run the plan's Part 4
script against it in real Chrome, at phone width:

```bash
cd frontend && GAWAH_APP_URL=https://<your-service>.onrender.com npm run chrome:check
```

The container listens on `$PORT` when Render sets it, and on 8000 otherwise. Render's
free tier has no persistent disk, so deals are lost when the service restarts. That
is fine for a demo; attach a disk at `/data` to keep them. The free tier also sleeps
when idle: open the link once, about a minute before a demo.

## Limits and safety

- **Rate limit:** 30 requests per minute per IP on `/api/stt`, `/api/tts` and
  `/api/deals/{id}/utterance`. Behind
  Render's proxy, the IP is the right-most `X-Forwarded-For` entry, the one the proxy
  adds itself. A 429 answers `{"detail": "rate limit exceeded: ..."}`.
- **Error shape:** every error is `{"detail": "message"}`, including validation
  errors (422) and unexpected ones (500, which never include internals).
- **Upload size:** audio uploads are capped at 5 MB, and each deal holds at most
  200 recordings.
- **One process:** run a single uvicorn worker. The store's write lock and the rate
  limiter's counters live in that one process.

## Layout

```
├─ Dockerfile            node:20 builds frontend/dist → python:3.11-slim serves it + the API
├─ docker-compose.yml    one service, port 8000, optional .env, volume at /data
├─ .env.example          SARVAM_API_KEY, GEMINI_API_KEY (both optional)
├─ contract/             shared example JSON (the Deal at each step, receipts)
├─ backend/
│  ├─ requirements.txt
│  ├─ app/
│  │  ├─ main.py         app, /api/health, /api/config, error shape, SPA fallback
│  │  ├─ config.py       which keys are set, rate limiter
│  │  ├─ models.py store.py gaps.py templates.py confirm.py routes_deal.py
│  │  ├─ seal.py         canonical JSON, SHA-256, verify + changed fields
│  │  ├─ routes_trust.py /audio /seal /receipt /verify /stt /tts
│  │  ├─ extract/        base.py rules.py (keyless) · llm.py (Gemini + get_extractor)
│  │  └─ voice/sarvam.py Sarvam STT/TTS, 400 without a key, 502 on upstream failure
│  └─ tests/             test_rules.py test_gaps.py test_routes_deal.py test_seal.py
├─ frontend/             React 18 + Vite + TypeScript + Tailwind (see frontend/README.md)
└─ docs/                 notes between team members
```

Team Three Muskeeters: P1 frontend and browser voice · P2 extraction, rules and
languages · P3 voice APIs, seal, Docker and deployment.
