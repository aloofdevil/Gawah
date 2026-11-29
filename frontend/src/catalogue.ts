// The scenario catalogue, fetched once per language and shared by every screen.
// The backend is the only source of scenarios: adding one there adds it here.

import { useEffect, useState } from "react";
import { getScenarios } from "./api";
import type { Lang, Scenario, ScenarioField, TermValue } from "./types";

const cache = new Map<Lang, Promise<Scenario[]>>();

export function loadScenarios(lang: Lang): Promise<Scenario[]> {
  let pending = cache.get(lang);
  if (!pending) {
    pending = getScenarios(lang).catch((error: unknown) => {
      cache.delete(lang); // let the next screen try again
      throw error;
    });
    cache.set(lang, pending);
  }
  return pending;
}

export interface CatalogueState {
  scenarios: Scenario[] | null;
  failed: boolean;
}

export function useScenarios(lang: Lang): CatalogueState {
  const [state, setState] = useState<CatalogueState>({ scenarios: null, failed: false });
  useEffect(() => {
    let live = true;
    loadScenarios(lang)
      .then((scenarios) => live && setState({ scenarios, failed: false }))
      .catch(() => live && setState((s) => ({ scenarios: s.scenarios, failed: true })));
    return () => {
      live = false;
    };
  }, [lang]);
  return state;
}

export function findField(scenarios: Scenario[] | null, id: string): ScenarioField | undefined {
  for (const scenario of scenarios ?? []) {
    const field = scenario.fields.find((f) => f.id === id);
    if (field) return field;
  }
  return undefined;
}

/** A term's value as the catalogue labels it: true -> "Yes", "friday" -> "Friday". */
export function showValue(field: ScenarioField | undefined, value: TermValue | undefined): string {
  if (value === null || value === undefined) return "";
  const option = field?.options.find((o) => o.value === value);
  if (option) return option.label;
  if (field?.kind === "money" && typeof value === "number") return `₹${value}`;
  return String(value);
}
