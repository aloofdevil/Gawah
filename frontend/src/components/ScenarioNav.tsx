// Every agreement Gawah can witness, straight from the backend's catalogue — a
// new scenario there shows up here with no change to this file.
//
// Desktop: a sidebar with each scenario's icon, name and one-line description.
// Phone: a row of chips that scrolls sideways, so the step below stays in view.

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
      <h2 className="mb-1 text-sm font-semibold uppercase tracking-wide text-stone-500">
        {t("scenarios")}
      </h2>
      <p className="mb-3 hidden text-sm text-stone-500 lg:block">{t("scenariosHint")}</p>

      {!scenarios && !failed && <p className="text-sm text-stone-500">{t("loadingScenarios")}</p>}
      {failed && !scenarios && (
        <p className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900">{t("scenariosFailed")}</p>
      )}

      {scenarios && (
        <ul className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-2 lg:mx-0 lg:flex-col lg:overflow-visible lg:px-0">
          {scenarios.map((scenario) => {
            const current = scenario.id === active;
            return (
              <li key={scenario.id} className="shrink-0 lg:shrink">
                <button
                  type="button"
                  onClick={() => onPick(scenario.id)}
                  aria-current={current ? "true" : undefined}
                  data-scenario={scenario.id}
                  className={`flex min-h-11 w-full items-center gap-2 rounded-2xl border px-3 py-2 text-start
                              transition lg:items-start lg:gap-3 lg:px-4 lg:py-3 ${
                                current
                                  ? "border-teal-700 bg-teal-700 text-white shadow-sm"
                                  : "border-stone-200 bg-white text-stone-800 hover:border-teal-600"
                              }`}
                >
                  <span aria-hidden="true" className="text-xl lg:text-2xl">
                    {scenario.icon}
                  </span>
                  <span className="min-w-0">
                    <span className="block whitespace-nowrap text-base font-medium lg:whitespace-normal">
                      {scenario.name}
                    </span>
                    <span
                      className={`hidden text-sm leading-snug lg:block ${
                        current ? "text-teal-50" : "text-stone-500"
                      }`}
                    >
                      {scenario.description}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </nav>
  );
}
