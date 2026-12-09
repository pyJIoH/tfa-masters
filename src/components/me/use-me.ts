"use client";

import { useSyncExternalStore } from "react";

// --- «Это я»: выбранный посетителем игрок хранится в браузере и общий для всех страниц ---
const ME_KEY = "tfa:me";
const ME_EVENT = "tfa:me-change";
/** Значение при отрисовке на сервере: там браузерного хранилища нет. */
const UNKNOWN = "\u0000";

function subscribe(callback: () => void) {
  window.addEventListener("storage", callback);
  window.addEventListener(ME_EVENT, callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener(ME_EVENT, callback);
  };
}

/**
 * Игрок, которого посетитель выбрал как «себя».
 * null — не выбран; undefined — пока неизвестно (страница ещё не ожила в браузере).
 */
export function useMe(): [number | null | undefined, (id: number | null) => void] {
  const raw = useSyncExternalStore(
    subscribe,
    () => window.localStorage.getItem(ME_KEY),
    () => UNKNOWN,
  );
  const set = (id: number | null) => {
    if (id === null) window.localStorage.removeItem(ME_KEY);
    else window.localStorage.setItem(ME_KEY, String(id));
    window.dispatchEvent(new Event(ME_EVENT));
  };
  if (raw === UNKNOWN) return [undefined, set];
  const parsed = raw === null ? null : Number(raw);
  return [parsed !== null && Number.isInteger(parsed) ? parsed : null, set];
}
