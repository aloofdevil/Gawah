// Who is making the deal, in which language, for which kind of agreement. The
// scenario card says up front what will be recorded, so nobody is surprised by
// the questions that follow.

import { useState } from "react";
import Spinner from "../components/Spinner";
import { useI18n } from "../i18n";
import { LANG_CODES, LANG_LABEL, LANGUAGES } from "../i18n/languages";
import { ArrowRight, Globe, Mic, ScenarioIcon, Seal, Shield, Speaker, Users } from "../components/Icons";
import type { CreateDealRequest, Lang, Scenario } from "../types";

interface Props {
  busy: boolean;
  /** The scenario picked in the menu; null while the catalogue loads. */
  scenario: Scenario | null;
  /** How many kinds of agreement the catalogue offers; null while it loads. */
  scenarioCount: number | null;
  onStart: (body: CreateDealRequest) => void;
}

// Latin sets tight and large; Devanagari and the other Indic scripts need more
// line; Nastaliq slopes and stacks, so it sets smaller with the most air.
const HERO_SIZE: Partial<Record<Lang, string>> = {
  en: "text-[2.85rem] sm:text-6xl",
  ur: "text-[2rem] sm:text-[2.6rem]",
};

export default function Setup({ busy, scenario, scenarioCount, onStart }: Props) {
  const { lang, t } = useI18n();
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
      <ul className="flex flex-wrap gap-2">
        <li className="chip">
          <Shield className="h-4 w-4 text-seal-ink" />
          {t("sealBadge")}
        </li>
        <li className="chip">
          <Globe className="h-4 w-4 text-muted" />
          {t("languagesCount", { n: LANGUAGES.length })}
        </li>
        {scenarioCount !== null && (
          <li className="chip">
            <Users className="h-4 w-4 text-muted" />
            {t("agreementsCount", { n: scenarioCount })}
          </li>
        )}
      </ul>

      <h1 className={`display mt-6 max-w-[16ch] text-balance text-ink ${HERO_SIZE[lang] ?? "text-[2.3rem] sm:text-5xl"}`}>
        {t("tagline")}
      </h1>

      {scenario && (
        <section key={scenario.id} className="card mt-9 animate-fade p-5 sm:p-6">
          <div className="flex items-start gap-4">
            <span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl border border-seal/30 bg-seal-soft text-seal-ink">
              <ScenarioIcon id={scenario.id} emoji={scenario.icon} className="h-6 w-6" />
            </span>
            <div className="min-w-0 flex-1">
              <h2 className="text-2xl font-semibold leading-tight text-ink">{scenario.name}</h2>
              <p className="mt-1 text-base leading-snug text-muted">{scenario.description}</p>
            </div>
          </div>

          <p className="mt-5 flex flex-wrap items-center gap-2 text-sm text-ink">
            <span className="inline-flex items-center gap-2">
              <span aria-hidden="true" className="party-a h-5 w-5 rounded text-[0.65rem]">A</span>
              {scenario.roles.a.label}
            </span>
            <ArrowRight className="h-4 w-4 text-muted rtl:rotate-180" />
            <span className="inline-flex items-center gap-2">
              <span aria-hidden="true" className="party-b h-5 w-5 rounded text-[0.65rem]">B</span>
              {scenario.roles.b.label}
            </span>
          </p>

          <div className="mt-5 border-t border-line pt-5">
            <p className="eyebrow">{t("whatWillBeAgreed")}</p>
            <ul className="mt-3 flex flex-wrap gap-2">
              {scenario.fields.map((field) => (
                <li key={field.id} className="chip text-[0.9rem]">
                  <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-seal" />
                  {field.label}
                </li>
              ))}
            </ul>
          </div>

          <HowItWorks />
        </section>
      )}

      <h2 className="mt-10 text-lg font-medium leading-snug text-ink">{t("setupIntro")}</h2>

      <div className="relative mt-4 grid gap-3 sm:grid-cols-2 sm:gap-4">
        <PartyFields
          party="a"
          heading={t("speaksTerms", { role: scenario?.roles.a.label ?? "" })}
          namePlaceholder={t("namePlaceholderA")}
          name={nameA}
          lang={langA}
          onName={setNameA}
          onLang={setLangA}
        />

        {/* The two people, joined: a small seal between their cards. */}
        <span
          aria-hidden="true"
          className="absolute left-1/2 top-1/2 z-10 hidden h-9 w-9 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full
                     border border-line-strong bg-paper text-seal-ink sm:grid"
        >
          <Seal className="h-4 w-4" />
        </span>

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

      <button type="submit" disabled={!ready || busy} className="btn-primary group mt-5 w-full py-5 text-xl">
        {busy ? (
          <span className="inline-flex items-center gap-3">
            <Spinner /> {t("starting")}
          </span>
        ) : (
          <>
            {t("startDeal")}
            <ArrowRight className="h-5 w-5 transition-transform duration-300 group-hover:translate-x-1 rtl:rotate-180 rtl:group-hover:-translate-x-1" />
          </>
        )}
      </button>
    </form>
  );
}

/** Consent, speak, read back, seal: the whole journey on one line. */
function HowItWorks() {
  const { t } = useI18n();
  const steps = [
    { key: "stepConsent", Icon: Users },
    { key: "stepSpeak", Icon: Mic },
    { key: "stepReadback", Icon: Speaker },
    { key: "stepSealed", Icon: Seal },
  ] as const;
  return (
    <ol className="mt-6 grid grid-cols-2 gap-2 sm:grid-cols-4">
      {steps.map(({ key, Icon }, i) => {
        const last = i === steps.length - 1;
        return (
          <li
            key={key}
            className={`flex min-w-0 items-center gap-2.5 rounded-lg border px-3 py-2.5 ${
              last ? "border-seal/30 bg-seal-soft/60" : "border-line bg-paper/40"
            }`}
          >
            <span className={`shrink-0 ${last ? "text-seal-ink" : "text-muted"}`}>
              <Icon className="h-[1.1rem] w-[1.1rem]" />
            </span>
            <span className="min-w-0">
              <span className={`block font-mono text-[0.65rem] leading-none ${last ? "text-seal-ink" : "text-muted"}`}>
                0{i + 1}
              </span>
              <span className="mt-1 block truncate text-sm text-ink">{t(key)}</span>
            </span>
          </li>
        );
      })}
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
    <fieldset className="card space-y-4 p-5 transition-[border-color,box-shadow] duration-300 focus-within:border-line-strong focus-within:shadow-[0_0_0_4px_rgb(var(--ink)/0.04)]">
      <legend className="sr-only">{heading}</legend>
      <div aria-hidden="true" className="flex items-center gap-3">
        <span className={`${a ? "party-a" : "party-b"} h-8 w-8 rounded-full text-sm`}>{a ? "A" : "B"}</span>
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
          className="field mt-1.5 py-3 text-2xl"
        />
      </label>

      <label className="block">
        <span className="label">{t("language")}</span>
        <select
          name={`lang_${party}`}
          value={lang}
          onChange={(event) => onLang(event.target.value as Lang)}
          className="field mt-1.5 py-3 text-xl"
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
