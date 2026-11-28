Written for: P2 and P3.

# What P1 found by running the frontend against the real backend

Two findings. One is a bug in `extract/rules.py` (P2's file — not touched here).
The other was mine, and is fixed.

---

## 1. A spoken zero leaves a required field unanswered — `extract/rules.py:260`

**Severity: it can stall a deal.** `late_penalty_per_day` is a required field, so
the gap question repeats until something lands in it.

Reproduce:

```bash
# late_penalty_per_day, mode=answer
"50 rupaye roz"  ->  50     correct
"कुछ नहीं"        ->  0      correct
"zero"           ->  0      correct
"0"              ->  null   wrong
"0 rupaye"       ->  null   wrong
"शून्य"           ->  null   wrong
```

**Why.** `"zero"` is in the nothing-word list at `extract/rules.py:167`, so it
resolves to 0. A literal `0` goes the other route, through `find_numbers`, where
the span is discarded:

```python
value = int(round(total + current))
if value > 0:                    # rules.py:260 — drops a legitimate zero
    spans.append(NumSpan(value, start, i))
```

`if value > 0` cannot distinguish "the number is zero" from "there is no
number". `if value >= 0` would fix the reported cases, though you know the
surrounding logic — some callers may rely on a falsy span being dropped.

**Why it matters for voice, not just typing.** Chrome's recogniser normalises
spoken numbers to digits. Someone saying *शून्य* or *zero रुपये* is quite likely
to arrive as the string `"0"`, not as a word — which is exactly the case that
fails. `"शून्य"` also returns null today, so the Hindi word is not a fallback.

The app does not dead-end on it: the question repeats, and after a couple of
repeats the frontend emphasises the text field, so the person can type
`kuch nahi`. But they are being asked the same question three times for giving a
correct answer.

---

## 2. My mock extractor had fallen behind yours — fixed

Your `rules.py` is in good shape here; this one was on me. The mock backend in
`frontend/src/mocks.ts` (which is what `npm run dev` and the keyless path run
on) only understood romanized input, while `rules.py` handles everything Chrome
actually returns.

What the mock got wrong, all fixed now:

| Said | Mock before | `rules.py` | Mock now |
| --- | --- | --- | --- |
| `८०० रुपये रोज` | rate `null` | 800 / day | 800 / day |
| `आठ सौ रुपये रोज` | rate `null` | 800 / day | 800 / day |
| `800 रुपये रोज़` | unit `null` | day | day |
| `800 rupees a day` | unit `null` | day | day |
| `८ घंटे` | `null` | 8 | 8 |
| `रोज पेमेंट` | schedule `null` | daily | daily |
| `हां` (no chandrabindu) | unclear | yes | yes |
| `ಬೇಡ` | unclear | no | no |

Root causes were mine and dull: JavaScript's `\d` is ASCII-only so native digits
never matched, the spelled-number table and the unit regexes were romanized-only,
and the tokeniser split on `[^a-z]+`, which deletes both scripts.

**This is now enforced, not just fixed.** `npm run check:parity` runs 40 cases —
every one of them in the script Chrome returns — against the mock, and the
expected values are *what your backend actually answered*. Two modes:

```bash
npm run check:parity                 # mock vs the recorded backend answers
GAWAH_API_BASE=http://127.0.0.1:8000/api npm run check:parity
                                     # ...and the recording vs the live backend
```

A failure in the first mode means my mock drifted. A failure in the second means
your extractor changed and my recording is stale — which is a signal I want, not
a complaint. Finding 1 is encoded there as a declared divergence (mock answers
`0`, backend answers `null`, with the reason), so neither side can quietly
change without the check noticing. Delete that entry when `rules.py:260` is
fixed and the check will hold both sides to `0`.

---

## 3. Also aligned: the refusals

The mock used to accept things the backend rejects, which is how a flow works
all week in dev and breaks the first time it runs live. The mock and the stub now
return your exact 409s, and `npm run check:mocks` asserts all of them:

- an utterance or confirmation before both consents — `both parties must give consent first`
- anything on a refused deal — `deal stopped: consent was refused`
- a correction after sealing — `deal is sealed and can no longer change`
- a second seal — `deal is already sealed`

The wording matters beyond tidiness: `App.tsx` reads the 409 message to decide
whether a stale deal was *stopped* or *sealed*, and moves the open screen
accordingly. If those strings change, please say so — it is a contract in
practice, even though it is only prose.

---

## For a human, before the demo

Open **`/check`** in the Chrome you plan to demo with. It reports whether the
browser can listen, which of the three languages have a voice installed, and —
the part that matters — what the recogniser actually heard and which terms the
extractor pulled out of it. It posts through the real API, so it tests the whole
chain rather than just the microphone. There is a **Copy report** button; paste
the result into the group chat.
