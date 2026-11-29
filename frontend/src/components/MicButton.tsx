// One big target. Idle, listening, thinking — readable at arm's length.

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
  idle: { text: "micIdle", className: "bg-teal-700 hover:bg-teal-800" },
  listening: { text: "micListening", className: "bg-red-600 animate-pulse" },
  thinking: { text: "micThinking", className: "bg-stone-500" },
};

export default function MicButton({ state, disabled, onClick, label }: Props) {
  const { t } = useI18n();
  const face = { ...FACE[state], text: t(FACE[state].text) };
  return (
    <div className="flex flex-col items-center gap-3">
      <button
        type="button"
        onClick={onClick}
        disabled={disabled || state === "thinking"}
        aria-label={label ?? face.text}
        className={`flex h-32 w-32 items-center justify-center rounded-full text-white shadow-lg
                    transition disabled:bg-stone-300 ${face.className}`}
      >
        {state === "thinking" ? (
          <Spinner className="h-12 w-12 border-4" />
        ) : (
          <MicIcon listening={state === "listening"} />
        )}
      </button>
      <span className="text-base text-stone-600">{label ?? face.text}</span>
    </div>
  );
}

function MicIcon({ listening }: { listening: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      className="h-14 w-14"
      aria-hidden="true"
    >
      <rect x="9" y="2.5" width="6" height="12" rx="3" fill={listening ? "currentColor" : "none"} />
      <path d="M5 11a7 7 0 0 0 14 0" />
      <path d="M12 18v3.5" />
    </svg>
  );
}
