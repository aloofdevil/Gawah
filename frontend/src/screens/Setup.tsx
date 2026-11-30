// Who is making the deal, in which language, for which kind of agreement. The
// scenario card says up front what will be recorded, so nobody is surprised by
// the questions that follow.

import { useState } from "react";
import Spinner from "../components/Spinner";
import { useI18n } from "../i18n";
import { LANG_CODES, LANG_LABEL } from "../i18n/languages";
import type { CreateDealRequest, Lang, Scenario } from "../types";

interface Props {
  busy: boolean;
  /** The scenario picked in the menu; null while the catalogue loads. */
  scenario: Scenario | null;
  onStart: (body: CreateDealRequest) => void;
}

export default function Setup({ busy, scenario, onStart }: Props) {
  const { t } = useI18n();
  const [nameA, setNameA] = useState("");
  const [langA, setLangA] = useState<Lang>("hi");
  const [nameB, setNameB] = useState("");
  const [langB, setLangB] = useState<Lang>("kn");

  const ready = nameA.trim().length > 0 && nameB.trim().length > 0;

  function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!ready || busy) return;
    onStart({
      name_a: nameA.trim(),
      lang_a: langA,
      name_b: nameB.trim(),
      lang_b: langB,
      deal_type: scenario?.id ?? "wage",
    });
  }

  return (
    <form onSubmit={submit} className="animate-fade">
      <h1 className="max-w-[18ch] text-4xl font-semibold leading-[1.1] tracking-tight text-ink sm:text-5xl">
        {t("tagline")}
      </h1>

      {scenario && (
        <section className="mt-8 border-y border-line py-6">
          <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
            <h2 className="text-2xl font-semibold text-ink">{scenario.name}</h2>
            <p className="text-sm text-muted">
              {scenario.roles.a.label} · {scenario.roles.b.label}
            </p>
          </div>
          <p className="mt-1 text-base leading-snug text-muted">{scenario.description}</p>

          <p className="label mt-6">{t("whatWillBeAgreed")}</p>
          <ul className="mt-2 flex flex-wrap gap-x-5 gap-y-2 text-base text-ink">
            {scenario.fields.map((field) => (
              <li key={field.id} className="flex items-center gap-2">
                <span aria-hidden="true" className="h-1 w-1 rounded-full bg-seal" />
                {field.label}
              </li>
            ))}
          </ul>

          <HowItWorks />
        </section>
      )}

      <p className="mt-8 text-lg leading-snug text-muted">{t("setupIntro")}</p>

      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <PartyFields
          party="a"
          heading={t("speaksTerms", { role: scenario?.roles.a.label ?? "" })}
          namePlaceholder={t("namePlaceholderA")}
          name={nameA}
          lang={langA}
          onName={setNameA}
          onLang={setLangA}
        />

        <PartyFields
          party="b"
          heading={t("agrees", { role: scenario?.roles.b.label ?? "" })}
          namePlaceholder={t("namePlaceholderB")}
          name={nameB}
          lang={langB}
          onName={setNameB}
          onLang={setLangB}
        />
      </div>

      <button type="submit" disabled={!ready || busy} className="btn-primary mt-6 w-full py-5 text-xl">
        {busy ? (
          <span className="inline-flex items-center gap-3">
            <Spinner /> {t("starting")}
          </span>
        ) : (
          t("startDeal")
        )}
      </button>
    </form>
  );
}

/** Consent, speak, read back, seal: the whole journey on one line. */
function HowItWorks() {
  const { t } = useI18n();
  const steps = ["stepConsent", "stepSpeak", "stepReadback", "stepSealed"] as const;
  return (
    <ol className="mt-6 grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-4">
      {steps.map((key, i) => (
        <li key={key} className="min-w-0 border-t border-line pt-2">
          <span className={`block font-mono text-xs ${i === steps.length - 1 ? "text-seal-ink" : "text-muted"}`}>
            {i + 1}
          </span>
          <span className="block truncate text-sm text-ink">{t(key)}</span>
        </li>
      ))}
    </ol>
  );
}

interface PartyFieldsProps {
  party: "a" | "b";
  heading: string;
  namePlaceholder: string;
  name: string;
  lang: Lang;
  onName: (value: string) => void;
  onLang: (value: Lang) => void;
}

function PartyFields({ party, heading, namePlaceholder, name, lang, onName, onLang }: PartyFieldsProps) {
  const { t } = useI18n();
  const a = party === "a";
  return (
    <fieldset className="card space-y-4 p-5 transition-colors focus-within:border-muted">
      <legend className="sr-only">{heading}</legend>
      <div aria-hidden="true" className="flex items-center gap-3">
        <span
          className={`grid h-7 w-7 shrink-0 place-items-center rounded font-mono text-sm font-medium ${
            a ? "bg-ink text-paper" : "border border-ink text-ink"
          }`}
        >
          {a ? "A" : "B"}
        </span>
        <span className="text-base font-medium leading-tight text-ink">{heading}</span>
      </div>

      <label className="block">
        <span className="label">{t("name")}</span>
        <input
          name={`name_${party}`}
          value={name}
          maxLength={40}
          dir="auto"
          autoComplete="off"
          onChange={(event) => onName(event.target.value)}
          placeholder={namePlaceholder}
          className="field mt-1.5 py-3.5 text-2xl"
        />
      </label>

      <label className="block">
        <span className="label">{t("language")}</span>
        <select
          name={`lang_${party}`}
          value={lang}
          onChange={(event) => onLang(event.target.value as Lang)}
          className="field mt-1.5 py-3.5 text-xl"
        >
          {LANG_CODES.map((value) => (
            <option key={value} value={value}>
              {LANG_LABEL[value]}
            </option>
          ))}
        </select>
      </label>
    </fieldset>
  );
}
