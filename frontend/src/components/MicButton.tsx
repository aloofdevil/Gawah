// One big target. Idle, listening, thinking — readable at arm's length.
// Idle is the brightest thing on the card, because speaking is what to do next;
// listening fills it with the seal red and lets two slow rings drift outward,
// so an open mic is obvious without flashing.

import Spinner from "./Spinner";
import { useI18n } from "../i18n";
import type { UiKey } from "../i18n";

export type MicState = "idle" | "listening" | "thinking";

interface Props {
  state: MicState;
  disabled?: boolean;
  onClick: () => void;
  label?: string;
}

const FACE: Record<MicState, { text: UiKey; className: string }> = {
  idle: {
    text: "micIdle",
    className:
      "bg-ink text-paper shadow-[0_0_0_8px_rgb(var(--ink)/0.06),0_12px_32px_-8px_rgb(0_0_0/0.9)] hover:scale-[1.03] hover:bg-white",
  },
  listening: {
    text: "micListening",
    className: "bg-seal text-white shadow-[0_0_0_8px_rgb(var(--seal)/0.15),0_12px_40px_-6px_rgb(var(--seal)/0.6)]",
  },
  thinking: { text: "micThinking", className: "border border-line-strong bg-raised text-muted" },
};

export default function MicButton({ state, disabled, onClick, label }: Props) {
  const { t } = useI18n();
  const face = { ...FACE[state], text: t(FACE[state].text) };
  const listening = state === "listening";
  return (
    <div className="flex flex-col items-center gap-3">
      <div className="relative grid h-36 w-36 place-items-center">
        {listening && (
          <>
            <span aria-hidden="true" className="absolute inset-2 animate-ring rounded-full border border-seal" />
            <span
              aria-hidden="true"
              className="absolute inset-2 animate-ring rounded-full border border-seal/60"
              style={{ animationDelay: "1.3s" }}
            />
          </>
        )}
        <button
          type="button"
          onClick={onClick}
          disabled={disabled || state === "thinking"}
          aria-label={label ?? face.text}
          className={`relative flex h-28 w-28 items-center justify-center rounded-full transition-[background-color,box-shadow,transform]
                      duration-300 active:scale-95 disabled:border disabled:border-line disabled:bg-raised disabled:text-muted
                      disabled:shadow-none ${face.className}`}
        >
          {state === "thinking" ? (
            <Spinner className="h-10 w-10 border-2" />
          ) : listening ? (
            <LevelBars />
          ) : (
            <MicIcon />
          )}
        </button>
      </div>
      <span className={`text-base font-medium transition-colors ${listening ? "text-seal-ink" : "text-ink/80"}`}>
        {label ?? face.text}
      </span>
    </div>
  );
}

function MicIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      className="h-10 w-10"
      aria-hidden="true"
    >
      <rect x="9" y="2.5" width="6" height="12" rx="3" />
      <path d="M5 11a7 7 0 0 0 14 0" />
      <path d="M12 18v3.5" />
    </svg>
  );
}

/** Four thin bars that rise and fall while the mic is open. */
function LevelBars() {
  return (
    <span className="flex h-10 items-center gap-1.5" aria-hidden="true">
      {[0, 200, 400, 100].map((delay, i) => (
        <span
          key={i}
          className="block h-9 w-1 animate-bar rounded-full bg-current"
          style={{ animationDelay: `${delay}ms` }}
        />
      ))}
    </span>
  );
}
