# P3 notes: what is built, how it plugs in, what is left

**From:** P3 (voice APIs, seal, Docker, deployment) · **For:** P1 + P2 · **Branch:** `p3-infra`

`p3-infra` starts from `main` (P1's latest) with `p2-brain` merged in; later `main` commits are merged in too. P3's `main.py`
mounts P2's routes, and the Docker image builds P1's frontend, so the branch needs
both. P1 and P2 touch different files, so the merge had no conflicts. The only P3 edit to
another person's file is item 1.

**Action needed at a glance**

| Who | What | Item |
|---|---|---|
| P2 | FYI: P3 added the 2-line `/utterance` rate limit to `routes_deal.py` | 1 |
| P1 | Decide whether `stt: "sarvam"` should use `/api/stt` (today it never does) | 2 |
| P2 | Pull before editing `routes_deal.py`; don't re-add the limit | 7 |
| All | 👍 the optional `GEMINI_MODEL` env var | 8 |
| P1 | FYI: new error codes (413, 429, 502, 409) | 9 |
| P3 (human) | Merge to `main`, Render service, Sarvam and Gemini keys, test on phones | 6, 7 |
| — | Everything else: no action, just know the behaviour | |

---

## Hand-offs

**1. Rate limit on `/utterance` (P2, your item 9): done by P3, FYI.**
- P3 added the two lines to `routes_deal.py`:
  `from app.config import RATE_LIMIT, limiter` and `@limiter.limit(RATE_LIMIT)` on `utterance`.
  Nothing else in your file changed.
- The commit is separate (`p2 routes: rate-limit /utterance ...`), so you can review
  or revert it on its own.
- `tests/conftest.py` resets the limiter before every test, so your suite never sees
  a 429 as it grows.

**2. Server STT is not wired up in the frontend (P1, FYI).** With `SARVAM_API_KEY` set,
`/api/config` says `stt: "sarvam"` and `/api/stt` works. However, `serverStt()` in
`api.ts` is never called: the app always uses Chrome's recogniser. TTS does use
Sarvam. Either way is fine for the demo. If you want server STT, the endpoint takes
multipart `file` + `lang` and returns `{text}`.

**3. Your P2 notes, items 8, 10, 11 and 14: done.**
- **8:** `main.py` flattens 422s to `{"detail": "loc: msg"}`. Unknown `/api/*` paths
  answer a JSON 404, and unexpected exceptions answer a JSON 500 with no internals.
- **10:** `/seal` and `/audio` both use `store.update_deal`.
- **11:** `extract/llm.py` provides `get_extractor()`. It returns the rule extractor
  with no key and the Gemini extractor with one. Its output is validated per field
  as strict ints and bools. Your `base.py` picks it up; `test_seal.py` checks this.
- **14:** the Docker `WORKDIR` is `/app/backend`, and uvicorn runs `app.main:app`.

## Behaviour

**4. Seal and verify.**
- `/seal` returns 409 `"both parties must confirm before sealing"` unless both
  confirmations are `true`. It sets `status: "sealed"`.
- A second `/seal` returns the same seal (200), so a double tap is not an error.
- The canonical form is exactly `contract/_generate.py`'s.
  `contract/receipt_valid.json` verifies, and `receipt_tampered.json` reports
  `rate: 650 vs 800`.
- `changed_fields` names terms bare (`rate`). Everything else is named by path
  (`parties.b.name`, `transcripts[2].text`, `hash`). Objects and lists are shown
  as compact JSON strings, so the verify table never prints `[object Object]`.
- A malformed or unknown receipt is answered with `200 {valid: false, reason}`,
  never an error.
- `/audio` returns 409 on a sealed deal. P1's upload is fire-and-forget, so a
  recording that lands after the seal is not added.

**5. Docker.**
- The image is built with `VITE_USE_MOCK=false`. Without it the frontend would run
  on mocks in production.
- The image uses one uvicorn worker, runs as a non-root user, keeps SQLite in the
  `/data` volume, and listens on `$PORT` if set (Render), else 8000.

## Things to take care of

**7. Merging.**
- `p3-infra` already contains `p2-brain` and `main` up to `21fca5f`. Merging it into
  `main` therefore brings P2's work to `main` too, as a fast-forward with no conflicts.
- After that merge, P2 should pull before editing `routes_deal.py`. **Do not add the
  `/utterance` limit a second time** (item 1).

**8. CONTRACT CHANGE (small, optional): `GEMINI_MODEL`.**
- This env var is not in contract 2.1. It defaults to `gemini-2.5-flash`, so leaving
  it unset changes nothing.
- It exists so a retired Gemini model can be swapped without a code change. If Gemini
  answers with an error, the app quietly uses the rules, so check `/api/config` and
  the server logs (`gemini failed (...)`) when testing with a key.
- Please 👍 in the group (rule 2.8).

**9. New error responses (P1, FYI).** All of them use `{"detail": "..."}`.

| Endpoint | Status | When |
|---|---|---|
| `/deals/{id}/audio` | 413 | Upload > 5 MB |
| `/deals/{id}/audio` | 400 | Empty file |
| `/deals/{id}/audio` | 409 | Sealed deal, or more than 200 recordings |
| `/deals/{id}/receipt` | 409 | `"deal is not sealed yet"` |
| `/stt`, `/tts` | 502 | Sarvam failed; the detail says why |
| `/stt`, `/tts`, `/utterance` | 429 | `"rate limit exceeded: 30 per 1 minute"` |

**10. Deployment.**
- Render's free tier has no persistent disk, so **deals are lost when the service
  restarts or redeploys**. For a demo, seal and verify in the same session, or attach
  a disk at `/data`.
- The free tier sleeps when idle and takes ~50 s to wake. Open the link before judging.
- **Keep one uvicorn worker.** The DB write lock and the rate-limit counters are
  in-process; more workers would break both.
- **Where the rate limit gets the IP:** the right-most `X-Forwarded-For` entry, which
  is correct behind exactly one proxy (Render). Behind a second proxy (a CDN in front
  of Render) every user would share one budget; change `config.client_ip` then.

**11. Known limitations.**
- **TTS length:** `/tts` plays the first audio chunk Sarvam returns. This is fine for
  our template sentences; text over 2500 characters is refused with 422.
- **Untested with real keys:** Sarvam and Gemini are tested only with fakes. The
  first real-key test may need small fixes in `voice/sarvam.py` or `extract/llm.py`.
- **Anyone with a deal id can read the receipt.** That is by design (QR verify) and
  matches P2's note.
- **Lint (P2, FYI):** `ruff --select E,F` flags 4 things in P2's tests:
  - an unused `Terms` import in `test_gaps.py`,
  - 3 lines over 125 characters in `test_routes_deal.py`.

## Status of `p3-infra`

**Done and verified:**
- **Files:** every P3 file in 2.7: `Dockerfile`, `docker-compose.yml`, `.env.example`,
  `README.md`, `requirements.txt` (pinned), `main.py`, `config.py`, `seal.py`,
  `extract/llm.py`, `voice/sarvam.py`, `routes_trust.py`, `tests/test_seal.py`.
  There is also a `.dockerignore`, so `.env` can never be baked into an image.
- **Tests:** `python -m pytest` passes: 206 tests (P2's 139 + 67 new). They cover the
  seal, tampering of every sealed field, verify edge cases, `/audio` limits, `/config`,
  error shapes, the SPA fallback (including path traversal), and the rate limit (429).
  They also cover Sarvam's success and failure paths, and the Gemini parse, merge,
  fallback and timeout, using fakes: no network calls.
- **Docker, run locally:**
  - `docker compose up --build` with no `.env` starts healthy and serves the app at :8000.
  - The Part 4 run over HTTP works: correction to 900 → both yes → seal → the tampered
    receipt shows ❌ `rate 800 vs 900`. Data survives `docker compose restart`.
  - The 31st `/tts` call within a minute gets 429.
- **P1's `npm run smoke` against the container:** all passes OK (typed, spoken,
  refused, reload mid-deal, QR verify).
- **Security pass:** `git log -p | grep -iE "api_key|sk-|AIza"` finds no keys. The only
  match is `queue-microtask-1.2.3` in `package-lock.json`.

**6. Not done; needs a person and accounts:**

| What | Why it isn't done |
|---|---|
| Render web service + live link | Needs the team's Render account (README → Deploying). |
| Sarvam and Gemini checked with real keys | No keys in this environment. Request and response shapes follow Sarvam's current docs; all error paths are tested. |
| Live link on 2 phones (Android Chrome mic, Kannada TTS via Sarvam) | Needs the deploy, real keys and the phones. |
| Fresh-clone test on another machine | Done here from this branch. Repeat it after merging to `main`. |
