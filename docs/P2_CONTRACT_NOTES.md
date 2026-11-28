# P2 notes: contract gaps and how we're resolving them

**From:** P2 (backend "brain") · **For:** P1 + P3 · **Branch:** `p2-brain`

While building P2's part against the build plan and P1's `contract/` fixtures, I found the points below that the plan doesn't fully pin down. For each one, this is the behaviour the backend **already implements**. If something doesn't work for you, reply in the group; otherwise we go with this.

**Action needed at a glance**

| Who | What | Item |
|---|---|---|
| P3 | Flatten 422 errors to `{"detail": "string"}` in `main.py` | 8 |
| P3 | Put the slowapi `limiter` in `config.py` so `/utterance` can use it | 9 |
| P3 | Use `store.update_deal` in `/seal` and `/audio` | 10 |
| P3 | `get_extractor()` shape; return real ints/bools | 11 |
| P3 | Run uvicorn from `backend/` | 14 |
| P1 | Add SQLite side files to `.gitignore` | 12 |
| P1 | (optional) send corrections with the objector's party | 4 |
| P1 | FYI: keep the smoke-test keywords in mind if question wording changes | 15 |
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

**Done:**
- All P2 files:
  - `backend/app/`: `models.py`, `store.py`, `extract/rules.py`, `extract/base.py`, `gaps.py`, `templates.py`, `confirm.py`, `routes_deal.py`
  - `backend/tests/`: `test_rules.py`, `test_gaps.py`, `test_routes_deal.py` (the third is new: it covers the API end to end)
- **139 tests passing.** They include:
  - every Part 4 sentence in romanized Hindi, Devanagari and Kannada script
  - regression cases from probing realistic phrasings
  - a fuzz test: 1,500 random mixed-script inputs, never a crash, never an invalid term
  - 20 simultaneous updates on one deal with none lost, plus every 404/409 check
- **P1's real frontend ran against this backend.** P1's `npm run smoke` passed all three passes against our server over real HTTP: typed, spoken, and the QR verify.
  - The 3 trust endpoints (seal / receipt / verify) were local stand-ins for P3's, never committed.
  - The QR pass needed a one-line change in the scratch copy: it creates its deal in the mock store, so I pointed it at the real API.
- Human-check sheets are in `docs/P2_HUMAN_CHECKS.md`: the Kannada review (generated from the real templates) and the real-speaker test log.

**Waiting on others:**

| Waiting on | What | Then P2 does |
|---|---|---|
| P3 | `limiter` in `config.py` (item 9) | Add `@limiter.limit("30/minute")` to `/utterance` |
| P3 | `main.py` with the 422 handler (item 8) | Run the full test suite through the real `main.py` |
| P3 | `extract/llm.py` (`get_extractor`) | Test the LLM path and the fallback through `base.py` |
| P3 | Dockerfile + compose | Fresh-clone test: `git clone` → no `.env` → `docker compose up` → full flow |
| P1 | `.gitignore` lines (item 12) | — |
| Kannada speaker | Review `docs/P2_HUMAN_CHECKS.md` §1 | Apply fixes to `templates.py` and the word lists |
| 5 speakers (Sun) | Real-speaker test, §2 | Add every missed word, plus a test for each |
