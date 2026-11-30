// The shape every voice step shares: say the prompt out loud, show it large,
// listen, show what was heard, and always offer typing instead.
//
// Each step mounts its own recogniser (key it by step in the parent), so a new
// question never inherits the previous answer's transcript.

import { useContext, useEffect, useRef, useState } from "react";
import MicButton from "./MicButton";
import TranscriptBox from "./TranscriptBox";
import TypeInstead from "./TypeInstead";
import { Alert, Speaker } from "./Icons";
import { useRecorder } from "../hooks/useRecorder";
import { useSTT } from "../hooks/useSTT";
import { transcribeOnServer } from "../api";
import { ServerSttContext } from "../speechConfig";
import { useI18n } from "../i18n";
import { langProps, LANGUAGES } from "../i18n/languages";
import type { UseTTS } from "../hooks/useTTS";
import type { Lang, PartyId } from "../types";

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
  /** Whose turn it is: shown as a badge in that party's colour. */
  speaker?: { name: string; party: PartyId };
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
  speaker,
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
    <section className="card relative animate-fade overflow-hidden p-5 sm:p-7">
      {/* A hairline of seal red along the top edge while the mic is open. */}
      <span
        aria-hidden="true"
        className={`absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-seal to-transparent transition-opacity duration-500 ${
          stt.listening ? "opacity-100" : "opacity-0"
        }`}
      />
      <div className="mb-5 flex items-center gap-3">
        {speaker && <SpeakerBadge name={speaker.name} party={speaker.party} lang={lang} />}
        <SpeakingWave on={tts.speaking} />
      </div>

      <p
        className="mb-6 text-[1.6rem] font-medium leading-[1.3] tracking-tight text-ink sm:text-[1.85rem]"
        {...langProps(lang)}
      >
        {prompt}
      </p>

      {spoken === false && (
        <p className="mb-4 flex items-center gap-2 text-sm text-muted">
          <Speaker className="h-4 w-4 shrink-0" />
          {t("noVoice")}
        </p>
      )}

      <div className="flex flex-col items-center gap-1 rounded-xl border border-line bg-paper/40 pb-3 pt-5">
        <MicButton state={micState} disabled={!stt.supported} onClick={toggleMic} />
        <button type="button" onClick={() => void tts.speak(prompt, lang)} className="btn-link no-underline">
          <Speaker className="h-4 w-4" />
          <span className="underline decoration-line-strong underline-offset-4">{t("sayAgain")}</span>
        </button>
      </div>

      <div className="mt-4">
        <TranscriptBox
          transcript={stt.transcript}
          interim={stt.interim}
          listening={stt.listening}
        />
      </div>

      {stt.error && (
        <p className="note-warn mt-3">
          <Alert className="mt-0.5 h-5 w-5 shrink-0" />
          <span>{stt.error}</span>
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

const NATIVE = Object.fromEntries(LANGUAGES.map((l) => [l.code, l.native])) as Record<Lang, string>;

/** Whose turn it is: "A  Suresh · हिंदी". A is a filled square, B an outlined one. */
export function SpeakerBadge({ name, party, lang }: { name: string; party: PartyId; lang: Lang }) {
  const a = party === "a";
  return (
    <span className="inline-flex min-w-0 items-center gap-2.5 rounded-full border border-line-strong bg-raised/60 py-1 pe-3.5 ps-1 text-sm">
      <span aria-hidden="true" className={`${a ? "party-a" : "party-b"} h-6 w-6 rounded-full text-xs`}>
        {a ? "A" : "B"}
      </span>
      <span className="truncate font-medium text-ink" dir="auto">
        {name}
      </span>
      <span aria-hidden="true" className="h-3 w-px bg-line-strong" />
      <span className="whitespace-nowrap text-muted">{NATIVE[lang]}</span>
    </span>
  );
}

/** A quiet wave at the end of the line while the prompt is being read aloud. */
function SpeakingWave({ on }: { on: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={`ms-auto flex h-4 items-center gap-[3px] transition-opacity duration-500 ${on ? "opacity-100" : "opacity-0"}`}
    >
      {[0, 150, 300, 450].map((delay) => (
        <span
          key={delay}
          className={`block h-4 w-[2px] rounded-full bg-ink/70 ${on ? "animate-bar" : ""}`}
          style={{ animationDelay: `${delay}ms` }}
        />
      ))}
    </span>
  );
}
