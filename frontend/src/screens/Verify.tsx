// /verify — drop in a receipt file, find out whether it still matches the seal.
// This page is the point of the whole project: it has to be understandable by
// someone who was handed a file and told "this is what you agreed to".

import { useEffect, useState } from "react";
import AppHeader, { SealMark } from "../components/AppHeader";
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
    <main className="mx-auto max-w-xl animate-fade px-4 pb-16 pt-8 sm:px-5 sm:pt-12">
      <div className="flex items-center gap-4">
        <SealMark sealed className="h-12 w-12 shrink-0" />
        <div className="min-w-0">
          <h1 className="text-3xl font-semibold leading-tight tracking-tight text-ink sm:text-4xl">{t("verifyTitle")}</h1>
          <p className="mt-1 text-base leading-snug text-muted">{dealId ? t("verifyById") : t("verifyUpload")}</p>
        </div>
      </div>

      <label
        className="group mt-8 flex cursor-pointer flex-col items-center gap-3 rounded-lg border border-dashed border-line
                   bg-surface px-6 py-10 text-center text-lg text-muted transition-colors duration-300 hover:border-muted hover:bg-sunk"
      >
        <input type="file" accept="application/json,.json" onChange={onFile} className="hidden" />
        <span
          aria-hidden="true"
          className="grid h-12 w-12 place-items-center text-muted transition-colors group-hover:text-ink"
        >
          <svg viewBox="0 0 24 24" className="h-7 w-7" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
            <path d="M14 3v5h5M12 18v-6M9.5 14.5L12 12l2.5 2.5" />
          </svg>
        </span>
        {busy ? (
          <span className="inline-flex items-center gap-3">
            <Spinner /> {t("checking")}
          </span>
        ) : (
          <span className="font-medium text-ink">{t("chooseFile")}</span>
        )}
      </label>

      {error && <p className="note-bad mt-5">{error}</p>}

      {result && (
        <section
          className={`mt-6 animate-fade rounded-lg border border-s-4 p-6 ${
            result.valid ? "border-line border-s-good bg-good-soft text-good" : "border-line border-s-bad bg-bad-soft text-bad"
          }`}
        >
          <h2 className="flex items-center gap-3 text-speak font-semibold">
            <svg viewBox="0 0 24 24" className="h-7 w-7 shrink-0" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              {result.valid ? <path d="M5 12.5l4.5 4.5L19 7.5" /> : <path d="M6 6l12 12M18 6L6 18" />}
            </svg>
            {result.valid ? t("untouched") : t("changed")}
          </h2>
          <p className="mt-2 text-base text-ink/80">{result.reason}</p>

          {result.changed_fields.length > 0 && (
            <div className="mt-4 -mx-2 overflow-x-auto px-2">
              <table className="w-full min-w-[20rem] text-left text-base">
                <thead>
                  <tr className="text-sm font-semibold">
                    <th className="py-1 text-start">{t("colField")}</th>
                    <th className="py-1 text-start">{t("colSealed")}</th>
                    <th className="py-1 text-start">{t("colFile")}</th>
                  </tr>
                </thead>
                <tbody>
                  {result.changed_fields.map((change) => (
                    <tr key={change.field} className="border-t border-bad/20 text-ink">
                      <td className="py-2 font-medium">{label(change.field)}</td>
                      <td className="py-2">{String(change.original_value)}</td>
                      <td className="py-2 font-semibold text-bad line-through decoration-2">{String(change.receipt_value)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {receipt && (
        <section className="card mt-6 animate-fade p-5">
          <h3 className="mb-3 font-sans text-sm font-semibold text-muted">
            {t("verifyParties", {
              a: receipt.payload.parties.a.name,
              b: receipt.payload.parties.b.name,
              at: receipt.payload.sealed_at,
            })}
          </h3>
          <dl className="text-base">
            {Object.entries(receipt.payload.terms).map(([field, value]) => (
              <div key={field} className="grid grid-cols-2 gap-x-4 border-b border-line py-2">
                <dt className="text-muted">{label(field)}</dt>
                <dd className="font-medium">{showValue(findField(scenarios, field), value) || String(value)}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-3 break-all font-mono text-xs text-muted">{receipt.hash}</p>
        </section>
      )}

      <a href="/" className="btn-link mt-8 px-0">
        {t("backHome")}
      </a>
    </main>
    </div>
  );
}
