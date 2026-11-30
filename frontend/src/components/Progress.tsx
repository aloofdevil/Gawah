// Where we are in the deal. Named steps, not a bare bar: people should be able
// to see that consent comes before terms, and that nothing is sealed yet.

import { progressIndex, PROGRESS_STEPS, STEP_LABEL } from "../flow";
import type { Step } from "../flow";
import { useI18n } from "../i18n";

export default function Progress({ step }: { step: Step }) {
  const { t } = useI18n();
  const index = progressIndex(step);
  const total = PROGRESS_STEPS.length - 1;
  const percent = Math.round((index / total) * 100);
  const correcting = step === "CORRECTION";

  return (
    <div className="mb-6">
      <div className="mb-2 flex items-baseline justify-between gap-3 text-sm">
        <span className="font-medium text-ink">{t(STEP_LABEL[step])}</span>
        {step !== "STOPPED" && (
          <span className={`whitespace-nowrap tabular-nums ${correcting ? "text-seal-ink" : "text-muted"}`}>
            {correcting ? t("fixingTerm") : t("stepOf", { i: index + 1, n: total + 1 })}
          </span>
        )}
      </div>
      <div
        className="h-px w-full bg-line"
        role="progressbar"
        aria-valuenow={percent}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={t("progressLabel")}
      >
        <div
          className={`h-px transition-[width] duration-700 ease-out ${correcting ? "bg-seal" : "bg-ink"}`}
          style={{ width: `${Math.max(percent, 2)}%` }}
        />
      </div>
    </div>
  );
}
