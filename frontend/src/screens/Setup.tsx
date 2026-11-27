import { useState } from "react";
import Spinner from "../components/Spinner";
import { LANG_LABEL } from "../types";
import type { CreateDealRequest, Lang } from "../types";

const LANGS: Lang[] = ["hi", "kn", "en"];

interface Props {
  busy: boolean;
  onStart: (body: CreateDealRequest) => void;
}

export default function Setup({ busy, onStart }: Props) {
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
    });
  }

  return (
    <form onSubmit={submit} className="space-y-8">
      <p className="text-lg text-stone-600">
        Who is making this deal? Each person hears everything in their own language.
      </p>

      <PartyFields
        heading="Who is giving the work"
        namePlaceholder="e.g. Suresh"
        name={nameA}
        lang={langA}
        onName={setNameA}
        onLang={setLangA}
      />

      <PartyFields
        heading="Who is doing the work"
        namePlaceholder="e.g. Raju"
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
            <Spinner /> Starting…
          </span>
        ) : (
          "Start the deal"
        )}
      </button>
    </form>
  );
}

interface PartyFieldsProps {
  heading: string;
  namePlaceholder: string;
  name: string;
  lang: Lang;
  onName: (value: string) => void;
  onLang: (value: Lang) => void;
}

function PartyFields({
  heading,
  namePlaceholder,
  name,
  lang,
  onName,
  onLang,
}: PartyFieldsProps) {
  return (
    <fieldset className="space-y-3 rounded-2xl border border-stone-200 bg-white p-5">
      <legend className="px-2 text-base font-semibold text-stone-500">{heading}</legend>

      <label className="block">
        <span className="text-base text-stone-600">Name</span>
        <input
          value={name}
          maxLength={40}
          onChange={(event) => onName(event.target.value)}
          placeholder={namePlaceholder}
          className="mt-1 w-full rounded-xl border border-stone-300 px-4 py-4 text-speak
                     focus:border-teal-600 focus:outline-none"
        />
      </label>

      <label className="block">
        <span className="text-base text-stone-600">Language</span>
        <select
          value={lang}
          onChange={(event) => onLang(event.target.value as Lang)}
          className="mt-1 w-full rounded-xl border border-stone-300 bg-white px-4 py-4 text-speak
                     focus:border-teal-600 focus:outline-none"
        >
          {LANGS.map((value) => (
            <option key={value} value={value}>
              {LANG_LABEL[value]}
            </option>
          ))}
        </select>
      </label>
    </fieldset>
  );
}
