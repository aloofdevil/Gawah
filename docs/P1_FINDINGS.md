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
