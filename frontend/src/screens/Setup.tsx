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
    <form onSubmit={submit} className="space-y-6">
      {scenario && (
        <section className="rounded-2xl border border-teal-200 bg-teal-50 p-5">
          <h2 className="flex items-center gap-3 text-xl font-semibold text-teal-900">
            <span aria-hidden="true" className="text-3xl">
              {scenario.icon}
            </span>
            {scenario.name}
          </h2>
          <p className="mt-1 text-base text-teal-900/80">{scenario.description}</p>
          <p className="mt-4 text-sm font-semibold uppercase tracking-wide text-teal-800">
            {t("whatWillBeAgreed")}
          </p>
          <ul className="mt-2 flex flex-wrap gap-2">
            {scenario.fields.map((field) => (
              <li key={field.id} className="rounded-full bg-white px-3 py-1 text-sm text-teal-900">
                {field.label}
              </li>
            ))}
          </ul>
        </section>
      )}

      <p className="text-lg text-stone-600">{t("setupIntro")}</p>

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

      <button
        type="submit"
        disabled={!ready || busy}
        className="w-full rounded-2xl bg-teal-700 px-6 py-5 text-speak font-semibold text-white
                   disabled:bg-stone-300 disabled:text-stone-500"
      >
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
  return (
    <fieldset className="space-y-3 rounded-2xl border border-stone-200 bg-white p-5">
      <legend className="px-2 text-base font-semibold text-stone-600">{heading}</legend>

      <label className="block">
        <span className="text-base text-stone-600">{t("name")}</span>
        <input
          name={`name_${party}`}
          value={name}
          maxLength={40}
          dir="auto"
          autoComplete="off"
          onChange={(event) => onName(event.target.value)}
          placeholder={namePlaceholder}
          className="mt-1 w-full rounded-xl border border-stone-300 px-4 py-4 text-speak
                     focus:border-teal-600 focus:outline-none"
        />
      </label>

      <label className="block">
        <span className="text-base text-stone-600">{t("language")}</span>
        <select
          name={`lang_${party}`}
          value={lang}
          onChange={(event) => onLang(event.target.value as Lang)}
          className="mt-1 w-full rounded-xl border border-stone-300 bg-white px-4 py-4 text-speak
                     focus:border-teal-600 focus:outline-none"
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
