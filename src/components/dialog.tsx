"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/format";

/**
 * Модальное окно на нативном <dialog>: на телефоне выезжает снизу, на компьютере — по центру.
 * Закрывается по Esc, по клику на фон и по кнопке.
 */
export function Dialog({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  wide = false,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: ReactNode;
  children: ReactNode;
  /** Кнопки, которые всегда видны внизу окна, даже когда содержимое прокручивается. */
  footer?: ReactNode;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(event) => {
        if (event.target === ref.current) onClose();
      }}
      className={cn(
        "bg-surface shadow-pop m-0 mt-auto max-h-[92dvh] w-full max-w-none overflow-hidden rounded-t-3xl p-0",
        "sm:m-auto sm:rounded-3xl",
        wide ? "sm:max-w-2xl" : "sm:max-w-md",
        "open:animate-sheet open:flex open:flex-col",
      )}
    >
      {open && (
        <>
          <div className="border-line flex items-start justify-between gap-4 border-b px-5 pt-5 pb-4">
            <div className="min-w-0">
              <h2 className="font-display text-lg leading-snug font-semibold">{title}</h2>
              {description && <div className="text-muted mt-1 text-sm">{description}</div>}
            </div>
            <button
              type="button"
              onClick={onClose}
              className="text-muted hover:bg-ink/5 hover:text-ink -mt-1 -mr-2 grid size-10 shrink-0 place-items-center rounded-full"
              aria-label="Закрыть"
            >
              <X className="size-5" aria-hidden />
            </button>
          </div>
          <div
            className="overflow-y-auto px-5 pt-4"
            style={{ paddingBottom: footer ? "1rem" : "max(1.25rem, env(safe-area-inset-bottom))" }}
          >
            {children}
          </div>
          {footer && (
            <div
              className="border-line flex flex-col-reverse gap-2 border-t px-5 pt-3 sm:flex-row sm:justify-end"
              style={{ paddingBottom: "max(1rem, env(safe-area-inset-bottom))" }}
            >
              {footer}
            </div>
          )}
        </>
      )}
    </dialog>
  );
}

export function ErrorNote({ children }: { children: ReactNode }) {
  if (!children) return null;
  return (
    <p role="alert" className="bg-danger-soft text-danger rounded-xl px-3.5 py-2.5 text-sm font-medium">
      {children}
    </p>
  );
}
