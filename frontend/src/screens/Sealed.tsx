// Sealed: a short hash anyone can read out, a QR to the verify page, a
// WhatsApp message both people can keep, and the receipt file itself.

import { useEffect, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { getReadback, getReceipt } from "../api";
import { useI18n } from "../i18n";
import { langProps } from "../i18n/languages";
import type { Deal, Receipt } from "../types";

interface Props {
  deal: Deal;
  onRestart: () => void;
}

export default function Sealed({ deal, onRestart }: Props) {
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const [summaries, setSummaries] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const { t } = useI18n();

  useEffect(() => {
    let cancelled = false;
    Promise.all([getReceipt(deal.id), getReadback(deal.id, "a"), getReadback(deal.id, "b")])
      .then(([receiptResponse, a, b]) => {
        if (cancelled) return;
        setReceipt(receiptResponse);
        setSummaries([a.text, b.text]);
      })
      .catch((caught: Error) => !cancelled && setError(caught.message));
    return () => {
      cancelled = true;
    };
  }, [deal.id]);

  const verifyUrl = `${window.location.origin}/verify?id=${deal.id}`;
  const shortHash = deal.seal ? `${deal.seal.hash.slice(0, 8)}…${deal.seal.hash.slice(-4)}` : "";

  const whatsappText = [
    t("whatsappHead", { at: deal.seal?.sealed_at ?? "" }),
    "",
    ...summaries,
    "",
    `Seal: ${deal.seal?.hash ?? ""}`,
    `${t("whatsappCheck")}: ${verifyUrl}`,
  ].join("\n");

  function downloadReceipt() {
    if (!receipt) return;
    const blob = new Blob([JSON.stringify(receipt, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `gawah-${deal.id}.json`;
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <section className="rounded-2xl border border-emerald-200 bg-emerald-50 p-6">
      <h2 className="text-speak font-semibold text-emerald-900">{t("sealed")}</h2>
      <p className="mt-1 text-base text-emerald-800">{t("sealedBody")}</p>

      <div className="mt-5 rounded-xl bg-white p-4">
        <p className="text-sm uppercase tracking-wide text-stone-500">{t("seal")}</p>
        <p className="break-all font-mono text-lg">{shortHash}</p>
        <p className="mt-1 text-sm text-stone-500">{deal.seal?.sealed_at}</p>
      </div>

      {summaries.length > 0 && (
        <div className="mt-4 space-y-3">
          {summaries.map((text, index) => (
            <p
              key={text}
              {...langProps(deal.parties[index === 0 ? "a" : "b"].lang)}
              className="rounded-xl bg-white p-4 text-lg leading-relaxed"
            >
              {text}
            </p>
          ))}
        </div>
      )}

      <div className="mt-5 flex justify-center rounded-xl bg-white p-5">
        <QRCodeSVG value={verifyUrl} size={160} />
      </div>
      <p className="mt-2 text-center text-sm text-stone-600">
        {t("scanToCheck")}
      </p>

      {error && (
        <p className="mt-4 rounded-xl bg-red-50 px-4 py-2 text-base text-red-800">{error}</p>
      )}

      <div className="mt-6 space-y-3">
        <a
          href={`https://wa.me/?text=${encodeURIComponent(whatsappText)}`}
          target="_blank"
          rel="noreferrer"
          className="block w-full rounded-2xl bg-emerald-700 px-6 py-4 text-center text-lg
                     font-semibold text-white"
        >
          {t("sendWhatsApp")}
        </a>
        <button
          type="button"
          onClick={downloadReceipt}
          disabled={!receipt}
          className="w-full rounded-2xl border border-emerald-700 px-6 py-4 text-lg text-emerald-900
                     disabled:border-stone-300 disabled:text-stone-400"
        >
          {t("downloadReceipt")}
        </button>
        <a
          href="/verify"
          className="block w-full rounded-2xl border border-stone-300 px-6 py-4 text-center
                     text-lg text-stone-700"
        >
          {t("checkReceipt")}
        </a>
        <button
          type="button"
          onClick={onRestart}
          className="min-h-11 w-full py-2 text-center text-base text-stone-500 underline"
        >
          {t("startAnother")}
        </button>
      </div>
    </section>
  );
}
