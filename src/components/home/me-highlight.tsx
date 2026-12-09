"use client";

import { useMe } from "../use-me";

/**
 * Подсвечивает выбранного посетителем игрока во всех матчах и таблицах страницы.
 * Сами карточки отрисованы на сервере: подсветка — одно CSS-правило по атрибуту data-pid.
 */
export function MeHighlight() {
  const [me] = useMe();
  if (me == null) return null;
  return (
    <style>{`[data-pid="${me}"]{background:var(--ball);color:var(--ball-ink);border-radius:.25rem;padding-inline:.25rem}`}</style>
  );
}
