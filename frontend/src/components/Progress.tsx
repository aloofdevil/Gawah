// Where we are in the deal. Named steps, not a bare bar: people should be able
// to see that consent comes before terms, and that nothing is sealed yet.

import { progressIndex, PROGRESS_STEPS, STEP_LABEL } from "../flow";
import type { Step } from "../flow";

export default function Progress({ step }: { step: Step }) {
  const index = progressIndex(step);
  const total = PROGRESS_STEPS.length - 1;
  const percent = Math.round((index / total) * 100);
  const correcting = step === "CORRECTION";

  return (
    <div className="mb-5">
      <div
        className="h-2 w-full overflow-hidden rounded-full bg-stone-200"
        role="progressbar"
        aria-valuenow={percent}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label="Deal progress"
      >
        <div
          className={`h-full rounded-full transition-all duration-300 ${
            correcting ? "bg-amber-500" : "bg-teal-600"
          }`}
          style={{ width: `${percent}%` }}
        />
      </div>
      <p className="mt-1 flex justify-between text-sm text-stone-500">
        <span>{STEP_LABEL[step]}</span>
        {step !== "STOPPED" && (
          <span>
            {correcting ? "fixing a term" : `step ${index + 1} of ${total + 1}`}
          </span>
        )}
      </p>
    </div>
  );
}
