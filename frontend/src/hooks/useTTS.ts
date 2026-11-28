// Text-to-speech. Browser voices by default; Sarvam when the server has a key.
// speak() resolves false when nothing could be spoken — the screen then shows
// the text large instead, which is the keyless Kannada path.

import { useCallback, useEffect, useRef, useState } from "react";
import { serverTts } from "../api";
import { SPEECH_LOCALE } from "../types";
import type { Lang } from "../types";

export interface UseTTS {
  /** Speak the text; resolves false if no voice was available. */
  speak: (text: string, lang: Lang) => Promise<boolean>;
  cancel: () => void;
  speaking: boolean;
  /** Languages with no browser voice installed — show big text for these. */
  missingVoices: Lang[];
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

// Chrome fills the voice list in two stages: the operating system's own voices
// first, then its remote ones — and hi-IN is remote. Measured in Chrome 158, a
// page that asks straight away sees five Microsoft English voices and concludes
// there is no Hindi voice; a second later "Google हिन्दी" appears. Concluding too
// early is the damaging direction: the readback tells a Hindi speaker to have
// the deal read out loud when the device could have read it to them.
const SETTLE_MS = 2500;

export function useTTS(provider: "browser" | "sarvam"): UseTTS {
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [settled, setSettled] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  // Languages we have already waited out and found nothing for, so the wait is
  // paid once per language rather than before every line.
  const noVoiceFor = useRef(new Set<Lang>());

  useEffect(() => {
    if (typeof window === "undefined" || !window.speechSynthesis) {
      setSettled(true);
      return;
    }
    const load = () => setVoices(window.speechSynthesis.getVoices());
    load();
    window.speechSynthesis.addEventListener("voiceschanged", load);
    const timer = window.setTimeout(() => setSettled(true), SETTLE_MS);
    return () => {
      window.speechSynthesis.removeEventListener("voiceschanged", load);
      window.clearTimeout(timer);
    };
  }, []);

  /** The voice for this language, waiting out Chrome's second stage if needed. */
  const findVoice = useCallback(
    async (lang: Lang): Promise<SpeechSynthesisVoice | null> => {
      const synth = window.speechSynthesis;
      if (!synth) return null;
      const deadline = Date.now() + SETTLE_MS;
      for (;;) {
        // The live list is read first, before the cache is consulted at all.
        // That ordering is what makes the cache safe: it only ever skips the
        // waiting, never a voice that has since turned up. Check the cache
        // first and a language written off at second one stays written off for
        // the rest of the session, even once Chrome's remote voices arrive —
        // the `a voice that arrives after we gave up on it` smoke pass fails if
        // anyone reorders this.
        const voice = pickVoice(synth.getVoices(), lang);
        if (voice) {
          noVoiceFor.current.delete(lang);
          return voice;
        }
        if (noVoiceFor.current.has(lang) || Date.now() > deadline) {
          noVoiceFor.current.add(lang);
          return null;
        }
        await new Promise((done) => window.setTimeout(done, 150));
      }
    },
    [],
  );

  const cancel = useCallback(() => {
    window.speechSynthesis?.cancel();
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }
    setSpeaking(false);
  }, []);

  const speak = useCallback(
    async (text: string, lang: Lang): Promise<boolean> => {
      cancel();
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

      const synth = window.speechSynthesis;
      const voice = synth ? await findVoice(lang) : null;
      if (!synth || !voice) {
        // No voice for this language. The screen shows big text instead.
        setSpeaking(false);
        return false;
      }

      await new Promise<void>((resolve) => {
        const utterance = new SpeechSynthesisUtterance(text);
        utterance.voice = voice;
        utterance.lang = SPEECH_LOCALE[lang];
        utterance.rate = 0.9;
        utterance.onend = () => resolve();
        utterance.onerror = () => resolve();
        synth.speak(utterance);
      });

      setSpeaking(false);
      return true;
    },
    [cancel, findVoice, provider],
  );

  useEffect(() => cancel, [cancel]);

  // Only reported once the list has settled: "no voice yet" and "no voice on
  // this device" look identical for the first second, and only one of them is
  // worth telling anyone about.
  const missingVoices = (["hi", "kn", "en"] as Lang[]).filter(
    (lang) => provider === "browser" && settled && !pickVoice(voices, lang),
  );

  return { speak, cancel, speaking, missingVoices, voicesSettled: settled };
}
