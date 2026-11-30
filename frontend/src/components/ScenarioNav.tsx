// Every agreement Gawah can witness, straight from the backend's catalogue — a
// new scenario there shows up here with no change to this file.
//
// Desktop: a plain index down the side, the current one marked by a rule.
// Phone: a row of tabs that scrolls sideways, so the step below stays in view.

import { useI18n } from "../i18n";
import type { Scenario } from "../types";

interface Props {
  scenarios: Scenario[] | null;
  failed: boolean;
  active: string;
  onPick: (id: string) => void;
}

export default function ScenarioNav({ scenarios, failed, active, onPick }: Props) {
  const { t } = useI18n();

  return (
    <nav aria-label={t("scenarios")} className="lg:sticky lg:top-20 lg:self-start">
      <h2 className="label mb-1">{t("scenarios")}</h2>
      <p className="mb-4 hidden text-sm leading-snug text-muted/80 lg:block">{t("scenariosHint")}</p>

      {!scenarios && !failed && <p className="text-sm text-muted">{t("loadingScenarios")}</p>}
      {failed && !scenarios && <p className="note-warn text-sm">{t("scenariosFailed")}</p>}

      {scenarios && (
        <ul
          className="no-scrollbar -mx-4 flex overflow-x-auto border-b border-line px-4
                     lg:mx-0 lg:flex-col lg:overflow-visible lg:border-b-0 lg:border-s lg:px-0"
        >
          {scenarios.map((scenario) => {
            const current = scenario.id === active;
            return (
              <li key={scenario.id} className="shrink-0 lg:shrink">
                <button
                  type="button"
                  onClick={() => onPick(scenario.id)}
                  aria-current={current ? "true" : undefined}
                  data-scenario={scenario.id}
                  className={`-mb-px flex min-h-11 w-full flex-col justify-center border-b-2 px-3 py-2 text-start transition-colors
                              lg:-ms-px lg:mb-0 lg:border-b-0 lg:border-s-2 lg:px-4 ${
                                current
                                  ? "border-seal text-ink"
                                  : "border-transparent text-muted hover:text-ink lg:hover:border-muted"
                              }`}
                >
                  <span className="block whitespace-nowrap text-base font-medium lg:whitespace-normal">
                    {scenario.name}
                  </span>
                  <span className="hidden text-sm leading-snug text-muted lg:block">{scenario.description}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </nav>
  );
}
