"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

/**
 * Пока турнир идёт, страница сама подтягивает свежие результаты —
 * все видят актуальную таблицу, не обновляя страницу вручную.
 */
export function AutoRefresh({ seconds = 15 }: { seconds?: number }) {
  const router = useRouter();
  useEffect(() => {
    const tick = () => {
      // Не обновляем, пока вкладка скрыта или открыт диалог ввода счёта.
      if (document.visibilityState !== "visible") return;
      if (document.querySelector("dialog[open]")) return;
      router.refresh();
    };
    const timer = setInterval(tick, seconds * 1000);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [router, seconds]);
  return null;
}
