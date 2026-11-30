// English — the source of truth. Every other locale is a Partial of this and falls
// back to it key by key, so a missing translation shows English, never a blank.
//
// `ui` is the app's own interface, in the language picked in the header.
// `party` is what a party hears or reads at their own step, in *their* language.
// Neither holds anything about the terms: questions and readbacks come from the
// backend's templates (contract rule 2.6.7).

export const en = {
  ui: {
    tagline: "A deal anyone can speak, and nobody can quietly change.",
    uiLanguage: "App language",
    checkReceipt: "Check a receipt",
    scenarios: "What is being agreed?",
    scenariosHint: "Pick the kind of agreement. Each one asks only what it needs.",
    whatWillBeAgreed: "Gawah will record",
    switchTitle: "Leave this deal and start a new “{name}” one?",
    switchBody: "The deal in progress stays saved and can be reopened from its link.",
    switchConfirm: "Start new",
    switchCancel: "Stay here",
    loadingScenarios: "Loading agreements…",
    scenariosFailed: "Could not load the list of agreements. Construction work is still available.",

    setupIntro: "Who is making this deal? Each person hears everything in their own language.",
    speaksTerms: "{role} · says the terms",
    agrees: "{role} · hears and agrees",
    name: "Name",
    language: "Language",
    namePlaceholderA: "e.g. Suresh",
    namePlaceholderB: "e.g. Raju",
    starting: "Starting…",
    startDeal: "Start the deal",

    dealStopped: "Deal stopped",
    dealStoppedBody: "Someone said no. Nothing has been recorded as agreed.",
    startAgain: "Start again",
    bothSaidYes: "Both said yes",
    bothSaidYesBody:
      "{a} and {b} have each heard the whole deal and agreed. Sealing fixes it in place — after this, nothing can be changed without the check failing.",
    sealing: "Sealing…",
    sealDeal: "Seal the deal",
    startOver: "Start this deal over",
    termsSoFar: "Terms so far",
    notSaidYet: "not said yet",
    status_drafting: "drafting",
    status_confirming: "confirming",
    status_sealed: "sealed",

    readbackTo: "Read back to {name}",
    readbackLoading: "Putting the deal into {name}’s language…",
    noVoiceFor: "No voice for this language on this device — please read it out to {name}.",
    sayAgain: "Say it again",
    hasHeard: "{name} has heard it",
    noVoice: "No voice for this language on this device — please read it out.",
    micIdle: "Tap and speak",
    micListening: "Listening… tap to stop",
    micThinking: "Thinking…",
    typeRetry: "That did not come through — say it again, or type it here",
    typeAnswer: "Type your answer",
    typeInstead: "Or type it instead",
    send: "Send",
    dismiss: "Dismiss",
    termsSettled: "{n} of {total} terms settled",
    tapAnswer: "Or tap the answer",
    correctionBody:
      "{name} said no. Say only what should change — both people will hear the whole deal again.",

    stepSetup: "Setup",
    stepConsent: "Consent",
    stepSpeak: "Speak the deal",
    stepQuestions: "Questions",
    stepReadback: "Read back",
    stepConfirm: "Confirm",
    stepCorrection: "Correction",
    stepSealed: "Sealed",
    stepStopped: "Stopped",
    fixingTerm: "fixing a term",
    stepOf: "step {i} of {n}",
    progressLabel: "Deal progress",

    cannotListen:
      "This browser cannot listen. Use Chrome for voice, or type at every step — the whole deal works by typing.",
    missingVoice: "No {langs} voice on this device — that text is shown large instead.",

    sealed: "Sealed",
    sealedBody: "Both said yes. This deal now has a fingerprint — change one word and the check below fails.",
    seal: "Seal",
    scanToCheck: "Scan to pull up this deal and check its seal",
    sendWhatsApp: "Send on WhatsApp",
    downloadReceipt: "Download receipt",
    startAnother: "Start another deal",
    whatsappHead: "Gawah — deal sealed {at}",
    whatsappCheck: "Check it",

    verifyTitle: "Check a deal",
    verifyById: "Checking the deal this code points to against its seal.",
    verifyUpload: "Upload the receipt file. Gawah recomputes the seal and names anything that changed.",
    checking: "Checking…",
    chooseFile: "Choose receipt file",
    untouched: "Untouched",
    changed: "This has been changed",
    colField: "Field",
    colSealed: "Sealed as",
    colFile: "In this file",
    verifyParties: "{a} and {b} · sealed {at}",
    backHome: "← Back to Gawah",
    notReceipt: "That file is not a Gawah receipt.",
    languagesCount: "{n} languages",
    agreementsCount: "{n} kinds of agreement",
    sealBadge: "Tamper-evident seal",
    copy: "Copy",
    copied: "Copied",
    dropReceipt: "or drop the file here",
    deviceCheck: "Device check",
  },
  party: {
    consent: "{name}, do you agree to record this deal? Say yes or no.",
    confirm: "{name}, is this correct? Say yes or no.",
    unclear: "Please say yes or no.",
    correction: "What is wrong? Say the correct thing.",
    speak: "{name}, say the whole deal in one go.",
    example: "For example: “{text}”",
    correctionExample: "For example: “no, 900 rupees”",
    correctionPlaceholder: "no, 900 rupees",
    correctionGeneric: "Say only the term that is wrong, with its right value.",
    yes: "Yes",
    no: "No",
    yesTranscript: "yes",
    noTranscript: "no",
  },
};

export type Messages = typeof en;
export type UiKey = keyof Messages["ui"];
export type PartyKey = keyof Messages["party"];
export type Locale = { ui?: Partial<Record<UiKey, string>>; party?: Partial<Record<PartyKey, string>> };
