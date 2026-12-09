import type { SetScore } from "@/db/schema";
import { cn } from "@/lib/format";
import type { HomeSide } from "@/lib/home";

/**
 * Две строки матча: стороны и счёт по сетам.
 * У каждого имени есть data-pid — по нему MeHighlight подсвечивает выбранного игрока.
 */
export function MatchLines({
  a,
  b,
  sets = null,
  winner = null,
  placeholder = "ожидается",
}: {
  a: HomeSide;
  b: HomeSide;
  sets?: SetScore[] | null;
  winner?: "A" | "B" | null;
  /** Подпись для стороны, которая ещё не определилась. */
  placeholder?: string;
}) {
  const state = (side: "A" | "B") => (winner === null ? "none" : winner === side ? "win" : "loss");
  return (
    <div className="space-y-1.5">
      <Line side={a} sets={sets} index={0} state={state("A")} placeholder={placeholder} />
      <div className="bg-line h-px" aria-hidden />
      <Line side={b} sets={sets} index={1} state={state("B")} placeholder={placeholder} />
    </div>
  );
}

function Line({
  side,
  sets,
  index,
  state,
  placeholder,
}: {
  side: HomeSide;
  sets: SetScore[] | null;
  index: 0 | 1;
  state: "win" | "loss" | "none";
  placeholder: string;
}) {
  const known = side.names.length > 0;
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
        {known
          ? side.names.map((name, i) => (
              <span key={side.ids[i]} className="inline-block">
                {i > 0 && <span className="text-muted mx-1.5 font-normal">/</span>}
                <span data-pid={side.ids[i]}>{name}</span>
              </span>
            ))
          : placeholder}
      </p>
      {sets && sets.length > 0 && (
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
    </div>
  );
}
