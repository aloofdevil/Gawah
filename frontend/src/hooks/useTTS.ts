// Text-to-speech. Browser voices by default; Sarvam when the server has a key.
// speak() resolves false when nothing could be spoken — the screen then shows
// the text large instead, which is the keyless Kannada path.

import { useCallback, useEffect, useRef, useState } from "react";
import { serverTts } from "../api";
import { LANG_CODES } from "../i18n/languages";
import { SPEECH_LOCALE } from "../types";
import { readableAsDevanagari, toDevanagari } from "../transliterate";
import type { Lang } from "../types";

export interface UseTTS {
  /** Speak the text; resolves false if no voice was available. */
  speak: (text: string, lang: Lang) => Promise<boolean>;
  cancel: () => void;
  speaking: boolean;
  /** Languages that cannot be spoken on this device at all — show big text for these.
   *  A language with no voice of its own but a Brahmic script is not listed when
   *  a Hindi voice can read it (see transliterate.ts).
   *  Every language is listed; screens show only the ones a deal uses. */
  missingVoices: Lang[];
  /** No voice of their own, read aloud by the Hindi voice instead (transliterate.ts). */
  borrowedVoices: Lang[];
  /** False while the voice list is still filling, when nothing is known yet. */
  voicesSettled: boolean;
}

function pickVoice(voices: SpeechSynthesisVoice[], lang: Lang): SpeechSynthesisVoice | null {
  const locale = SPEECH_LOCALE[lang].toLowerCase();
  const base = lang.toLowerCase();
  return (
    voices.find((voice) => voice.lang.toLowerCase() === locale) ??
    voices.find((voice) => voice.lang.toLowerCase().replace("_", "-").startsWith(base)) ??
    null
  );
}

// How long to let the page's own voice list fill before drawing conclusions.
const SETTLE_MS = 2500;
// How long a fresh frame gets to report its voices.
const FRAME_WAIT_MS = 1500;
// How often a missing language may trigger another fresh frame. Kannada is
// missing on most machines, and every Kannada line should not cost a frame.
const REPROBE_MS = 10_000;
// Fresh frames a page may make in its whole life. One is enough to get past a
// stuck list; the rest only cover a frame that loaded too slowly.
const MAX_PROBES = 3;

// ---- where voices come from ----------------------------------------------------
//
// Measured in Chrome 158 on Windows, in fresh profiles: Chrome loads its Google
// voices — on this kind of machine, the only Hindi voice there is — shortly
// after it starts. A page that was already open when they loaded never sees
// them. getVoices() keeps returning the operating system's five English voices
// and no voiceschanged fires, for as long as that page lives. When the page
// asked for voices as soon as it loaded, that happened in 9 launches of 12. A
// reload sees all 24 voices; so does a new
// tab; and so, every time, does a hidden iframe created after the fact — whose
// speechSynthesis then speaks Hindi through "Google हिन्दी", start to end.
//
// Gawah is one page that stays open, so a person whose Chrome was opened
// straight onto it would otherwise get big text for every Hindi line of the
// deal, with a working Hindi voice sitting in the browser. So when the page's
// own list is missing a language, we ask a fresh frame, and if the frame can
// see more, we speak through it from then on.
//
// Only when the list really looks stuck, though. A stuck page sees nothing but
// the device's own voices: the browser's online ones (Chrome's "Google …",
// Edge's "Microsoft … Online") are exactly what it is missing. A list that has
// any of them is not stuck, and a fresh frame would only find the same list.
// Probing anyway crashed Edge: with no Punjabi voice in it, every Punjabi line
// made a frame that loaded all 326 of Edge's voices, and after a few the tab
// died (Inspector.targetCrashed), and nothing was spoken after that.

interface VoiceSource {
  synth: SpeechSynthesis;
  Utterance: typeof SpeechSynthesisUtterance;
  /** Null for the page's own speechSynthesis. */
  frame: HTMLIFrameElement | null;
}

let source: VoiceSource | null = null;
let lastProbe = 0;
let probes = 0;
let probing: Promise<void> | null = null;
/** Every mounted hook, told when we switch to a frame's voices. */
const adopters = new Set<() => void>();

function currentSource(): VoiceSource | null {
  if (source) return source;
  if (typeof window === "undefined" || !window.speechSynthesis) return null;
  source = {
    synth: window.speechSynthesis,
    Utterance: window.SpeechSynthesisUtterance,
    frame: null,
  };
  return source;
}

function readFrame(frame: HTMLIFrameElement): Promise<VoiceSource | null> {
  return new Promise((done) => {
    const view = frame.contentWindow as (Window & typeof globalThis) | null;
    const synth = view?.speechSynthesis;
    const Utterance = view?.SpeechSynthesisUtterance;
    if (!synth || !Utterance) {
      done(null);
      return;
    }
    const finish = () => done({ synth, Utterance, frame });
    if (synth.getVoices().length > 0) {
      finish();
      return;
    }
    const timer = window.setTimeout(finish, FRAME_WAIT_MS);
    synth.addEventListener("voiceschanged", () => {
      window.clearTimeout(timer);
      finish();
    });
  });
}

/** Only the device's own voices: what a page stuck on its startup list sees. */
function looksStuck(voices: SpeechSynthesisVoice[]): boolean {
  return !voices.some((voice) => voice.localService === false);
}

/** Ask a brand-new frame which voices exist, and switch to it if it knows more. */
function probeFreshFrame(): Promise<void> {
  if (probing) return probing;
  if (probes >= MAX_PROBES || Date.now() - lastProbe < REPROBE_MS) return Promise.resolve();
  const current = currentSource();
  if (!current || typeof document === "undefined" || !document.body) {
    return Promise.resolve();
  }
  if (!looksStuck(current.synth.getVoices())) return Promise.resolve();
  lastProbe = Date.now();
  probes += 1;

  probing = (async () => {
    const frame = document.createElement("iframe");
    frame.setAttribute("aria-hidden", "true");
    frame.tabIndex = -1;
    frame.title = "voices";
    frame.style.display = "none";
    document.body.appendChild(frame);

    const fresh = await readFrame(frame);
    if (fresh && fresh.synth.getVoices().length > current.synth.getVoices().length) {
      current.synth.cancel();
      current.frame?.remove();
      source = fresh;
      for (const notify of adopters) notify();
    } else {
      frame.remove();
    }
  })().finally(() => {
    probing = null;
  });
  return probing;
}

// ---- speaking without being cut short -----------------------------------------
//
// Reported on the live link: a question would start, then Chrome said only its
// last word, or stopped part-way. Two Chrome behaviours, both with its Google
// voices (the Hindi one, and the "Google" English ones):
//
// 1. cancel() is asynchronous for them. Moving to the next question cancels
//    twice (the old screen closing, then speak() itself) and queued the new
//    question in the same instant, so the cancel landed on its beginning.
//    Now speech waits AFTER_CANCEL_MS after any cancel before it starts.
// 2. They stop on their own about 15 s into one utterance, which a readback
//    reaches. Now long text is spoken a sentence at a time.
//
// Reported later in Tamil and Telugu: the first sentence or two, then the voice
// stopped mid-line. Pieces used to be packed together up to 160 characters, and
// those scripts take far longer to say per character than Hindi (long,
// agglutinated words; the Tamil readback's first piece was 146 characters), so
// one packed piece ran past the ~15 s limit. Now every sentence is its own
// utterance, nothing is packed, and a sentence longer than MAX_PIECE is split at
// its commas first — about 10 s of speech at most in any of the 11 languages.
//
// And a speak() that a newer cancel() has overtaken while it waited must not
// start talking afterwards: `generation` counts cancels, and a call that sees
// it change gives up quietly.

const AFTER_CANCEL_MS = 250;
const MAX_PIECE = 100;
let generation = 0;
let lastCancel = 0;
/** Utterances Chrome is speaking. Held so they are not collected mid-sentence. */
const inFlight = new Set<SpeechSynthesisUtterance>();

/**
 * Split text where a voice would pause anyway: one utterance per sentence. A
 * sentence over `max` characters is split at its commas (clauses of the same
 * sentence packed back up to `max`, so it does not stutter), then between
 * words. Separate sentences are never packed together: a short utterance is
 * what keeps a slow script under Chrome's ~15 s limit.
 */
export function piecesForSpeech(text: string, max = MAX_PIECE): string[] {
  const split = (part: string, marks: RegExp): string[] =>
    part.split(marks).map((x) => x.trim()).filter(Boolean);
  const out: string[] = [];
  for (const sentence of split(text, /(?<=[.!?\u0964\u0965])\s+|\n+/)) {
    if (sentence.length <= max) {
      out.push(sentence);
      continue;
    }
    let line = "";
    const add = (part: string) => {
      if (line && line.length + 1 + part.length > max) {
        out.push(line);
        line = part;
      } else line = line ? `${line} ${part}` : part;
    };
    for (const clause of split(sentence, /(?<=[,;:])\s+/)) {
      if (clause.length <= max) add(clause);
      else for (const word of clause.split(/\s+/)) add(word);
    }
    if (line) out.push(line);
  }
  return out;
}

// ---- the hook ------------------------------------------------------------------

export function useTTS(provider: "browser" | "sarvam"): UseTTS {
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [settled, setSettled] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  // Languages we have already waited out and found nothing for, so the wait is
  // paid once per language rather than before every line.
  const noVoiceFor = useRef(new Set<Lang>());

  useEffect(() => {
    if (!currentSource()) {
      setSettled(true);
      return;
    }
    let bound: SpeechSynthesis | null = null;
    const load = () => {
      const now = currentSource();
      if (!now) return;
      if (bound !== now.synth) {
        bound?.removeEventListener("voiceschanged", load);
        now.synth.addEventListener("voiceschanged", load);
        bound = now.synth;
      }
      setVoices(now.synth.getVoices());
    };
    load();
    adopters.add(load);

    let live = true;
    const timer = window.setTimeout(() => {
      const list = currentSource()?.synth.getVoices() ?? [];
      // The plan's three languages decide the startup probe; any other language
      // probes lazily, the first time something is spoken in it (findVoice).
      const anyMissing = (["hi", "kn", "en"] as Lang[]).some((lang) => !pickVoice(list, lang));
      // Before saying a language has no voice, make sure the page is not just
      // stuck on the list it saw at startup.
      const done = () => {
        if (live) setSettled(true);
      };
      if (anyMissing) void probeFreshFrame().finally(done);
      else done();
    }, SETTLE_MS);

    return () => {
      live = false;
      bound?.removeEventListener("voiceschanged", load);
      adopters.delete(load);
      window.clearTimeout(timer);
    };
  }, []);

  /** A voice for this language, and the speechSynthesis it belongs to. */
  /**
   * A voice for this language, and the speechSynthesis it belongs to. `via` is
   * set when there is no voice for the language itself and the Hindi voice will
   * read it after the text is moved into Devanagari.
   */
  const findVoice = useCallback(
    async (
      lang: Lang,
    ): Promise<{ voice: SpeechSynthesisVoice; from: VoiceSource; via?: Lang } | null> => {
      if (!currentSource()) return null;
      const deadline = Date.now() + SETTLE_MS;
      for (;;) {
        // The live list is read first, before the cache is consulted at all.
        // That ordering is what makes the cache safe: it only ever skips the
        // waiting, never a voice that has since turned up. Check the cache
        // first and a language written off once stays written off for the
        // rest of the session — the `a voice that arrives after we gave up on
        // it` smoke pass fails if anyone reorders this.
        const from = currentSource()!;
        const voice = pickVoice(from.synth.getVoices(), lang);
        if (voice) {
          noVoiceFor.current.delete(lang);
          return { voice, from };
        }
        if (noVoiceFor.current.has(lang) || Date.now() > deadline) break;
        await new Promise((done) => window.setTimeout(done, 150));
      }

      // Nothing in the page's own list. That list may be the stale one from
      // startup, so ask a fresh frame before giving up.
      await probeFreshFrame();
      const from = currentSource()!;
      const voice = pickVoice(from.synth.getVoices(), lang);
      if (voice) {
        noVoiceFor.current.delete(lang);
        return { voice, from };
      }
      noVoiceFor.current.add(lang);

      // No voice of its own. A Brahmic script can still be read aloud by the
      // Hindi voice, letter for letter — understandable, which silence is not.
      if (readableAsDevanagari(lang)) {
        const hindi = pickVoice(from.synth.getVoices(), "hi");
        if (hindi) return { voice: hindi, from, via: "hi" };
      }
      return null;
    },
    [],
  );

  const cancel = useCallback(() => {
    generation += 1;
    lastCancel = Date.now();
    window.speechSynthesis?.cancel();
    if (source && source.synth !== window.speechSynthesis) source.synth.cancel();
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }
    setSpeaking(false);
  }, []);

  const speak = useCallback(
    async (text: string, lang: Lang): Promise<boolean> => {
      cancel();
      const mine = generation;
      const overtaken = () => mine !== generation;
      if (!text.trim()) return false;
      setSpeaking(true);

      if (provider === "sarvam") {
        try {
          const blob = await serverTts(text, lang);
          const url = URL.createObjectURL(blob);
          const audio = new Audio(url);
          audioRef.current = audio;
          await new Promise<void>((resolve) => {
            audio.onended = () => resolve();
            audio.onerror = () => resolve();
            void audio.play().catch(() => resolve());
          });
          URL.revokeObjectURL(url);
          setSpeaking(false);
          return true;
        } catch {
          // Server voice failed — fall through to the browser voice.
        }
      }

      const found = await findVoice(lang);
      // A newer speak() or cancel() came in while we looked: it owns the voice now.
      if (overtaken()) return true;
      if (!found) {
        // No voice for this language. The screen shows big text instead.
        setSpeaking(false);
        return false;
      }

      const settle = lastCancel + AFTER_CANCEL_MS - Date.now();
      if (settle > 0) await new Promise((done) => window.setTimeout(done, settle));
      if (overtaken()) return true;

      const { voice, from, via } = found;
      const spokenText = via ? toDevanagari(text, lang) : text;
      for (const piece of piecesForSpeech(spokenText)) {
        const finished = await new Promise<boolean>((resolve) => {
          // Built with the frame's own constructor, so the utterance, the voice
          // and the synth all belong to one window — the combination measured.
          const utterance = new from.Utterance(piece);
          utterance.voice = voice;
          utterance.lang = SPEECH_LOCALE[via ?? lang];
          utterance.rate = 0.9;
          const done = (ok: boolean) => {
            inFlight.delete(utterance);
            resolve(ok);
          };
          utterance.onend = () => done(true);
          utterance.onerror = () => done(false);
          inFlight.add(utterance);
          from.synth.speak(utterance);
        });
        if (!finished || overtaken()) break;
      }

      if (!overtaken()) setSpeaking(false);
      return true;
    },
    [cancel, findVoice, provider],
  );

  useEffect(() => cancel, [cancel]);

  // Only reported once the list has settled — and a fresh frame has been asked —
  // because "no voice yet" and "no voice on this device" look identical at
  // first, and only one of them is worth telling anyone about.
  const hindi = pickVoice(voices, "hi");
  const missingVoices = LANG_CODES.filter(
    (lang) =>
      provider === "browser" &&
      settled &&
      !pickVoice(voices, lang) &&
      !(hindi && readableAsDevanagari(lang)),
  );

  const borrowedVoices = LANG_CODES.filter(
    (lang) =>
      provider === "browser" &&
      settled &&
      !pickVoice(voices, lang) &&
      Boolean(hindi) &&
      readableAsDevanagari(lang),
  );

  return { speak, cancel, speaking, missingVoices, borrowedVoices, voicesSettled: settled };
}
