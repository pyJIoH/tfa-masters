import Link from "next/link";
import { Trophy } from "lucide-react";
import type { Player, Tournament } from "@/db/schema";
import type { Award, DivisionView } from "@/lib/club";
import { cn, formatSigned, fullName, shortName } from "@/lib/format";
import { isIndividual } from "@/lib/labels";
import { MATCH_FORMATS } from "@/lib/scoring";
import type { StandingRow } from "@/lib/standings";
import { Avatar, GenderIcon } from "../bits";

function Competitor({
  row,
  playersById,
  size = "sm",
  compact = false,
}: {
  row: StandingRow;
  playersById: Map<number, Player>;
  size?: "sm" | "md";
  /** Узкая колонка: без фото, имя с инициалом фамилии. */
  compact?: boolean;
}) {
  const people = row.competitor.playerIds.flatMap((id) => playersById.get(id) ?? []);
  return (
    <span className="flex min-w-0 items-center gap-2.5">
      {!compact && (
        <span className="flex shrink-0 -space-x-2">
          {people.map((p) => (
            <Avatar key={p.id} player={p} size={size} className="ring-surface ring-2" />
          ))}
        </span>
      )}
      <span className="min-w-0">
        {people.map((p, i) => (
          <span key={p.id} className="block truncate leading-tight">
            <Link href={`/players/${p.id}`} className="hover:text-brand font-semibold transition">
              {compact ? shortName(p) : fullName(p)}
            </Link>
            {people.length === 1 && !compact && (
              <GenderIcon gender={p.gender} className="ml-1.5 inline size-3 align-[-1px]" />
            )}
            {i === people.length - 1 && row.competitor.withdrawn && (
              <span className="text-muted ml-1.5 text-[11px] font-medium">снялся</span>
            )}
          </span>
        ))}
      </span>
    </span>
  );
}

/** Таблица результатов категории. */
export function StandingsTable({
  tournament,
  view,
  playersById,
  compact = false,
}: {
  tournament: Tournament;
  view: DivisionView;
  playersById: Map<number, Player>;
  /** Короткий вид для боковой колонки. */
  compact?: boolean;
}) {
  const americano = tournament.format === "americano";
  const knockout = tournament.format === "single_elimination";
  const multiSet = MATCH_FORMATS[tournament.matchFormat].bestOf === 3;
  const leaders = new Map<number, Award["kind"]>();
  for (const award of view.awards) for (const w of award.winners) leaders.set(w.competitor.entryId, award.kind);
  const final = tournament.status === "completed";
  const started = view.completedMatches > 0;

  // Колонка с именем забирает всё свободное место, числовые — ровно по содержимому.
  const cell = "px-2 py-2.5 whitespace-nowrap first:pl-4 last:pr-4";
  const th = `${cell} text-right font-bold`;
  const td = `${cell} text-right`;
  const thLeft = `${cell} text-left font-bold`;
  const tdLeft = `${cell} text-left`;
  const wide = compact ? "hidden" : "hidden sm:table-cell";

  return (
    <div className="card overflow-hidden">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-line text-muted border-b text-[11px] tracking-wide uppercase">
            <th scope="col" className={cn(thLeft, "w-10")}>
              №
            </th>
            <th scope="col" className={cn(thLeft, "w-full")}>
              {isIndividual(tournament) ? "Игрок" : "Пара"}
            </th>
            <th scope="col" className={th} title="Сыграно матчей">
              М
            </th>
            <th scope="col" className={cn(th, wide)} title="Победы">
              В
            </th>
            <th scope="col" className={cn(th, wide)} title="Поражения">
              П
            </th>
            {!knockout && multiSet && (
              <th scope="col" className={cn(th, wide)}>
                Сеты
              </th>
            )}
            {!knockout && (
              <th scope="col" className={cn(th, wide)}>
                Геймы
              </th>
            )}
            {!knockout && (
              <th scope="col" className={th} title="Разница геймов">
                ±
              </th>
            )}
            <th scope="col" className={th}>
              {americano ? "Очки" : knockout ? "Победы" : "Победы"}
            </th>
          </tr>
        </thead>
        <tbody className="divide-line divide-y">
          {view.standings.map((row) => {
            const kind = leaders.get(row.competitor.entryId);
            const place = knockout ? (row.placeLabel ?? "—") : started ? row.rank : "—";
            return (
              <tr key={row.competitor.entryId} className={cn(row.competitor.withdrawn && "opacity-55")}>
                <td className={tdLeft}>
                  <span
                    className={cn(
                      "num grid h-7 min-w-7 place-items-center rounded-lg px-1 text-[13px] font-semibold",
                      kind && started ? "bg-gold-soft text-gold" : "text-muted",
                    )}
                  >
                    {place}
                  </span>
                </td>
                <td className={cn(tdLeft, "w-full max-w-0")}>
                  <span className="flex items-center gap-2">
                    <Competitor row={row} playersById={playersById} compact={compact} />
                    {kind && started && (
                      <Trophy
                        className="text-gold size-3.5 shrink-0"
                        aria-label={final ? "победитель" : "лидирует"}
                      />
                    )}
                  </span>
                </td>
                <td className={cn(td, "num text-muted")}>{row.played}</td>
                <td className={cn(td, "num", wide)}>{row.wins}</td>
                <td className={cn(td, "num text-muted", wide)}>{row.losses}</td>
                {!knockout && multiSet && (
                  <td className={cn(td, "num text-muted", wide)}>
                    {row.setsFor}:{row.setsAgainst}
                  </td>
                )}
                {!knockout && (
                  <td className={cn(td, "num text-muted", wide)}>
                    {row.gamesFor}:{row.gamesAgainst}
                  </td>
                )}
                {!knockout && (
                  <td className={cn(td, "num text-muted")}>{formatSigned(row.gamesFor - row.gamesAgainst)}</td>
                )}
                <td className={cn(td, "num text-base font-semibold")}>{americano ? row.points : row.wins}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {view.standings.length === 0 && (
        <p className="text-muted px-4 py-8 text-center text-sm">В категории пока нет участников.</p>
      )}
    </div>
  );
}

/** Кубки категории: победители (или лидеры, пока турнир идёт). */
export function Cups({
  view,
  tournament,
  playersById,
  showDivisionName,
}: {
  view: DivisionView;
  tournament: Tournament;
  playersById: Map<number, Player>;
  showDivisionName: boolean;
}) {
  if (view.awards.length === 0) return null;
  const final = tournament.status === "completed";
  const americano = tournament.format === "americano";
  return (
    <div className={cn("grid gap-3", view.awards.length > 1 && "sm:grid-cols-2")}>
      {view.awards.map((award) => (
        <div
          key={award.kind}
          className={cn(
            "rounded-2xl border p-4",
            final ? "border-gold/40 bg-gold-soft/60" : "border-line bg-surface",
          )}
        >
          <p className="eyebrow flex items-center gap-1.5">
            <Trophy className={cn("size-3.5", final ? "text-gold" : "text-muted")} aria-hidden />
            {award.kind === "overall" ? (final ? "Победитель" : "Лидер") : award.title}
            {showDivisionName && ` · ${view.division.name}`}
            {!final && award.kind !== "overall" && " — лидер"}
          </p>
          <ol className="mt-3 space-y-2.5">
            {award.podium.map(({ place, row }) => (
              <li key={row.competitor.entryId} className="flex items-center gap-3">
                <span
                  className={cn(
                    "num grid size-7 shrink-0 place-items-center rounded-lg text-[13px] font-semibold",
                    place === 1 ? "bg-gold text-white dark:text-black" : "bg-ink/5 text-muted",
                  )}
                >
                  {place}
                </span>
                <span className={cn("min-w-0 flex-1", place === 1 ? "text-[15px]" : "text-sm")}>
                  <Competitor row={row} playersById={playersById} size={place === 1 ? "md" : "sm"} />
                </span>
                <span className="num text-muted shrink-0 text-sm font-semibold">
                  {americano ? row.points : `${row.wins}–${row.losses}`}
                </span>
              </li>
            ))}
          </ol>
        </div>
      ))}
    </div>
  );
}
