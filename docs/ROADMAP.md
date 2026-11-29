# Gawah: where it came from, where it stands, where it could go

## 1. The original plan, and how the build compares

Source: *Gawah – Round 2 Build Plan* (Scaler × Wispr Flow, "India Runs on Voice", team
Three Muskeeters). It scoped **one flow**: a contractor speaks a daily-wage deal in Hindi,
Gawah fills the gaps by voice, reads it back in Hindi and Kannada, both say "haan", and it
is sealed, shared on WhatsApp and verifiable. It deliberately left out accounts, payments,
blockchain, a native app, loan/rent deal types and more languages, to finish on time.

| Plan (Round 2) | Now |
|---|---|
| 1 deal type (daily wage) | 10 scenarios, defined as data; construction is unchanged and backward compatible |
| 3 languages (hi, kn, en) | 11 languages, one pack per language, English fallback, RTL for Urdu |
| One gap question per missing term | Related terms asked together; tap-to-answer buttons; examples tested to fill most terms at once |
| Fixed answers (number / yes-no / day) | Same principle, generalised to 8 typed kinds (money, count, hours, bool, choice, day, unit, schedule) |
| Readbacks 100% from templates | Unchanged: hand-written construction sentences for hi/kn/en; "label: value" lines for the rest |
| Keyless mode end to end | Unchanged, for every scenario and language |
| Consent first, tamper-proof seal | Unchanged; verify names changed terms of any scenario |
| Interface in English | Interface translated into all 11 languages, chosen in the header |

The plan's design principles held up well and were kept on purpose: they are what make
the expansion safe. Free text never crosses languages, the AI never writes what anyone
hears, and nothing is guessed.

Still out of scope from the plan: accounts, payments, a native app, loan and rent deals.

## 2. Feature ideas, prioritised

Each idea: what it does · the problem it solves · how it helps · how to build it ·
complexity · priority.

### High-impact features

**1. Offline-first PWA with deferred sealing.**
- *What:* installable app; a deal can be taken through the whole flow offline and sealed
  when the phone next has signal.
- *Problem:* construction sites, farms and highways often have no network.
- *UX:* no dead ends in the field; a clear "waiting to seal" badge.
- *How:* service worker with Workbox; the keyless extractor ported to the browser (or
  shipped as WASM via Pyodide); IndexedDB queue; the server-side seal stays authoritative
  and is applied on sync, with the client timestamp recorded separately.
- *Complexity:* High. *Priority:* High.

**2. Audio receipt each party can replay.**
- *What:* the sealed readback as an audio file per party, linked from the QR and WhatsApp
  message.
- *Problem:* a worker who cannot read cannot use a text receipt in a dispute.
- *UX:* "press play to hear what you agreed".
- *How:* render the template readback with Sarvam TTS (or the browser) at seal time,
  store the file, and include its SHA-256 in the sealed payload.
- *Complexity:* Medium. *Priority:* High.

**3. Native-speaker review workflow for language packs.**
- *What:* a reviewer page listing every string of a pack next to English, with
  approve/suggest, exporting a patch.
- *Problem:* eight packs were written without native review; quality is the main risk.
- *UX:* communities and NGOs can improve their own language.
- *How:* read-only page over `GET /api/scenarios` plus pack JSON; suggestions as PRs or a
  small moderated store; `test_i18n.py` already guards completeness.
- *Complexity:* Medium. *Priority:* High.

**4. Reminders and due dates from sealed terms.**
- *What:* WhatsApp or SMS reminders on pay day, delivery day, check-in, or a medicine
  follow-up visit.
- *Problem:* agreements fail quietly when a date passes.
- *UX:* the weaker party gets a nudge, plus a "was this paid?" yes/no that is logged
  against the deal.
- *How:* a scheduler over sealed deals using the `day` and `schedule` terms; a
  WhatsApp Business API or SMS provider. The reply is appended as a new signed event,
  never an edit.
- *Complexity:* Medium-High. *Priority:* High.

### Short-term improvements

**5. Translate backend messages.**
- *What:* error details and the verify page's reason line in the interface language.
- *Problem:* the last English text a non-English user sees.
- *How:* return a message code with parameters and render it from the frontend locales.
- *Complexity:* Low. *Priority:* Medium.

**6. Show a confidence summary before readback.**
- *What:* a highlight on terms filled from the free sentence, so A can double-check them.
- *Problem:* a misheard number slips through until B objects.
- *How:* record which utterance filled each term (already in transcripts) and badge it in
  the terms table.
- *Complexity:* Low. *Priority:* Medium.

**7. Number words for every language.**
- *What:* full 1–99 number words and fused hundreds for ta, te, ml, mr, bn, gu, pa, ur.
- *Problem:* typed input such as "aath sau" works in Hindi, but not yet in every language.
- *How:* extend `words.numbers` per pack, with tests generated from a numbers table.
- *Complexity:* Low-Medium. *Priority:* Medium.

**8. Deal history on the device.**
- *What:* a list of the deals made on this phone, with their seal status.
- *Problem:* people lose links.
- *How:* deal ids in localStorage; read-only summaries from `GET /deals/{id}`.
- *Complexity:* Low. *Priority:* Medium.

### Long-term opportunities

**9. Dispute packet.**
- *What:* a one-page PDF per deal with both readbacks, the seal, the timeline, the
  transcripts and the QR, formatted for a labour office or a panchayat.
- *How:* server-side PDF from the receipt; add a hash of the PDF to an append-only log.
- *Complexity:* Medium. *Priority:* Medium.

**10. Third-party witness and countersign.**
- *What:* an optional third person (NGO worker, union rep) confirms on their own phone.
- *Problem:* power imbalance at the moment of agreement.
- *How:* a third party key in consent and confirmations, with a join link; seal only when
  all confirm.
- *Complexity:* Medium. *Priority:* Medium.

**11. Organisation dashboards.**
- *What:* aggregate, anonymised views for unions or NGOs: unpaid wages flagged, average
  daily wage by area.
- *How:* opt-in sharing, aggregation jobs, and an authenticated dashboard.
- *Complexity:* High. *Priority:* Low (it needs accounts and a privacy design first).

**12. Regional dialects and code-mixing.**
- *What:* dialect word lists (e.g. Bhojpuri- or Dakhni-influenced Hindi/Urdu) and
  tuned speech locales.
- *How:* dialect sub-packs that extend a base pack's `words` and `cues`, with LLM
  extraction as a fallback.
- *Complexity:* Medium. *Priority:* Low-Medium.

### Experimental or innovative ideas

**13. Picture answers.**
- *What:* icons on the answer buttons (a sun for "today", a plate for "food included",
  a pill count for doses).
- *Problem:* helps people who cannot read any script.
- *How:* an icon per option value in the catalogue.
- *Complexity:* Low. *Priority:* Medium.

**14. Voice-print consent.**
- *What:* record a short phrase at consent and compare it at confirmation to show that
  the same person confirmed.
- *How:* on-device speaker embeddings; store only a hash and a similarity score.
- *Complexity:* High. *Priority:* Low (privacy and consent questions come first).

**15. Public timestamping.**
- *What:* anchor daily batches of seal hashes in a public log (an RFC 3161 timestamp
  authority, or a transparency log).
- *Problem:* proves a deal existed at a time, even if the Gawah server is gone.
- *How:* a nightly Merkle root, sent to a timestamp authority; the receipt carries its
  inclusion proof.
- *Complexity:* Medium. *Priority:* Low-Medium.

Things deliberately **not** suggested: free-text chat translation between parties
(it would break the "nobody agrees to machine-written text" rule), and payments (a
different product and a regulatory burden).
