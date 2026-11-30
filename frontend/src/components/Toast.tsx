// Errors appear over the step rather than pushing it down the page, so a
// failed request never moves the mic button out from under someone's thumb.

import { useEffect } from "react";
import { useI18n } from "../i18n";
import { Alert, Cross } from "./Icons";

interface Props {
  message: string;
  onDismiss: () => void;
  /** Milliseconds before it clears itself. 0 keeps it until dismissed. */
  timeout?: number;
}

export default function Toast({ message, onDismiss, timeout = 6000 }: Props) {
  const { t } = useI18n();
  useEffect(() => {
    if (!timeout) return;
    const timer = window.setTimeout(onDismiss, timeout);
    return () => window.clearTimeout(timer);
  }, [message, onDismiss, timeout]);

  return (
    <div
      role="alert"
      className="fixed inset-x-0 bottom-0 z-20 px-4 pb-[max(1rem,env(safe-area-inset-bottom))]"
    >
      <div
        className="mx-auto flex max-w-xl animate-rise items-start gap-3 rounded-xl border border-seal/30 bg-raised/95 py-3 pe-3 ps-4
                   text-ink shadow-[0_24px_48px_-12px_rgb(0_0_0/0.9)] backdrop-blur"
      >
        <span className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-seal-soft text-seal-ink">
          <Alert className="h-[1.1rem] w-[1.1rem]" />
        </span>
        <p className="flex-1 self-center py-1 text-base leading-snug">{message}</p>
        <button
          type="button"
          onClick={onDismiss}
          aria-label={t("dismiss")}
          className="grid h-11 w-11 shrink-0 place-items-center rounded-lg text-muted transition-colors hover:bg-brand-soft hover:text-ink"
        >
          <Cross className="h-5 w-5" />
        </button>
      </div>
    </div>
  );
}
