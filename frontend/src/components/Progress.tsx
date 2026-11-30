// Where we are in the deal. Named steps, not a bare bar: people should be able
// to see that consent comes before terms, and that nothing is sealed yet.
//
// One short segment per step, gathered into the five phases of the journey.
// During a correction the trail turns seal-red back to the readback.

import { progressIndex, PROGRESS_STEPS, STEP_LABEL } from "../flow";
import type { Step } from "../flow";
import { useI18n } from "../i18n";

// Setup · consent · speak · read back and confirm · sealed.
const PHASES: Step[][] = [
  ["SETUP"],
  ["CONSENT_A", "CONSENT_B"],
  ["SPEAK", "CLARIFY"],
  ["READBACK_A", "CONFIRM_A", "READBACK_B", "CONFIRM_B"],
  ["SEALED"],
];

export default function Progress({ step }: { step: Step }) {
  const { t } = useI18n();
  const index = progressIndex(step);
  const total = PROGRESS_STEPS.length - 1;
  const percent = Math.round((index / total) * 100);
  const correcting = step === "CORRECTION";
  const stopped = step === "STOPPED";

  return (
    <div className="mb-6">
      <div className="mb-2.5 flex items-baseline justify-between gap-3 text-sm">
        <span className={`font-medium ${correcting ? "text-seal-ink" : "text-ink"}`}>{t(STEP_LABEL[step])}</span>
        {!stopped && (
          <span className={`whitespace-nowrap font-mono text-xs tabular-nums ${correcting ? "text-seal-ink" : "text-muted"}`}>
            {correcting ? t("fixingTerm") : t("stepOf", { i: index + 1, n: total + 1 })}
          </span>
        )}
      </div>
      <div
        className="flex gap-1.5"
        role="progressbar"
        aria-valuenow={percent}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={t("progressLabel")}
      >
        {PHASES.map((phase) => (
            <div key={phase[0]} className="flex min-w-0 gap-0.5" style={{ flexGrow: phase.length, flexBasis: 0 }}>
                {phase.map((s) => {
                  const i = PROGRESS_STEPS.indexOf(s);
                  const done = !stopped && i <= index;
                  const here = !stopped && i === index;
                  return (
                    <span
                      key={s}
                      className={`h-1 flex-1 rounded-full transition-colors duration-500 ${
                        !done
                          ? "bg-line-strong"
                          : correcting || s === "SEALED"
                            ? "bg-seal"
                            : here
                              ? "bg-ink"
                              : "bg-ink/50"
                      }`}
                    />
                  );
                })}
            </div>
        ))}
      </div>
    </div>
  );
}
