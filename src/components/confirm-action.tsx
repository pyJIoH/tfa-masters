"use client";

import { useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { cn } from "@/lib/format";
import type { ActionResult } from "@/server/result";
import { Dialog, ErrorNote } from "./dialog";

/**
 * Кнопка, которая выполняет серверное действие.
 * Если задан confirm — сначала спрашивает подтверждение в диалоге.
 */
export function ActionButton({
  action,
  children,
  className = "btn btn-outline",
  confirm,
  redirectTo,
  disabled,
  title,
}: {
  action: () => Promise<ActionResult<unknown>>;
  children: ReactNode;
  className?: string;
  confirm?: { title: string; text: ReactNode; button: string; danger?: boolean };
  /** Куда перейти после успеха. */
  redirectTo?: string;
  disabled?: boolean;
  title?: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = () => {
    setError(null);
    startTransition(async () => {
      const result = await action();
      if (!result.ok) {
        setError(result.error);
        if (!confirm) setOpen(true);
        return;
      }
      setOpen(false);
      if (redirectTo) router.push(redirectTo);
    });
  };

  return (
    <>
      <button
        type="button"
        title={title}
        disabled={disabled || pending}
        className={className}
        onClick={() => (confirm ? setOpen(true) : run())}
      >
        {pending && !confirm ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
        {children}
      </button>
      <Dialog
        open={open}
        onClose={() => {
          setOpen(false);
          setError(null);
        }}
        title={confirm?.title ?? "Не получилось"}
      >
        <div className="space-y-4">
          {confirm && <div className="text-muted text-sm leading-relaxed">{confirm.text}</div>}
          <ErrorNote>{error}</ErrorNote>
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button type="button" className="btn btn-ghost" onClick={() => setOpen(false)}>
              {confirm ? "Отмена" : "Понятно"}
            </button>
            {confirm && (
              <button
                type="button"
                className={cn("btn", confirm.danger ? "btn-danger" : "btn-primary")}
                disabled={pending}
                onClick={run}
              >
                {pending && <Loader2 className="size-4 animate-spin" aria-hidden />}
                {confirm.button}
              </button>
            )}
          </div>
        </div>
      </Dialog>
    </>
  );
}
