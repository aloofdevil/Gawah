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

export function useTTS(provider: "browser" | "sarvam"): UseTTS {
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [speaking, setSpeaking] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    if (typeof window === "undefined" || !window.speechSynthesis) return;
    const load = () => setVoices(window.speechSynthesis.getVoices());
    load();
    // Chrome fills the list asynchronously.
    window.speechSynthesis.addEventListener("voiceschanged", load);
    return () => window.speechSynthesis.removeEventListener("voiceschanged", load);
  }, []);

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
      const voice = synth ? pickVoice(voices, lang) : null;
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
    [cancel, provider, voices],
  );

  useEffect(() => cancel, [cancel]);

  const missingVoices = (["hi", "kn", "en"] as Lang[]).filter(
    (lang) => provider === "browser" && voices.length > 0 && !pickVoice(voices, lang),
  );

  return { speak, cancel, speaking, missingVoices };
}
