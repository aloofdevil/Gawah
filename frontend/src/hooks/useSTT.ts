// Browser speech-to-text (Chrome Web Speech API). Keyless mode depends on this.
// Auto-stops after ~2 s of silence and hands the final text to onFinal, so a
// person can just talk and stop talking.

import { useCallback, useEffect, useRef, useState } from "react";
import { SPEECH_LOCALE } from "../types";
import type { Lang } from "../types";

const SILENCE_MS = 2000;
// How long the mic waits for someone to START talking. The 2 s silence rule
// only applies once they have: armed from the moment the mic opened, it closed
// the mic before a person who paused to think after the question had said a
// word, and "the mic does not hear me" was the result.
const START_GRACE_MS = 8000;

function recognitionCtor(): typeof SpeechRecognition | null {
  if (typeof window === "undefined") return null;
  return window.SpeechRecognition ?? window.webkitSpeechRecognition ?? null;
}

export interface UseSTT {
  /** Start listening in this language. */
  start: (lang: Lang) => void;
  /** Stop listening now; whatever was heard is delivered to onFinal. */
  stop: () => void;
  /** Clear the visible transcript before the next question. */
  reset: () => void;
  /** Final text heard so far in this turn. */
  transcript: string;
  /** Words still being revised by the recogniser. */
  interim: string;
  listening: boolean;
  /** False in Firefox and Safari — screens must offer typing instead. */
  supported: boolean;
  error: string | null;
}

export interface UseSTTOptions {
  /**
   * The session ended having returned nothing, and no error — Chrome heard
   * audio and gave up. The person is told; a caller with another way to
   * transcribe the recording can try it.
   */
  onNothing?: () => void;
}

export function useSTT(onFinal: (text: string) => void, options: UseSTTOptions = {}): UseSTT {
  const [transcript, setTranscript] = useState("");
  const [interim, setInterim] = useState("");
  const [listening, setListening] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const recognitionRef = useRef<SpeechRecognition | null>(null);
  const silenceTimer = useRef<number | null>(null);
  const finalRef = useRef("");
  // One transcript per listening session. Both an auto-stop and an explicit
  // stop() can end the same session, and a screen that unmounts stops it too —
  // without this, the last answer gets submitted twice.
  const deliveredRef = useRef(false);
  // Whether this session already told the person something went wrong, so a
  // silent end does not overwrite a more specific message.
  const saidSomethingRef = useRef(false);
  // Keep the latest callback without restarting recognition on every render.
  const onFinalRef = useRef(onFinal);
  onFinalRef.current = onFinal;
  const onNothingRef = useRef(options.onNothing);
  onNothingRef.current = options.onNothing;

  const supported = recognitionCtor() !== null;

  const clearSilenceTimer = useCallback(() => {
    if (silenceTimer.current !== null) {
      window.clearTimeout(silenceTimer.current);
      silenceTimer.current = null;
    }
  }, []);

  const stop = useCallback(() => {
    clearSilenceTimer();
    recognitionRef.current?.stop();
  }, [clearSilenceTimer]);

  const reset = useCallback(() => {
    finalRef.current = "";
    deliveredRef.current = false;
    saidSomethingRef.current = false;
    setTranscript("");
    setInterim("");
    setError(null);
  }, []);

  const start = useCallback(
    (lang: Lang) => {
      const Ctor = recognitionCtor();
      if (!Ctor) {
        setError("This browser cannot listen. Use Chrome, or type below.");
        return;
      }
      // Starting twice throws; stop the old session first.
      recognitionRef.current?.abort();

      finalRef.current = "";
      deliveredRef.current = false;
      saidSomethingRef.current = false;
      setTranscript("");
      setInterim("");
      setError(null);

      const recognition = new Ctor();
      recognition.lang = SPEECH_LOCALE[lang];
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.maxAlternatives = 1;

      const armSilenceTimer = (ms = SILENCE_MS) => {
        clearSilenceTimer();
        silenceTimer.current = window.setTimeout(() => {
          recognition.stop();
        }, ms);
      };

      recognition.onstart = () => {
        setListening(true);
        armSilenceTimer(START_GRACE_MS);
      };

      recognition.onresult = (event) => {
        let pending = "";
        for (let i = event.resultIndex; i < event.results.length; i += 1) {
          const result = event.results[i];
          const text = result[0].transcript;
          if (result.isFinal) {
            finalRef.current = `${finalRef.current} ${text}`.trim();
          } else {
            pending += text;
          }
        }
        setTranscript(finalRef.current);
        setInterim(pending);
        armSilenceTimer();
      };

      recognition.onerror = (event) => {
        clearSilenceTimer();
        setListening(false);
        if (event.error !== "aborted") saidSomethingRef.current = true;
        if (event.error === "no-speech") {
          setError("I did not hear anything. Try again, or type below.");
        } else if (event.error === "not-allowed" || event.error === "service-not-allowed") {
          setError("The microphone is blocked. Allow it, or type below.");
        } else if (event.error === "audio-capture") {
          setError("Another app is using the microphone. Close it and tap the mic, or type below.");
        } else if (event.error === "network") {
          setError("Chrome could not reach its speech service. Check the internet, or type below.");
        } else if (event.error === "language-not-supported") {
          setError("Chrome cannot listen in this language here. Please type below.");
        } else if (event.error !== "aborted") {
          setError(`The microphone stopped working (${event.error}). You can type below.`);
        }
      };

      recognition.onend = () => {
        clearSilenceTimer();
        setListening(false);
        setInterim("");
        const heard = finalRef.current.trim();
        if (heard && !deliveredRef.current) {
          deliveredRef.current = true;
          onFinalRef.current(heard);
          return;
        }
        // A session can end having heard speech and still return nothing, with
        // no error of any kind — seen in real Chrome with no on-device model for
        // the language. Without this the mic just goes quiet and the person is
        // left guessing whether it is still their turn.
        if (!heard && !deliveredRef.current && !saidSomethingRef.current) {
          saidSomethingRef.current = true;
          setError("I did not catch that. Try again, or type below.");
          onNothingRef.current?.();
        }
      };

      recognitionRef.current = recognition;
      try {
        recognition.start();
      } catch {
        setError("Could not start listening. Try again, or type below.");
      }
    },
    [clearSilenceTimer],
  );

  useEffect(() => {
    return () => {
      clearSilenceTimer();
      recognitionRef.current?.abort();
    };
  }, [clearSilenceTimer]);

  return { start, stop, reset, transcript, interim, listening, supported, error };
}
