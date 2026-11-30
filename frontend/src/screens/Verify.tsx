// /verify — drop in a receipt file, find out whether it still matches the seal.
// This page is the point of the whole project: it has to be understandable by
// someone who was handed a file and told "this is what you agreed to".

import { useEffect, useState } from "react";
import AppHeader, { AppFooter, SealMark } from "../components/AppHeader";
import { Check, Cross, Upload } from "../components/Icons";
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
  const [dragging, setDragging] = useState(false);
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
    if (file) await check(file);
  }

  /** A file chosen or dropped: read it, then let the server recompute the seal. */
  async function check(file: File) {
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
    <div className="flex min-h-screen flex-col">
    <AppHeader verifyLink={false} />
    <main className="mx-auto w-full max-w-xl flex-1 animate-fade px-4 pb-16 pt-10 sm:px-5 sm:pt-16">
      <div className="text-center">
        <SealMark sealed className="mx-auto h-16 w-16" />
        <h1 className="display mt-5 text-5xl text-ink">{t("verifyTitle")}</h1>
        <p className="mx-auto mt-3 max-w-md text-base leading-relaxed text-muted">
          {dealId ? t("verifyById") : t("verifyUpload")}
        </p>
      </div>

      <label
        onDragOver={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(event) => {
          event.preventDefault();
          setDragging(false);
          const file = event.dataTransfer.files?.[0];
          if (file) void check(file);
        }}
        className={`group mt-8 flex cursor-pointer flex-col items-center gap-3 rounded-xl border border-dashed px-6 py-10 text-center
                    text-lg text-muted transition-[background-color,border-color] duration-300 focus-within:border-ink/70
                    ${dragging ? "border-seal bg-seal-soft" : "border-line-strong bg-surface hover:border-muted hover:bg-raised"}`}
      >
        <input type="file" accept="application/json,.json" onChange={onFile} className="sr-only" />
        <span
          aria-hidden="true"
          className={`grid h-14 w-14 place-items-center rounded-xl border transition-colors ${
            dragging ? "border-seal/40 text-seal-ink" : "border-line-strong bg-paper/50 text-muted group-hover:text-ink"
          }`}
        >
          <Upload className="h-7 w-7" />
        </span>
        {busy ? (
          <span className="inline-flex items-center gap-3">
            <Spinner /> {t("checking")}
          </span>
        ) : (
          <span>
            <span className="block font-medium text-ink">{t("chooseFile")}</span>
            <span className="mt-1 block text-sm text-muted">{t("dropReceipt")} · .json</span>
          </span>
        )}
      </label>

      {error && (
        <p className="note-bad mt-5">
          <Cross className="mt-0.5 h-5 w-5 shrink-0" />
          <span>{error}</span>
        </p>
      )}

      {result && (
        <section
          className={`mt-6 animate-rise rounded-xl border p-6 ${
            result.valid ? "border-good/30 bg-good-soft text-good" : "border-bad/30 bg-bad-soft text-bad"
          }`}
        >
          <h2 className="flex items-center gap-3 text-speak font-semibold">
            <span
              className={`grid h-10 w-10 shrink-0 animate-stamp place-items-center rounded-full ${
                result.valid ? "bg-good text-paper" : "bg-bad text-paper"
              }`}
            >
              {result.valid ? <Check className="h-6 w-6" /> : <Cross className="h-6 w-6" />}
            </span>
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
        <section className="card mt-6 animate-fade p-0">
          <div className="px-5 pt-5">
          <h3 className="mb-4 font-sans text-sm font-medium text-muted">
            {t("verifyParties", {
              a: receipt.payload.parties.a.name,
              b: receipt.payload.parties.b.name,
              at: receipt.payload.sealed_at,
            })}
          </h3>
          </div>
          <dl className="divide-y divide-line border-y border-line text-base">
            {Object.entries(receipt.payload.terms).map(([field, value]) => (
              <div key={field} className="grid grid-cols-2 gap-x-4 px-5 py-2.5">
                <dt className="text-muted">{label(field)}</dt>
                <dd className="text-end font-medium">{showValue(findField(scenarios, field), value) || String(value)}</dd>
              </div>
            ))}
          </dl>
          <p className="break-all px-5 py-4 font-mono text-xs text-muted">{receipt.hash}</p>
        </section>
      )}

      <div className="mt-8 text-center">
        <a href="/" className="btn-link">
          {t("backHome")}
        </a>
      </div>
    </main>
    <AppFooter />
    </div>
  );
}
