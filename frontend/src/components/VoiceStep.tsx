// The shape every voice step shares: say the prompt out loud, show it large,
// listen, show what was heard, and always offer typing instead.
//
// Each step mounts its own recogniser (key it by step in the parent), so a new
// question never inherits the previous answer's transcript.

import { useContext, useEffect, useRef, useState } from "react";
import MicButton from "./MicButton";
import TranscriptBox from "./TranscriptBox";
import TypeInstead from "./TypeInstead";
import { useRecorder } from "../hooks/useRecorder";
import { useSTT } from "../hooks/useSTT";
import { transcribeOnServer } from "../api";
import { ServerSttContext } from "../speechConfig";
import { useI18n } from "../i18n";
import { langProps } from "../i18n/languages";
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
  const { t } = useI18n();
  // null until the prompt has been read out or found to have no voice. False
  // from the start would put "no voice for this language" on screen for as
  // long as the voice is reading the question aloud — on every step.
  const [spoken, setSpoken] = useState<boolean | null>(null);

  const submitRef = useRef(onSubmit);
  submitRef.current = onSubmit;
  const audioRef = useRef(onAudio);
  audioRef.current = onAudio;

  const serverStt = useContext(ServerSttContext);
  // Android Chrome gives the microphone to one taker at a time: with the
  // recorder holding it, the recogniser hears nothing. The recording is only
  // for the receipt's audio hash, so there the words win. With server STT the
  // recording IS the words, so it is kept.
  const record = serverStt || !/Android/i.test(navigator.userAgent);
  const [transcribing, setTranscribing] = useState(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  /**
   * With a server that can transcribe: send the recording and prefer its text,
   * falling back to what Chrome heard. `heard` is null when Chrome returned
   * nothing — then the server is the only chance before asking again.
   */
  // Every way of answering bumps this, so a server transcript that comes back
  // after the person typed an answer, or started speaking again, is dropped
  // instead of being submitted on top.
  const attempt = useRef(0);

  async function viaServer(heard: string | null) {
    const mine = (attempt.current += 1);
    const blob = await recorder.stop();
    if (blob && audioRef.current) audioRef.current(blob);
    let text = heard;
    if (blob) {
      setTranscribing(true);
      const server = await transcribeOnServer(blob, lang);
      if (!mounted.current) return;
      setTranscribing(false);
      if (server) text = server;
    }
    if (mine !== attempt.current) return; // answered another way meanwhile
    if (!text) return; // Chrome's "I did not catch that" stays on screen.
    if (!heard) stt.reset(); // rescued: that message is no longer true
    submitRef.current(text);
  }

  const stt = useSTT(
    (text) => {
      if (serverStt) {
        void viaServer(text);
        return;
      }
      void recorder.stop().then((blob) => {
        if (blob && audioRef.current) audioRef.current(blob);
      });
      submitRef.current(text);
    },
    {
      onNothing: () => {
        if (serverStt) void viaServer(null);
      },
    },
  );

  // Read the prompt out loud once, then open the mic.
  useEffect(() => {
    let cancelled = false;
    void tts.speak(prompt, lang).then((ok) => {
      if (cancelled) return;
      setSpoken(ok);
      if (autoListen && stt.supported) {
        if (record) void recorder.start();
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
    attempt.current += 1;
    stt.reset();
    if (record) void recorder.start();
    stt.start(lang);
  }

  const micState = busy || transcribing ? "thinking" : stt.listening ? "listening" : "idle";

  return (
    <section className="rounded-2xl border border-stone-200 bg-white p-6 shadow-sm">
      <p className="mb-6 text-speak font-semibold leading-snug" {...langProps(lang)}>
        {prompt}
      </p>

      {spoken === false && (
        <p className="mb-4 text-sm text-stone-500">{t("noVoice")}</p>
      )}

      <div className="flex flex-col items-center gap-4">
        <MicButton state={micState} disabled={!stt.supported} onClick={toggleMic} />
        <button
          type="button"
          onClick={() => void tts.speak(prompt, lang)}
          className="min-h-11 px-4 text-base text-teal-700 underline"
        >
          {t("sayAgain")}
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
          attempt.current += 1;
          stt.stop();
          submitRef.current(text);
        }}
      />
    </section>
  );
}
