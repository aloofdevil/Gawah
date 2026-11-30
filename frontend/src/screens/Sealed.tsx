// Sealed: a short hash anyone can read out, a QR to the verify page, a
// WhatsApp message both people can keep, and the receipt file itself.

import { useEffect, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { getReadback, getReceipt } from "../api";
import { useI18n } from "../i18n";
import { langProps } from "../i18n/languages";
import { SealMark } from "../components/AppHeader";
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
    <section className="card animate-fade">
      <div className="flex items-start gap-5">
        <SealMark sealed className="h-16 w-16 shrink-0 animate-fade" />
        <div className="min-w-0">
          <h2 className="text-speak font-semibold text-ink">{t("sealed")}</h2>
          <p className="mt-1 text-base leading-snug text-muted">{t("sealedBody")}</p>
        </div>
      </div>

      <div className="mt-6 flex flex-wrap items-end justify-between gap-x-6 gap-y-2 border-y border-line py-4">
        <div className="min-w-0">
          <p className="label">{t("seal")}</p>
          <p className="break-all font-mono text-xl text-seal-ink">{shortHash}</p>
        </div>
        <p className="font-mono text-xs text-muted">{deal.seal?.sealed_at}</p>
      </div>

      {summaries.length > 0 && (
        <div className="mt-6 space-y-5">
          {summaries.map((text, index) => {
            const who = index === 0 ? "a" : "b";
            return (
              <div key={text} className="animate-fade">
                <p className="label mb-1.5">{deal.parties[who].name}</p>
                <p {...langProps(deal.parties[who].lang)} className="border-s-2 border-line ps-4 text-lg leading-relaxed">
                  {text}
                </p>
              </div>
            );
          })}
        </div>
      )}

      <div className="mt-6 flex flex-col items-center gap-5 rounded-lg bg-sunk p-5 sm:flex-row">
        <div data-qr className="rounded bg-white p-2.5">
          <QRCodeSVG value={verifyUrl} size={132} fgColor="#09090a" />
        </div>
        <p className="text-center text-base text-muted sm:text-start">{t("scanToCheck")}</p>
      </div>

      {error && (
        <p className="note-bad mt-4">{error}</p>
      )}

      <div className="mt-6 space-y-3">
        <a
          href={`https://wa.me/?text=${encodeURIComponent(whatsappText)}`}
          target="_blank"
          rel="noreferrer"
          className="btn-primary w-full py-4"
        >
          {t("sendWhatsApp")}
        </a>
        <button
          type="button"
          onClick={downloadReceipt}
          disabled={!receipt}
          className="btn-quiet w-full py-4"
        >
          {t("downloadReceipt")}
        </button>
        <a
          href="/verify"
          className="btn-quiet w-full py-4"
        >
          {t("checkReceipt")}
        </a>
        <button
          type="button"
          onClick={onRestart}
          className="btn-link w-full text-muted"
        >
          {t("startAnother")}
        </button>
      </div>
    </section>
  );
}
