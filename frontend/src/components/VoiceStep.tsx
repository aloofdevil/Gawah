// The shape every voice step shares: say the prompt out loud, show it large,
// listen, show what was heard, and always offer typing instead.
//
// Each step mounts its own recogniser (key it by step in the parent), so a new
// question never inherits the previous answer's transcript.

import { useEffect, useRef, useState } from "react";
import MicButton from "./MicButton";
import TranscriptBox from "./TranscriptBox";
import TypeInstead from "./TypeInstead";
import { useRecorder } from "../hooks/useRecorder";
import { useSTT } from "../hooks/useSTT";
import type { UseTTS } from "../hooks/useTTS";
import type { Lang } from "../types";

interface Props {
  /** Spoken aloud and shown large, in this party's language. */
  prompt: string;
  lang: Lang;
  tts: UseTTS;
  busy: boolean;
  /** Called with the final transcript, however it arrived. */
  onSubmit: (text: string) => void;
  /** Receives the recorded audio of a spoken answer, when there was one. */
  onAudio?: (blob: Blob) => void;
  multiline?: boolean;
  placeholder?: string;
  /** Start listening as soon as the prompt has been read out. */
  autoListen?: boolean;
  /** The answer was not understood last time — push the text field forward. */
  emphasiseTyping?: boolean;
  children?: React.ReactNode;
}

export default function VoiceStep({
  prompt,
  lang,
  tts,
  busy,
  onSubmit,
  onAudio,
  multiline,
  placeholder,
  autoListen = true,
  emphasiseTyping,
  children,
}: Props) {
  const recorder = useRecorder();
  const [spoken, setSpoken] = useState(false);

  const submitRef = useRef(onSubmit);
  submitRef.current = onSubmit;
  const audioRef = useRef(onAudio);
  audioRef.current = onAudio;

  const stt = useSTT((text) => {
    void recorder.stop().then((blob) => {
      if (blob && audioRef.current) audioRef.current(blob);
    });
    submitRef.current(text);
  });

  // Read the prompt out loud once, then open the mic.
  useEffect(() => {
    let cancelled = false;
    void tts.speak(prompt, lang).then((ok) => {
      if (cancelled) return;
      setSpoken(ok);
      if (autoListen && stt.supported) {
        void recorder.start();
        stt.start(lang);
      }
    });
    return () => {
      cancelled = true;
      tts.cancel();
      stt.stop();
    };
    // Mount only: the parent remounts this component for each new prompt.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function toggleMic() {
    if (stt.listening) {
      stt.stop();
      return;
    }
    stt.reset();
    void recorder.start();
    stt.start(lang);
  }

  const micState = busy ? "thinking" : stt.listening ? "listening" : "idle";

  return (
    <section className="rounded-2xl border border-stone-200 bg-white p-6 shadow-sm">
      <p className="mb-6 text-speak font-semibold leading-snug" lang={lang}>
        {prompt}
      </p>

      {!spoken && (
        <p className="mb-4 text-sm text-stone-500">
          No voice for this language on this device — please read it out.
        </p>
      )}

      <div className="flex flex-col items-center gap-4">
        <MicButton state={micState} disabled={!stt.supported} onClick={toggleMic} />
        <button
          type="button"
          onClick={() => void tts.speak(prompt, lang)}
          className="text-base text-teal-700 underline"
        >
          Say it again
        </button>
      </div>

      <div className="mt-5">
        <TranscriptBox
          transcript={stt.transcript}
          interim={stt.interim}
          listening={stt.listening}
        />
      </div>

      {stt.error && (
        <p className="mt-3 rounded-xl bg-amber-100 px-4 py-2 text-base text-amber-900">
          {stt.error}
        </p>
      )}

      {children}

      <TypeInstead
        busy={busy}
        multiline={multiline}
        placeholder={placeholder}
        noSpeech={!stt.supported}
        emphasise={emphasiseTyping}
        onSubmit={(text) => {
          stt.stop();
          submitRef.current(text);
        }}
      />
    </section>
  );
}
