import Link from "next/link";
import { ArrowRight, Coffee } from "lucide-react";
import { cn } from "@/lib/format";
import type { MyNext } from "@/lib/next-match";
import { DivisionDot } from "../bits";
import { MatchLines } from "../match-lines";

const TEXT = {
  you: {
    resting: "вы пропускаете — можно отдохнуть.",
    done: "Все ваши матчи сыграны.",
    waiting: "Вы в составе. Расписание появится после жеребьёвки.",
  },
  they: {
    resting: "пропускает.",
    done: "Все матчи сыграны.",
    waiting: "В составе. Расписание появится после жеребьёвки.",
  },
} as const;

/**
 * Ближайший матч участника: когда, где, с кем и против кого, место в таблице.
 * who — от чьего лица текст: «вы» (главная, страница турнира) или «он/она» (карточка игрока).
 */
export function NextMatchDetails({
  info,
  who,
  highlight = null,
}: {
  info: MyNext;
  who: "you" | "they";
  /** Чьё имя выделить в матче (в карточке игрока — его самого). */
  highlight?: number | null;
}) {
  const m = info.match;
  const text = TEXT[who];
  return (
    <div className="space-y-3">
      {info.resting && (
        <p className="flex items-center gap-2 text-sm font-semibold">
          <Coffee className="text-muted size-4 shrink-0" aria-hidden />
          {info.resting}: {text.resting}
        </p>
      )}
      {m ? (
        <div className="bg-surface-2/70 border-line rounded-2xl border p-3.5">
          <div className="mb-2.5 flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
            <span className={cn("chip", m.now ? "bg-ball text-ball-ink" : "bg-brand-soft text-brand")}>
              {m.now && <span className="bg-ball-ink animate-pulse-dot size-1.5 rounded-full" aria-hidden />}
              {m.when}
            </span>
            <span className="text-sm font-bold">{m.title}</span>
            {info.division && (
              <span className="text-muted flex items-center gap-1.5 text-xs font-semibold">
                <DivisionDot color={info.division.color} className="size-2" />
                {info.division.name}
              </span>
            )}
          </div>
          <MatchLines a={m.mine} b={m.rivals} placeholder="соперник ещё определяется" me={highlight} />
        </div>
      ) : (
        <p className="text-sm leading-relaxed">{info.scheduled ? text.done : text.waiting}</p>
      )}
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 text-sm">
        {info.standing ? <span className="text-muted font-semibold">В таблице: {info.standing}</span> : <span />}
        <Link href={info.href} className="text-brand inline-flex items-center gap-1 font-semibold">
          Расписание
          <ArrowRight className="size-3.5" aria-hidden />
        </Link>
      </div>
    </div>
  );
}
