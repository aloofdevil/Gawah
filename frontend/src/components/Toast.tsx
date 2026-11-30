// Errors appear over the step rather than pushing it down the page, so a
// failed request never moves the mic button out from under someone's thumb.

import { useEffect } from "react";
import { useI18n } from "../i18n";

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
        className="mx-auto flex max-w-xl animate-fade items-start gap-3 rounded-lg border border-line border-s-seal border-s-2 bg-sunk px-5 py-4
                   text-ink"
      >
        <p className="flex-1 text-base leading-snug">{message}</p>
        <button
          type="button"
          onClick={onDismiss}
          aria-label={t("dismiss")}
          className="-me-2 -mt-2 grid h-11 w-11 place-items-center rounded-xl text-2xl leading-none text-muted transition-colors hover:bg-brand-soft hover:text-ink"
        >
          ×
        </button>
      </div>
    </div>
  );
}
