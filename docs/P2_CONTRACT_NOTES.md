# P2 notes: contract gaps and how we're resolving them

**From:** P2 (backend "brain") · **For:** P1 + P3 · **Branch:** `p2-brain`

While building P2's part against the build plan and P1's `contract/` fixtures, I found the points below that the plan doesn't fully pin down. For each one, this is the behaviour the backend **already implements**. If something doesn't work for you, reply in the group; otherwise we go with this.

**Action needed at a glance**

| Who | What | Item |
|---|---|---|
| P1 | **Correction screen: ask and listen in the objector's language** (one line) | 16 |
| P1 | FYI: keep the smoke-test keywords in mind if question wording changes | 15 |
| ✅ done | P3: items 8, 9, 10, 11, 14 · P1: items 4, 7, 12 | |
| — | Everything else: no action, just know the behaviour | |

---

## Flow and state

**1. Consent "no" has no status value.** `status` only allows `drafting | confirming | sealed`.
→ The status stays `drafting` and `consent.<party>` becomes `false`. After that, `/consent` and `/utterance` return **409** `"deal stopped: consent was refused"`. P1's `STOPPED` step already covers this. *No action.*

**2. Where yes/no replies go in `transcripts`.** The contract only lists modes `initial | answer | correction`.
→ We follow P1's fixtures and mocks: consent and confirm replies are stored as `mode: "answer", field: null`, so they're part of the sealed record. *No contract change.*

**3. Consent closes once terms start.** After the first term utterance, `/consent` returns **409**. That way nobody can withdraw or re-give consent halfway through.

**4. Who sends a correction.** Rule 2.6.2 says A answers the gap questions, but in the end-to-end script **B** objects ("ಇಲ್ಲ → 900 rupaye").
→ The backend accepts `mode: "correction"` from **either** party. The rule extractor reads Hindi, Kannada and English words whatever the speaker's language, so a Kannada correction sent as party `a` still works.
*Optional for P1:* send `party: correctionFrom` (not always `"a"`). Then the sealed transcript records the correct speaker and language.

**5. `initial` / `answer` from party `b`** → **400** `"only party a states the terms; use mode 'correction'"`.

**6. When readback and confirm are allowed.**
- `/readback` works when the status is `confirming` **or `sealed`**, because P1's Sealed screen builds the WhatsApp text from readbacks.
- `/confirm` works only when `confirming`. Otherwise it returns **409**.
- Every mutating endpoint returns **409** `"deal is sealed..."` after sealing.

**7. An answer we can't understand.** The field stays `null` and `next_question` returns the **same field** again. P1's reducer already re-asks.
*Nice to have (P1):* if the same field comes back twice, show the TypeInstead box more prominently.

## Integration points

**8. Error shape (P3, `main.py`).** FastAPI's built-in 422 returns `detail` as a **list**, which breaks `{"detail": "message"}` (P1's `ApiError` expects a string). Please add:

```python
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

@app.exception_handler(RequestValidationError)
async def flat_422(request, exc):
    e = exc.errors()[0] if exc.errors() else {}
    loc = ".".join(str(p) for p in e.get("loc", []) if p != "body")
    return JSONResponse(status_code=422, content={"detail": f"{loc}: {e.get('msg', 'invalid request')}"})
```

**9. Rate limit on `/utterance` (P3).** The endpoint already takes `request: Request`, which slowapi needs.
- Please put the `limiter` object in `config.py`, **not** `main.py`. `main.py` imports `routes_deal`, so a limiter in `main.py` would create a circular import.
- Tell me when it's there, and I'll add `@limiter.limit("30/minute")` in `routes_deal.py`.

**10. Saving the deal from `/seal` and `/audio` (P3).** Use `store.update_deal(deal_id, fn)`. It does load → change → save under a lock, so simultaneous requests can't overwrite each other. If `fn` raises, nothing is saved. Example:

```python
def do_seal(deal):
    if deal.confirmations.a is not True or deal.confirmations.b is not True:
        raise HTTPException(409, "both parties must confirm first")
    deal.status = "sealed"
    deal.seal = Seal(hash=h, sealed_at=ts)
deal, _ = store.update_deal(deal_id, do_seal)   # raises store.DealNotFound -> 404
```

**11. Extractor (P3, `extract/llm.py`).** `extract/base.py` does `from app.extract.llm import get_extractor`. If the import fails, or the extractor raises, we use the rule extractor.
- The returned object needs `.extract(transcript, lang, mode, expected_field, terms) -> Terms`.
- The backend **re-applies the merge rules** afterwards: answer/initial only fill empty fields, and only `expected_field` is accepted when it's set. So the LLM can't overwrite confirmed terms by accident.
- `Terms` is strict. Return real ints and bools (`800`, `true`), not `"800"` or `"yes"`.

**12. `.gitignore` (P1, since `init` is yours).** SQLite in WAL mode writes `gawah.db-wal` and `gawah.db-shm`, which `*.db` doesn't match. The local dev database lives in `backend/data/`. Please add:

```
*.db-wal
*.db-shm
backend/data/
```

**13. Hindi in Devanagari.** Questions and readbacks use Devanagari script, the same as P1's `prompts.ts`. Kannada uses Kannada script. Party names stay exactly as typed.

**14. Python package layout (P3).** The code imports as `app.*` (a namespace package; no `__init__.py` needed).
- Tests run from `backend/` with `python -m pytest`.
- The Docker `WORKDIR` must be `backend/` for `uvicorn app.main:app`.

**15. Question wording and P1's smoke test (P1, FYI).** `npm run smoke` works out which question is being asked by looking for keywords in the question text. The backend's questions contain those keywords:
- Hindi: घंटे, खाना, जुर्माना
- Kannada: ಗಂಟೆ, ಊಟ, ದಂಡ

If you change how the smoke test detects questions, tell me and I'll keep the wording compatible.

**16. Correction language (P1).** After item 4, a correction from B is sent as `party: "b"`, so the backend records it with B's language. But `Correction.tsx` still prompts and **listens in A's language** (`const lang = deal.parties.a.lang`). In the plan's own run (Raju, Kannada, says "ಇಲ್ಲ → 900 rupaye"), Chrome would listen with `hi-IN` while Raju speaks Kannada and mishear him. The recorded transcript would also be labelled `kn` while the text is Hindi-recognised.
→ Fix: `const lang = deal.parties[from].lang;` in `Correction.tsx`. The prompt and hint already exist in all 3 languages.
→ The backend already handles this. Corrections in Kannada script are understood (tested: `ಇಲ್ಲ, 900 ರೂಪಾಯಿ` from party `b` → rate 900, both confirmations reset), and so are romanized and Devanagari corrections.

## Limits (security)

| Thing | Limit |
|---|---|
| Party name | 1–40 characters; control characters stripped |
| `lang` | `hi`, `kn`, `en` |
| Transcript | ≤ 2000 characters |
| Utterances per deal | ≤ 200 (stops one deal growing without bound) |
| `rate` | 1 – 1,000,000 |
| `work_hours` | 1 – 24 |
| `late_penalty_per_day` | ≥ 0 |

- SQL is always parameterized.
- Deal ids are checked against `^d_[0-9a-f]{8}$` before any query.
- Unknown keys are rejected on the stored model.

*Known limitation:* anyone who has a deal id can `GET` it, transcripts included. That's acceptable for the demo. The id is random, and P3's rate limit makes guessing slow.

## Status of `p2-brain`

`p2-brain` was fast-forwarded to `p3-infra` (Sat), which already contained `p2-brain` and P1's `main` up to `21fca5f`, so it has everyone's work. No merge commit, no conflicts. P3's only edit to a P2 file is the 2-line `/utterance` rate limit (item 9), which is kept as is.

**Done and verified:**
- **All P2 files.** 215 tests pass (`cd backend && python -m pytest`), and that includes P3's tests.
  - P2's tests cover:
    - every Part 4 sentence in romanized Hindi, Devanagari and Kannada script
    - realistic-phrasing regressions
    - a fuzz test of 1,500 random mixed-script inputs
    - concurrency, and every 404/409 check
  - **New: the AI-extractor path through `extract/base.py`**, using a fake Gemini that misbehaves on purpose:
    - it can't overwrite a filled term outside a correction
    - it can only fill `expected_field` when one is set
    - a correction overwrites and resets both confirmations
    - a crash, timeout or bad JSON falls back to the rules
    - a broken `get_extractor()` falls back to the rules
    - no key means the rules
  - `ruff --select E,F` is clean on all P2 files (P3's lint FYI is fixed).
- **Real `main.py`:** all tests pass through P3's app. 422s come back as `{"detail": "string"}`.
- **Fresh-clone test (P2 Sun task), done Sat on P3's branch:** `git clone --branch p3-infra` → no `.env` → `docker compose up --build`.
  - It starts healthy in keyless mode (`/api/config` = browser/browser/rules), serves the frontend at `/`, and the SPA serves `/verify`.
  - **Part 4 full run over HTTP, 21/21 checks pass:**
    - Suresh (hi) and Raju (kn) both consent
    - the Devanagari sentence → 4 terms → asks hours, food, late in Hindi
    - readback in Hindi and in Kannada
    - B says ಇಲ್ಲ, so seal is refused (409)
    - B corrects in Kannada → 900, confirmations reset
    - both say yes → sealed; the sealed deal is read-only
    - verify: untouched receipt ✅; tampered `rate` → ❌ `rate: 800 vs 900`
  - **P1's `npm run smoke` against the container:** all 5 passes OK (typed, spoken, refused, reload mid-deal, QR verify).
  - The sealed deal survives `docker compose restart`. `/utterance` allows 30 requests a minute, then returns 429 with a string `detail`. The container runs as a non-root user.
  - Re-run it any time with `python backend/tests/e2e_part4.py http://127.0.0.1:8000/api`. It uses only the standard library and exits non-zero on any failure.
- **Secret scan:** `git log --all -p` shows no API keys.

**Still waiting:**

| Waiting on | What | Then P2 does |
|---|---|---|
| P1 | Item 16: correction asked/heard in the objector's language | Re-run Part 4 with a Kannada correction through the UI |
| Team | Merge to `main` (P3 item 7) | Repeat the fresh-clone test on `main` |
| P3 (human) | Render deploy + real Sarvam/Gemini keys | Test the live link: Gemini on Hinglish, every Kannada question via Sarvam TTS |
| Kannada speaker | Review `docs/P2_HUMAN_CHECKS.md` §1 | Apply fixes to `templates.py` and the word lists |
| 5 speakers (Sun) | Real-speaker test, §2 | Add every missed word, plus a test for each |
