// One big target. Idle, listening, thinking — readable at arm's length.
// Idle is a quiet outlined ring; listening fills it with the seal red and lets
// one slow ring drift outward, so an open mic is obvious without flashing.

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
  idle: { text: "micIdle", className: "border border-muted/60 bg-sunk text-ink hover:border-ink hover:bg-brand-soft" },
  listening: { text: "micListening", className: "border border-seal bg-seal text-white" },
  thinking: { text: "micThinking", className: "border border-line bg-sunk text-muted" },
};

export default function MicButton({ state, disabled, onClick, label }: Props) {
  const { t } = useI18n();
  const face = { ...FACE[state], text: t(FACE[state].text) };
  const listening = state === "listening";
  return (
    <div className="flex flex-col items-center gap-3">
      <div className="relative grid h-32 w-32 place-items-center">
        {listening && (
          <span aria-hidden="true" className="absolute inset-0 animate-ring rounded-full border border-seal" />
        )}
        <button
          type="button"
          onClick={onClick}
          disabled={disabled || state === "thinking"}
          aria-label={label ?? face.text}
          className={`relative flex h-28 w-28 items-center justify-center rounded-full transition-colors duration-300
                      disabled:border-line disabled:bg-sunk disabled:text-muted ${face.className}`}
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
      <span className={`text-base transition-colors ${listening ? "text-seal-ink" : "text-muted"}`}>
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
      strokeWidth={1.5}
      strokeLinecap="round"
      className="h-11 w-11"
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
