// /verify — drop in a receipt file, find out whether it still matches the seal.
// This page is the point of the whole project: it has to be understandable by
// someone who was handed a file and told "this is what you agreed to".

import { useEffect, useState } from "react";
import AppHeader from "../components/AppHeader";
import Spinner from "../components/Spinner";
import { getReceipt, verifyReceipt } from "../api";
import { findField, showValue, useScenarios } from "../catalogue";
import { useI18n } from "../i18n";
import type { Receipt, VerifyResponse } from "../types";

export default function Verify() {
  const [result, setResult] = useState<VerifyResponse | null>(null);
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const { lang, t } = useI18n();
  // Labels for the terms; the receipt itself only carries term ids and values.
  const { scenarios } = useScenarios(lang);
  const label = (field: string) => findField(scenarios, field)?.label ?? field.replace(/_/g, " ");

  // /verify?id=d_8f2a1c3b — what the QR on the sealed screen points at. Someone
  // who scans it has no file, so we fetch the deal's own receipt and check it.
  const dealId = new URLSearchParams(window.location.search).get("id");

  useEffect(() => {
    if (!dealId) return;
    let cancelled = false;
    setBusy(true);
    getReceipt(dealId)
      .then(async (fetched) => {
        const verdict = await verifyReceipt(fetched);
        if (cancelled) return;
        setReceipt(fetched);
        setResult(verdict);
      })
      .catch((caught: Error) => {
        if (!cancelled) setError(caught.message || "No sealed deal with that code.");
      })
      .finally(() => !cancelled && setBusy(false));
    return () => {
      cancelled = true;
    };
  }, [dealId]);

  async function onFile(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      const uploaded = JSON.parse(await file.text()) as Receipt;
      setReceipt(uploaded);
      setResult(await verifyReceipt(uploaded));
    } catch (caught) {
      setError(caught instanceof SyntaxError ? t("notReceipt") : (caught as Error).message || t("notReceipt"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen">
    <AppHeader verifyLink={false} />
    <main className="mx-auto max-w-xl px-4 pb-16 pt-6 sm:px-5 sm:pt-8">
      <h1 className="text-3xl font-bold tracking-tight text-teal-800">{t("verifyTitle")}</h1>
      <p className="mt-1 text-base text-stone-500">{dealId ? t("verifyById") : t("verifyUpload")}</p>

      <label
        className="mt-6 block cursor-pointer rounded-2xl border-2 border-dashed border-stone-300
                   bg-white px-6 py-10 text-center text-lg text-stone-600"
      >
        <input type="file" accept="application/json,.json" onChange={onFile} className="hidden" />
        {busy ? (
          <span className="inline-flex items-center gap-3">
            <Spinner /> {t("checking")}
          </span>
        ) : (
          t("chooseFile")
        )}
      </label>

      {error && (
        <p className="mt-5 rounded-xl bg-red-50 px-4 py-3 text-base text-red-800">{error}</p>
      )}

      {result && (
        <section
          className={`mt-6 rounded-2xl p-6 ${
            result.valid ? "bg-emerald-50 text-emerald-900" : "bg-red-50 text-red-900"
          }`}
        >
          <h2 className="text-speak font-semibold">
            {result.valid ? t("untouched") : t("changed")}
          </h2>
          <p className="mt-2 text-base">{result.reason}</p>

          {result.changed_fields.length > 0 && (
            <div className="mt-4 -mx-2 overflow-x-auto px-2">
              <table className="w-full min-w-[20rem] text-left text-base">
                <thead>
                  <tr className="text-sm uppercase tracking-wide text-red-700">
                    <th className="py-1 text-start">{t("colField")}</th>
                    <th className="py-1 text-start">{t("colSealed")}</th>
                    <th className="py-1 text-start">{t("colFile")}</th>
                  </tr>
                </thead>
                <tbody>
                  {result.changed_fields.map((change) => (
                    <tr key={change.field} className="border-t border-red-200">
                      <td className="py-2 font-medium">{label(change.field)}</td>
                      <td className="py-2">{String(change.original_value)}</td>
                      <td className="py-2 font-semibold">{String(change.receipt_value)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {receipt && (
        <section className="mt-6 rounded-2xl border border-stone-200 bg-white p-5">
          <h3 className="mb-3 text-sm font-semibold uppercase tracking-wide text-stone-500">
            {t("verifyParties", {
              a: receipt.payload.parties.a.name,
              b: receipt.payload.parties.b.name,
              at: receipt.payload.sealed_at,
            })}
          </h3>
          <dl className="grid grid-cols-2 gap-y-2 text-base">
            {Object.entries(receipt.payload.terms).map(([field, value]) => (
              <div key={field} className="contents">
                <dt className="text-stone-500">{label(field)}</dt>
                <dd className="font-medium">{showValue(findField(scenarios, field), value) || String(value)}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-3 break-all font-mono text-xs text-stone-500">{receipt.hash}</p>
        </section>
      )}

      <a href="/" className="mt-8 inline-flex min-h-11 items-center text-base text-teal-700 underline">
        {t("backHome")}
      </a>
    </main>
    </div>
  );
}
