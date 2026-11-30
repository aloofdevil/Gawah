# P1 notes: what the frontend found, what is done, what is left

**From:** P1 (frontend, browser voice) · **For:** P2 + P3 · **Branch:** `p1-frontend` (= `main`)

**You have not seen this file before.** It has been on `main` since `7941ae5`,
and neither `p2-brain` nor `p3-infra` has merged `main` since. Item 1 below is a
bug report for P2 that never reached you through the repo.

**Action needed at a glance**

| Who | What | Item |
|---|---|---|
| P2 | **A spoken zero stalls a deal** — `extract/rules.py:260` (`if value > 0`) | 1 |
| P2 | `e2e_part4.py` crashes on a default Windows console before reporting | 0 |
| P2 | Your item 16 is done — re-run Part 4 with a Kannada correction through the UI | 0 |
| P3 | Your item 2 is done: the app now uses `/api/stt` when config says `sarvam`. Confirm Sarvam accepts Chrome's webm/opus recording with a real key | 0 |
| ✅ done Sun | Merged to `main` (`e68f050`); fresh-clone `docker compose up` on `main` passes; `render.yaml` added — see `docs/P3_NOTES.md` "Sun 29" | — |
| All | FYI: the plan's Part 4 script now passes in real Chrome against the merged backend | 0b |
| — | Everything else: no action, just know the behaviour | |

---

## 0. Where the three branches stand — checked Sun

`p3-infra` is fully contained in `p2-brain`; `p2-brain` is three P2 commits
ahead of it. Neither has merged `main` since `21fca5f`, so both lack P1's recent
commits, this file among them. `main` has no backend at all on its own.

I merged `main` + `origin/p2-brain` in a throwaway worktree — no shared branch
touched — and ran everything against the result:

| Check | Result |
|---|---|
| Merge | clean, no conflicts; `.gitignore` still ignores `.env`, `backend/data/`, `*.db-wal`, `frontend/.cert/` |
| Backend suite, fresh venv from the pinned `requirements.txt` (Python 3.12) | **215 passed** |
| `e2e_part4.py` against the merged server | **ALL PASS**, 24 checks — but only with `PYTHONIOENCODING=utf-8`; see below |
| P1 `npm run smoke`, all ten passes, against the merged server | **all pass** — including Raju's correction in Kannada script through your real extractor |
| P1 `check:parity` against the merged server | ok (the zero bug, item 1, is the one declared divergence) |
| Contract shapes | `/api/config` keyless = browser/browser/rules; unknown `/api/*` = JSON 404; 422 = `{"detail": "name_a: Field required"}` |
| Secrets, every branch's full history | no key-shaped strings; `.env` never committed; `.env.example` holds empty placeholders |
| `docker compose up --build` | **not run** — Docker is installed here but its daemon was not running |

**For P2 — `e2e_part4.py` crashes on Windows.** Run as documented on a default
Windows console, it dies on the first label with Devanagari or Kannada in it:
`UnicodeEncodeError: 'charmap' codec can't encode characters` (cp1252). It
crashes, so it never says PASS or FAIL. With `PYTHONIOENCODING=utf-8` every
check passes. A one-line fix at the top of the script would make it safe for
anyone on Windows: `sys.stdout.reconfigure(encoding="utf-8")`.

**For P2 — item 16 is done.** `Correction.tsx` now asks, listens and shows its
placeholder in the objector's language (`deal.parties[from].lang`). Smoke had
been walking this correction all along and passing; it never checked the
language, and it answered Raju in Hindi. It now asserts the Kannada prompt and
that the recogniser listens in `kn-IN`, Raju answers `ಇಲ್ಲ, 900 ರೂಪಾಯಿ`, and the
tightened test fails on the old code in both the typed and the spoken walk.

**For P3 — item 2 is done.** With `/api/config` saying `stt: "sarvam"`, a spoken
answer is still heard live by Chrome (for the words on screen and to stop on
silence); the recording then goes to `/api/stt` as multipart `file` + `lang`,
and the server's text is preferred. When Chrome ends having heard speech and
returned nothing — measured below, section 4 — the server transcript rescues
the answer. No key, 429, 502, an empty result or an 8 s timeout all fall back
silently to Chrome's text. Keyless and mock modes are unchanged. Covered by a
smoke pass that plays a Sarvam-keyed server; it fails eight ways with the
feature switched off. **Untested with a real key:** the file is whatever
MediaRecorder makes — `audio/webm` (opus) in Chrome. If Sarvam refuses that, it
fails safe to Chrome's text, but tell me and I will convert it.

**For P3 — your item 9 (new error codes).** All handled: 413 and 409 on
`/audio` are swallowed (the upload is fire-and-forget); 502 on `/stt` falls back
to Chrome, on `/tts` to the browser voice; 429 shows "Too many requests just
now. Wait a moment, then try again." instead of slowapi's text.

## 0b. Part 4 in a real browser, against the merged backend — Sun

Everything before this ran the real browser on mocks. `chrome:check` now runs
the plan's Part 4 script in real Chrome against a real server, at phone width.
Against `main` + `p2-brain` merged (a throwaway worktree, uvicorn from a fresh
venv of the pinned requirements), **all 40 checks pass**, five runs out of five
after the harness fixes below. The server log confirms it was the real
backend: deals, consent, utterance, readback, confirm, seal, receipt and verify
all hit it, and no mock banner appeared. Covered: Raju's Kannada correction to
900 back to both, the seal, the WhatsApp text, a receipt downloaded to disk,
✅ for the untouched file and ❌ naming `rate` for an edited one, no recogniser
at all, a refused microphone, and every screen at 360 px with no sideways
scroll and every tap target at least 44 px.

What it turned up in P1's code, fixed:

- **"No voice for this language" on every voice step, while the voice was
  reading.** `VoiceStep` started with `spoken = false` and only set it when
  the prompt finished, so for as long as Chrome read each question aloud the
  screen told the person to read it out themselves. jsdom never saw it: its
  fake voice finishes at once. Now `null` until known, like `Readback` already
  was. A smoke check, with a fake voice that takes 700 ms like a real one,
  fails without the fix; so does a real-Chrome check made mid-sentence.
- **Tap targets.** "Say it again" — the control a worker uses to hear the
  question again — was 24 px tall; four others were 30–40 px. All 44 px now,
  and the check fails under that.

What it turned up in the harness, also fixed, and worth knowing because each
would have passed for the wrong reason: the rate check matched the on-screen
hint, which itself says "800", rather than the terms; "a changed receipt is
caught" passed while *every* receipt was being rejected, so the untouched one
is now verified first; and a permission denied over the protocol did not
override the flag that auto-accepts the mic, so the blocked-mic run now gets
its own browser that really refuses it. One run exited non-zero with no failed
check printed. Found later: when Chrome's first page was still committing as
the harness attached, the navigation destroyed the context mid-call, or took
the injected driver with it. The driver now goes into every new document, and
a destroyed context is retried; eight runs out of eight since.

---

## 0c. Live link: questions cut short, only the last word heard — fixed

Reported on https://gawah.onrender.com: a question would start, then Chrome
said only its last word, or stopped part-way. Cause, in `useTTS.ts`: moving to
the next question calls `cancel()` twice (the old screen closing, then
`speak()` itself) and queued the new question in the same instant. Chrome's
Google voices (the Hindi one, and the "Google" English ones) apply `cancel()`
asynchronously, so it landed on the new question's beginning. They also stop on
their own about 15 s into one utterance, which a long readback reaches.

Fixed: speech waits 250 ms after any cancel before starting; a `speak()`
overtaken by a newer one while it waited gives up instead of talking late;
long text is spoken a sentence at a time (split only where a voice pauses
anyway, so `8.5` and `₹800` stay whole; short questions stay one utterance);
and utterances are held until they end, so Chrome cannot collect one
mid-sentence. The smoke fake voice now behaves like Chrome's (anything queued
within 200 ms of a cancel counts as clipped) and the voice walk fails on any
clipped line: it failed before the fix and passes after. In real Chrome, the
readback check now requires every word handed over, every piece to `end`.

Still worth a person's ear: one spoken run on the live link, on a laptop and on
a phone.

---

## 0d. Live link: "the microphone does not capture my voice" — fixed

Three causes in P1's code:

- **The mic closed before anyone spoke.** `useSTT` armed its 2 s silence
  timer the moment the mic opened, so a person who paused after the question
  for more than 2 s lost their turn ("I did not catch that"). It now waits up
  to 8 s for speech to begin; the 2 s rule applies once they are talking. A
  smoke check (still listening after 3 s of quiet) fails on the old timing.
- **Android: the recorder took the mic from the recogniser.** Android Chrome
  gives the microphone to one taker at a time, and every voice step opened it
  twice, for recognition and for the receipt's audio recording. There, with
  browser STT, the recording is now skipped (the receipt then has no audio
  hash; the words matter more). With server STT the recording is kept, since it
  is the input.
- **Errors said too little.** `audio-capture` (another app has the mic),
  `network` (Chrome cannot reach its speech service) and
  `language-not-supported` now each say so; anything else shows its code.

---

## 0e. Every sentence, in every language — Mon

Reported: "some sentences are fully said and some not at all". Measured by
playing a whole deal in each of the 11 languages in real Chrome and real Edge
(consent, the deal, every question, both readbacks, both confirmations) and
recording, for every line, what the voice engine did with it.

Before: Edge spoke every line whole in the 10 languages it has a voice for, and
nothing in Punjabi. Chrome on Windows has voices for English and Hindi only, so
nine languages were silent (big text): that is the "not at all".

Fixed, in `transliterate.ts` + `useTTS.ts`: India's Brahmic scripts sit in
parallel Unicode blocks, letter for letter, so a language with no voice of its
own is moved into Devanagari and read by the Hindi voice. Marathi (already
Devanagari) sounds natural; Punjabi, Gujarati, Bengali are clear; Kannada,
Tamil, Telugu, Malayalam are understandable with a Hindi accent. Its own voice
always wins when there is one. Urdu (a different script) is not converted.

After, every line spoken start to end:

| | Own voice | Read by the Hindi voice | Big text |
|---|---|---|---|
| Edge | en hi kn ta te ml mr bn gu ur | pa | — |
| Chrome (Windows) | en hi | mr kn ta te ml bn gu pa | ur |

Also fixed: a language with no voice made a fresh frame per line (the
stuck-voice workaround). In a browser that already has online voices that is
never needed; frames are now made only for a list with no online voices, at
most three per page. `/check` now says "read by the Hindi voice" for such
languages instead of "no voice". Smoke: eleven passes, including the exact
Devanagari handed to the voice and no frames in a browser with online voices.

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

## 4. What real Chrome says about this laptop

Run `npm run build && npm run chrome:check` to reproduce. It drives real Chrome
over the DevTools protocol, so these are measurements, not guesses.

### There is no Kannada voice on this machine

```
Hindi    hi-IN Google हिन्दी
Kannada  NO VOICE — the app will show big text instead
English  en-IN Microsoft Ravi, en-IN Microsoft Heera, + 6 more
```

So **Kannada readback is the big-text path on this laptop, not speech.** That is
a working path and the app says "No voice for this language on this device —
please read it out to Raju", but it is worth deciding deliberately whether to
demo it, rather than finding out in front of the judges. Installing a Kannada
voice on the demo machine is the other option.

Kannada is the one thing every measurement agreed on: no probe, on any profile,
on any run, in any frame, found a Kannada voice. Hindi *is* there — though a
page can fail to see it; see the next section.

### A page opened while Chrome starts can be stuck without Hindi — found and fixed

Last time I left this open as two identical-looking Chromes that disagreed. It
has an answer, and it was a real bug.

**What happens.** Chrome loads its Google voices — on this machine, the only
Hindi voice there is — shortly after it starts. A page that was already open
when they loaded never sees them. `getVoices()` keeps returning the five
Windows English voices and no `voiceschanged` ever fires, for as long as that
page lives. When the page asked for voices as soon as it loaded, this happened
in **9 launches of 12**. Within a stuck launch, measured in the same browser:

| | voices | Hindi |
|---|---|---|
| the page, 15s in | 5 | no |
| the same page after a reload | 24 | yes |
| a new tab | 24 | yes |
| a hidden iframe created in the stuck page | 24 | yes — and it speaks Hindi through `Google हिन्दी`, start to end |

**Why it mattered.** Gawah is one page that stays open. Open Chrome straight
onto it — the demo laptop just after boot, a home-screen shortcut — and every
Hindi line of the deal, readback included, fell to big text with "please read it
out", while a working Hindi voice sat in the browser.

**The fix, in `useTTS`.** When the page's own list is missing a language, ask a
fresh hidden iframe; if it can see more voices, speak through it from then on.
The probe also runs once when the list settles, so `/check` and the readback
know the truth before anything is spoken. Reprobes are throttled to one per ten
seconds, so Kannada — missing everywhere — does not cost a frame per line.

**Proven both ways, in real Chrome.** `chrome:check` now asks for voices the
instant it attaches, which reproduces the stuck page, and records every
utterance Chrome is actually handed, with the events Chrome fires for it. On
stuck launches, with the fix: the readback is spoken in `hi-IN Google हिन्दी`,
through the app's frame, once, start to end. With the fix disabled, the same
check on a stuck launch fails: no Hindi speech, and the screen asks a human to
read it out. The ninth smoke pass covers the same thing in jsdom and fails six
ways without the fix.

**Corrections to what I said before.** I wrote that the two Chromes disagreed
"consistently, three runs each way, no overlap". That was a small sample that
happened to line up — it is a race, not a constant. And `chrome:check`'s early
Hindi readings were real, but they were the lucky launches, not this machine's
whole truth. Earlier still, I called the per-language "no voice" cache in
`useTTS` a bug; it was not — `findVoice` reads the live list before the cache,
so the cache only skips waiting. That fix came out; its guard test stayed.

One thing I chased and am *not* claiming: whether speech *recognition* gets
stuck the same way. Two runs returned a transcript from a tab opened after
startup and none from the startup page — but the words were nothing the audio
said, and five later launches returned nothing from either. That is noise, not
evidence.

### My harness could attach to a browser it had not launched — fixed

Worth flagging because it is the kind of bug that quietly produces confident
numbers. `chrome-check.mjs` launched Chrome with `--remote-debugging-port=9222`
and then connected to whatever answered on 9222. If anything else was already
there — a leftover from an earlier run, or your own browser started with
debugging on — the harness would drive *that* browser and report its voices and
its speech models as this machine's.

Fixed: Chrome is launched with `--remote-debugging-port=0` and writes the port it
chose into `DevToolsActivePort` inside the profile directory the harness just
made, which no other browser can be using. Teardown was also exiting non-zero
on a race between killing Chrome and a CDP write still in flight — a harness
crash that read exactly like a failed check. Both fixed; three consecutive clean
runs.

### A recognition session can end having heard speech and return nothing at all

Feeding Chrome a spoken WAV as a fake microphone, every audio event fired —
`audiostart`, `soundstart`, `speechstart`, then `speechend`, `soundend`,
`audioend` — and **no transcript and no error** came back. A fresh Chrome profile
has no on-device model for the language, and nothing says so.

Our code treated that as nothing happening: the mic went quiet and the person
was left guessing whether it was still their turn. `useSTT` now says *"I did not
catch that. Try again, or type below."* when a session ends with no transcript
and no error, and `npm run smoke` asserts it.

A caveat I want on the record: this was a clean temporary profile with a
synthetic microphone. It is **not** evidence that Chrome's recogniser fails on
this machine for a real person with a real mic and their own profile. That is
still the thing only a human can check — `/check` does it in two minutes.

---

## For a human, before the demo

Open **`/check`** in the Chrome you plan to demo with. It reports whether the
browser can listen, which of the three languages have a voice installed, and —
the part that matters — what the recogniser actually heard and which terms the
extractor pulled out of it. It posts through the real API, so it tests the whole
chain rather than just the microphone. There is a **Copy report** button; paste
the result into the group chat.

To try it on an actual phone without waiting for a deployment:
`npm run build && npm run phone` serves the build over HTTPS to anything on the
same Wi-Fi. Phone-sized layout, touch targets, typing a whole deal and scanning
the QR with a second phone all work over that.

The microphone over Wi-Fi may not, because the certificate is self-signed. There
is a way round it that needs no certificate and no deployment: plug the phone in
over USB, turn on USB debugging, open `chrome://inspect` on the laptop, and add a
port-forwarding rule for the plain-HTTP port the script prints. The phone then
opens the app on `http://localhost:<port>`, and localhost is a secure context
every browser trusts, so the microphone works. `npm run phone` prints the four
steps and serves that port on loopback only, so the unencrypted one never
reaches the Wi-Fi.

What is left that I cannot close: **whether Chrome transcribes spoken Hindi and
Kannada accurately.** It needs a person speaking. Chrome's recogniser returned no
transcript at all for synthesized audio in a fresh profile, and Chrome's own
Hindi voice cannot be captured back into its own microphone, so there is no way
to automate it from here. Two minutes at `/check` settles it.
