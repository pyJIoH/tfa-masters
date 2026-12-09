import Link from "next/link";
import { Trophy } from "lucide-react";
import type { Player } from "@/db/schema";
import { competitorLabel, type TournamentView } from "@/lib/club";
import { formatDateLong } from "@/lib/format";
import { kindOf } from "@/lib/labels";
import { DivisionDot } from "./bits";

/** Победители завершённого турнира: кубки по категориям. Главная и Зал славы. */
export function WinnersCard({ view, playersById }: { view: TournamentView; playersById: Map<number, Player> }) {
  const t = view.tournament;
  const multi = view.divisions.length > 1;
  return (
    <div className="card p-4 sm:p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <Link href={`/tournaments/${t.id}`} className="font-display hover:text-brand text-lg font-semibold transition">
          {t.name}
        </Link>
        <span className="text-muted text-xs">
          <span className="inline-block first-letter:uppercase">{formatDateLong(t.date)}</span> · {kindOf(t).title}
        </span>
      </div>
      <ul className="mt-4 grid gap-x-6 gap-y-3 sm:grid-cols-2">
        {view.divisions.flatMap((d) =>
          d.awards.map((award) => (
            <li key={`${d.division.id}-${award.kind}`} className="flex items-center gap-3">
              <span className="bg-gold-soft text-gold grid size-10 shrink-0 place-items-center rounded-xl">
                <Trophy className="size-5" aria-hidden />
              </span>
              <span className="min-w-0">
                <span className="block truncate text-sm font-bold">
                  {award.winners.map((w) => competitorLabel(w.competitor, playersById)).join(", ")}
                </span>
                <span className="text-muted flex items-center gap-1.5 text-xs">
                  {multi && <DivisionDot color={d.division.color} className="size-2" />}
                  <span className="truncate">
                    {multi ? `${d.division.name} · ` : ""}
                    {award.title}
                  </span>
                </span>
              </span>
            </li>
          )),
        )}
      </ul>
    </div>
  );
}
