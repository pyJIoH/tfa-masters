import { Check } from "lucide-react";
import type { SetScore } from "@/db/schema";
import { cn } from "@/lib/format";

/** Сторона матча для отрисовки: игроки, номер посева и подпись, пока участник не определён. */
export type LineSide = {
  ids: number[];
  /** Короткие имена: «Анна К.» */
  names: string[];
  seed?: number | null;
  /** Кто окажется на этом месте: «1-е место группы A», «проигравший в полуфинале». */
  placeholder?: string | null;
};

/**
 * Строки матча — стороны и счёт по сетам. Общие для расписания турнира, главной и карточки игрока.
 * У каждого имени есть data-pid: по нему MeHighlight подсвечивает игрока, выбранного посетителем.
 */
export function MatchLines({
  a,
  b,
  sets = null,
  winner = null,
  placeholder = "ожидается",
  me = null,
}: {
  a: LineSide;
  /** null — второй стороны нет (проход в сетке без соперника). */
  b: LineSide | null;
  sets?: SetScore[] | null;
  winner?: "A" | "B" | null;
  /** Подпись для неопределившейся стороны, если у неё нет своей. */
  placeholder?: string;
  /** Чьё имя выделить. */
  me?: number | null;
}) {
  const state = (side: "A" | "B") => (winner === null ? "none" : winner === side ? "win" : "loss");
  const common = { sets, placeholder, me };
  return (
    <div className="space-y-1.5">
      <Line side={a} index={0} state={state("A")} {...common} />
      {b && (
        <>
          <div className="bg-line h-px" aria-hidden />
          <Line side={b} index={1} state={state("B")} {...common} />
        </>
      )}
    </div>
  );
}

function Line({
  side,
  sets,
  index,
  state,
  placeholder,
  me,
}: {
  side: LineSide;
  sets: SetScore[] | null;
  index: 0 | 1;
  state: "win" | "loss" | "none";
  placeholder: string;
  me: number | null;
}) {
  const known = side.names.length > 0;
  const hasSets = sets !== null && sets.length > 0;
  return (
    <div className="flex items-center gap-3">
      <p
        className={cn(
          "min-w-0 flex-1 text-[15px] leading-snug",
          state === "win" && "font-bold",
          state === "loss" && "text-muted",
          state === "none" && "font-semibold",
          !known && "text-muted font-normal italic",
        )}
      >
        {side.seed ? <span className="text-muted num mr-1.5 text-[11px] font-semibold">{side.seed}</span> : null}
        {known
          ? side.names.map((name, i) => (
              <span key={side.ids[i]} className="inline-block">
                {i > 0 && <span className="text-muted mx-1.5 font-normal">/</span>}
                <span data-pid={side.ids[i]} className={cn(side.ids[i] === me && "bg-ball text-ball-ink rounded px-1")}>
                  {name}
                </span>
              </span>
            ))
          : (side.placeholder ?? placeholder)}
      </p>
      {hasSets && (
        <span className="flex shrink-0 gap-2" aria-label={`счёт: ${sets.map((s) => s[index]).join(", ")}`}>
          {sets.map((set, i) => (
            <span
              key={i}
              aria-hidden
              className={cn(
                "num w-5 text-center text-lg font-semibold",
                set[index] > set[1 - index] ? "text-ink" : "text-muted",
              )}
            >
              {set[index]}
            </span>
          ))}
        </span>
      )}
      {state === "win" && known && !hasSets && <Check className="text-brand size-4 shrink-0" aria-label="победа" />}
    </div>
  );
}
