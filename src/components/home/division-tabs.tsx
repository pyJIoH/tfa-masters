"use client";

import { useState, type ReactNode } from "react";
import { cn } from "@/lib/format";
import { useMe } from "../me/use-me";

export type DivisionTab = {
  key: string;
  label: ReactNode;
  /** Игроки категории — по ним сразу открывается категория выбранного посетителем игрока. */
  playerIds: number[];
  panel: ReactNode;
};

/** Переключатель категорий: панели отрисованы на сервере, здесь только выбор видимой. */
export function DivisionTabs({ items, label }: { items: DivisionTab[]; label: string }) {
  const [me] = useMe();
  const [picked, setPicked] = useState<string | null>(null);
  if (items.length === 1) return <>{items[0].panel}</>;

  const mine = me == null ? undefined : items.find((item) => item.playerIds.includes(me));
  const active = picked ?? mine?.key ?? items[0].key;
  return (
    <div className="space-y-2.5">
      <div className="bg-ink/5 flex gap-1 rounded-xl p-1" role="group" aria-label={label}>
        {items.map((item) => (
          <button
            key={item.key}
            type="button"
            aria-pressed={item.key === active}
            onClick={() => setPicked(item.key)}
            className={cn(
              "flex min-h-9 flex-1 items-center justify-center gap-1.5 rounded-lg px-2 text-[13px] font-bold whitespace-nowrap transition",
              item.key === active ? "bg-surface text-ink shadow-card" : "text-muted hover:text-ink",
            )}
          >
            {item.label}
          </button>
        ))}
      </div>
      {items.map((item) => (
        <div key={item.key} hidden={item.key !== active}>
          {item.panel}
        </div>
      ))}
    </div>
  );
}
