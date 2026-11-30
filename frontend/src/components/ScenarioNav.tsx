// Every agreement Gawah can witness, straight from the backend's catalogue — a
// new scenario there shows up here with no change to this file.
//
// Desktop: an index down the side, each with its drawing; the current one sits
// on a raised sheet with a seal-red rule. Phone: a row of pills that scrolls
// sideways, so the step below stays in view.

import { useEffect, useRef } from "react";
import { useI18n } from "../i18n";
import type { Scenario } from "../types";
import { ScenarioIcon } from "./Icons";

interface Props {
  scenarios: Scenario[] | null;
  failed: boolean;
  active: string;
  onPick: (id: string) => void;
}

export default function ScenarioNav({ scenarios, failed, active, onPick }: Props) {
  const { t } = useI18n();
  const list = useRef<HTMLUListElement>(null);

  // On a phone the active pill may be off to the side (a resumed deal, a link
  // with ?scenario=): bring it into view without moving the page.
  useEffect(() => {
    const el = list.current?.querySelector<HTMLElement>('[aria-current="true"]');
    const box = list.current;
    if (!el || !box || box.scrollWidth <= box.clientWidth) return;
    box.scrollTo({ left: el.offsetLeft - box.clientWidth / 2 + el.clientWidth / 2, behavior: "smooth" });
  }, [active, scenarios]);

  return (
    <nav aria-label={t("scenarios")} className="lg:sticky lg:top-24 lg:self-start">
      <h2 className="eyebrow mb-1.5">{t("scenarios")}</h2>
      <p className="mb-4 hidden text-sm leading-snug text-muted lg:block">{t("scenariosHint")}</p>

      {!scenarios && !failed && (
        <>
          <p className="sr-only" role="status">
            {t("loadingScenarios")}
          </p>
          <NavSkeleton />
        </>
      )}
      {failed && !scenarios && <p className="note-warn text-sm">{t("scenariosFailed")}</p>}

      {scenarios && (
        <ul
          ref={list}
          className="no-scrollbar -mx-4 mt-2 flex gap-2 overflow-x-auto px-4 pb-1 lg:mx-0 lg:mt-0 lg:flex-col lg:gap-0.5
                     lg:overflow-visible lg:px-0 lg:pb-0"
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
                  className={`group relative flex min-h-11 w-full items-center gap-2.5 rounded-full border px-3.5 py-2 text-start
                              transition-[background-color,border-color,color] duration-200
                              lg:items-start lg:gap-3 lg:rounded-lg lg:border-transparent lg:px-3 lg:py-2.5 ${
                                current
                                  ? "border-seal/60 bg-seal-soft text-ink lg:bg-raised"
                                  : "border-line-strong text-muted hover:border-muted/60 hover:text-ink lg:hover:bg-surface"
                              }`}
                >
                  {current && (
                    <span aria-hidden="true" className="absolute inset-y-2.5 start-0 hidden w-0.5 rounded-full bg-seal lg:block" />
                  )}
                  <span
                    className={`grid shrink-0 place-items-center transition-colors lg:mt-0.5 lg:h-8 lg:w-8 lg:rounded-md lg:border ${
                      current
                        ? "text-seal-ink lg:border-seal/40 lg:bg-seal-soft"
                        : "lg:border-line-strong lg:bg-surface group-hover:text-ink"
                    }`}
                  >
                    <ScenarioIcon id={scenario.id} emoji={scenario.icon} className="h-[1.1rem] w-[1.1rem]" />
                  </span>
                  <span className="min-w-0">
                    <span className="block whitespace-nowrap text-[0.95rem] font-medium leading-snug lg:whitespace-normal">
                      {scenario.name}
                    </span>
                    <span
                      className={`hidden text-[0.8rem] leading-snug lg:block ${current ? "text-muted" : "text-muted/80"}`}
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

function NavSkeleton() {
  return (
    <div className="flex gap-2 lg:flex-col" aria-hidden="true">
      {Array.from({ length: 5 }, (_, i) => (
        <span
          key={i}
          className="h-11 w-36 shrink-0 animate-shimmer rounded-full bg-[linear-gradient(90deg,rgb(var(--surface)),rgb(var(--raised)),rgb(var(--surface)))]
                     bg-[length:200%_100%] lg:h-14 lg:w-full lg:rounded-lg"
        />
      ))}
    </div>
  );
}
