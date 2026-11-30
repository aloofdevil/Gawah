// Sealed: a short hash anyone can read out, a QR to the verify page, a
// WhatsApp message both people can keep, and the receipt file itself.

import { useEffect, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { getReadback, getReceipt } from "../api";
import { useI18n } from "../i18n";
import { langProps } from "../i18n/languages";
import { SealMark } from "../components/AppHeader";
import Spinner from "../components/Spinner";
import { Check, Copy, Download, FileCheck, Message, Refresh } from "../components/Icons";
import type { Deal, Receipt } from "../types";

interface Props {
  deal: Deal;
  onRestart: () => void;
}

export default function Sealed({ deal, onRestart }: Props) {
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const [summaries, setSummaries] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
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

  async function copyHash() {
    if (!deal.seal) return;
    try {
      await navigator.clipboard.writeText(deal.seal.hash);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // No clipboard (http on a phone): the full hash is on screen to select by hand.
    }
  }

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
    <section className="card relative animate-fade overflow-hidden p-0">
      {/* The moment of sealing: the stamp comes down on a faint red glow. */}
      <div className="relative border-b border-line bg-[radial-gradient(28rem_14rem_at_50%_0%,rgb(var(--seal)/0.16),transparent_70%)] px-5 pb-7 pt-9 text-center sm:px-8">
        <SealMark sealed className="mx-auto h-24 w-24 animate-stamp drop-shadow-[0_0_24px_rgb(var(--seal)/0.35)]" />
        <h2 className="display mt-5 animate-rise text-5xl text-ink [animation-delay:250ms]">{t("sealed")}</h2>
        <p className="mx-auto mt-3 max-w-md animate-rise text-base leading-relaxed text-muted [animation-delay:350ms]">
          {t("sealedBody")}
        </p>
      </div>

      <div className="px-5 py-6 sm:px-8">
        <div className="rounded-xl border border-line bg-paper/50 p-4">
          <div className="flex items-center gap-3">
            <p className="eyebrow">{t("seal")} · SHA-256</p>
            <p className="ms-auto font-mono text-[0.7rem] text-muted">{deal.seal?.sealed_at}</p>
          </div>
          <div className="mt-2 flex items-center gap-3">
            <p className="min-w-0 flex-1 break-all font-mono text-xl text-seal-ink" title={deal.seal?.hash}>
              {shortHash}
            </p>
            <button
              type="button"
              onClick={() => void copyHash()}
              className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-lg border border-line-strong px-3 text-sm text-ink transition-colors hover:bg-raised"
            >
              {copied ? <Check className="h-4 w-4 text-good" /> : <Copy className="h-4 w-4" />}
              <span aria-live="polite">{copied ? t("copied") : t("copy")}</span>
            </button>
          </div>
        </div>

        {summaries.length > 0 && (
          <div className="mt-6 space-y-4">
            {summaries.map((text, index) => {
              const who = index === 0 ? "a" : "b";
              return (
                <div key={text} className="animate-fade">
                  <p className="mb-2 flex items-center gap-2 text-sm text-muted">
                    <span aria-hidden="true" className={`${who === "a" ? "party-a" : "party-b"} h-5 w-5 rounded-full text-[0.65rem]`}>
                      {who.toUpperCase()}
                    </span>
                    <span dir="auto">{deal.parties[who].name}</span>
                  </p>
                  <p
                    {...langProps(deal.parties[who].lang)}
                    className="rounded-lg border border-line border-s-2 border-s-line-strong bg-paper/40 px-4 py-3 text-lg leading-relaxed"
                  >
                    {text}
                  </p>
                </div>
              );
            })}
          </div>
        )}

        <div className="mt-6 flex flex-col items-center gap-5 rounded-xl border border-line bg-raised/50 p-5 sm:flex-row">
          <div data-qr className="shrink-0 rounded-lg bg-white p-2.5 shadow-[0_0_0_6px_rgb(255_255_255/0.04)]">
            <QRCodeSVG value={verifyUrl} size={132} fgColor="#09090a" />
          </div>
          <div className="text-center sm:text-start">
            <p className="text-base text-ink">{t("scanToCheck")}</p>
            <p className="mt-1 break-all font-mono text-xs text-muted">{verifyUrl.replace(/^https?:\/\//, "")}</p>
          </div>
        </div>

        {error && <p className="note-bad mt-4">{error}</p>}

        <div className="mt-6 grid gap-3 sm:grid-cols-2">
          {/* The message carries both readbacks, so it is not offered until they
              have arrived: an early tap would send a seal with no terms. */}
          {summaries.length > 0 ? (
            <a
              href={`https://wa.me/?text=${encodeURIComponent(whatsappText)}`}
              target="_blank"
              rel="noreferrer"
              className="btn-primary w-full py-4 sm:col-span-2"
            >
              <Message className="h-5 w-5" />
              {t("sendWhatsApp")}
            </a>
          ) : (
            <button type="button" disabled className="btn-primary w-full py-4 sm:col-span-2">
              {error ? <Message className="h-5 w-5" /> : <Spinner />}
              {t("sendWhatsApp")}
            </button>
          )}
          <button
            type="button"
            onClick={downloadReceipt}
            disabled={!receipt}
            className="btn-quiet w-full py-4"
          >
            <Download className="h-5 w-5" />
            {t("downloadReceipt")}
          </button>
          <a href="/verify" className="btn-quiet w-full py-4">
            <FileCheck className="h-5 w-5" />
            {t("checkReceipt")}
          </a>
          <button
            type="button"
            onClick={onRestart}
            className="btn-link w-full text-muted no-underline hover:text-ink sm:col-span-2"
          >
            <Refresh className="h-4 w-4" />
            <span className="underline decoration-line-strong underline-offset-4">{t("startAnother")}</span>
          </button>
        </div>
      </div>
    </section>
  );
}
