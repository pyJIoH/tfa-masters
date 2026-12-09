import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowRight, Trophy } from "lucide-react";
import type { Player } from "@/db/schema";
import { competitorLabel, type Club, type PlayerStats, type TournamentView } from "@/lib/club";
import { cn, formatDateLong, formatSigned, fullName, plural, shortName } from "@/lib/format";
import type { RatingMove } from "@/lib/home";
import { Avatar, DivisionDot, LevelBadge, SectionTitle } from "../bits";
import { TournamentCard } from "../tournament-card";
import { Cups, StandingsTable } from "../tournament/standings";
import { DivisionTabs } from "./division-tabs";

function MoreLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className="text-brand inline-flex items-center gap-1 text-sm font-semibold whitespace-nowrap">
      {children} <ArrowRight className="size-3.5" aria-hidden />
    </Link>
  );
}

// --- Раскладка ---

export type HomeBlock = {
  key: string;
  column: "main" | "side";
  /** Место блока на телефоне, где колонки идут одна под другой. */
  mobile: number;
  node: ReactNode;
};

const ORDER = ["order-1", "order-2", "order-3", "order-4", "order-5", "order-6", "order-7", "order-8", "order-9"];

/**
 * Две колонки на широком экране (основная и боковая), одна — на телефоне.
 * На телефоне колонки «растворяются» (display: contents), и блоки встают в порядке mobile:
 * так таблица идущего турнира оказывается сразу под матчами, а не в самом низу.
 * Блок, которому нечего показать, скрывается и не оставляет пустого отступа.
 */
export function HomeGrid({ blocks }: { blocks: HomeBlock[] }) {
  const visible = blocks.filter((b) => b.node);
  const column = (name: HomeBlock["column"]) =>
    visible
      .filter((b) => b.column === name)
      .map((b) => (
        <div key={b.key} className={cn("min-w-0 empty:hidden lg:order-none", ORDER[b.mobile - 1])}>
          {b.node}
        </div>
      ));
  return (
    <div className="flex flex-col gap-8 lg:grid lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start lg:gap-x-6 xl:grid-cols-[minmax(0,1fr)_22rem]">
      <div className="contents lg:flex lg:min-w-0 lg:flex-col lg:gap-8">{column("main")}</div>
      <div className="contents lg:flex lg:min-w-0 lg:flex-col lg:gap-8">{column("side")}</div>
    </div>
  );
}

// --- Турнир ---

/** Таблица идущего турнира с переключателем категорий. */
export function LiveStandings({ view, playersById }: { view: TournamentView; playersById: Map<number, Player> }) {
  const t = view.tournament;
  return (
    <section>
      <SectionTitle action={<MoreLink href={`/tournaments/${t.id}?tab=table`}>Подробнее</MoreLink>}>Таблица</SectionTitle>
      <DivisionTabs
        label="Категория"
        items={view.divisions.map((d) => ({
          key: String(d.division.id),
          label: (
            <>
              <DivisionDot color={d.division.color} className="size-2" />
              {d.division.name}
            </>
          ),
          playerIds: d.competitors.flatMap((c) => c.playerIds),
          panel: <StandingsTable tournament={t} view={d} playersById={playersById} compact />,
        }))}
      />
    </section>
  );
}

/** Кто записался на предстоящий турнир. */
export function Participants({ view, playersById }: { view: TournamentView; playersById: Map<number, Player> }) {
  const t = view.tournament;
  const multi = view.divisions.length > 1;
  return (
    <section>
      <SectionTitle action={<MoreLink href={`/tournaments/${t.id}?tab=players`}>Состав</MoreLink>}>
        Участники{view.participantCount > 0 && <span className="text-muted num ml-2 text-base">{view.participantCount}</span>}
      </SectionTitle>
      <div className="card divide-line divide-y">
        {view.divisions.map((d) => {
          const active = d.competitors.filter((c) => !c.withdrawn);
          return (
            <div key={d.division.id} className="p-4">
              {multi && (
                <h3 className="mb-3 flex items-center gap-2 text-sm font-bold">
                  <DivisionDot color={d.division.color} />
                  {d.division.name}
                  <span className="text-muted num text-xs font-semibold">{active.length}</span>
                </h3>
              )}
              {active.length === 0 ? (
                <p className="text-muted text-sm">Состав собирается.</p>
              ) : (
                <ul className="flex flex-wrap gap-1.5">
                  {active.map((c) => {
                    const people = c.playerIds.flatMap((id) => playersById.get(id) ?? []);
                    return (
                      <li
                        key={c.entryId}
                        className="border-line bg-surface-2/70 flex items-center gap-1.5 rounded-full border py-1 pr-3 pl-1 text-[13px] font-semibold"
                      >
                        <span className="flex -space-x-1.5">
                          {people.map((p) => (
                            <Avatar key={p.id} player={p} size="xs" className="ring-surface ring-2" />
                          ))}
                        </span>
                        {people.map((p, i) => (
                          <span key={p.id}>
                            {i > 0 && <span className="text-muted mr-1.5">/</span>}
                            <Link href={`/players/${p.id}`} className="hover:text-brand transition">
                              {people.length > 1 ? shortName(p) : fullName(p)}
                            </Link>
                          </span>
                        ))}
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}

/** Победители последнего завершённого турнира — коротко. */
export function LatestWinners({ view, club }: { view: TournamentView; club: Club }) {
  const awards = view.divisions.flatMap((d) => d.awards.map((a) => ({ award: a, division: d.division })));
  if (awards.length === 0) return null;
  return (
    <section>
      <SectionTitle action={<MoreLink href="/champions">Зал славы</MoreLink>}>Последние победители</SectionTitle>
      <Link href={`/tournaments/${view.tournament.id}`} className="card hover:border-gold/50 block p-4 transition sm:p-5">
        <p className="flex flex-wrap items-baseline justify-between gap-2">
          <span className="font-display text-base font-semibold">{view.tournament.name}</span>
          <span className="text-muted text-xs first-letter:uppercase">{formatDateLong(view.tournament.date)}</span>
        </p>
        <ul className="mt-4 grid gap-3 sm:grid-cols-2">
          {awards.map(({ award, division }) => (
            <li key={`${division.id}-${award.kind}`} className="flex items-center gap-3">
              <span className="bg-gold-soft text-gold grid size-10 shrink-0 place-items-center rounded-xl">
                <Trophy className="size-5" aria-hidden />
              </span>
              <span className="min-w-0">
                <span className="block truncate text-sm font-bold">
                  {award.winners.map((w) => competitorLabel(w.competitor, club.playersById)).join(", ")}
                </span>
                <span className="text-muted flex items-center gap-1.5 text-xs">
                  {view.divisions.length > 1 && <DivisionDot color={division.color} className="size-2" />}
                  <span className="truncate">
                    {view.divisions.length > 1 ? `${division.name} · ` : ""}
                    {award.title}
                  </span>
                </span>
              </span>
            </li>
          ))}
        </ul>
      </Link>
    </section>
  );
}

/** Итоги последнего турнира с пьедесталом — когда на главной нет идущего турнира. */
export function LatestResults({ view, club }: { view: TournamentView; club: Club }) {
  const t = view.tournament;
  if (!view.divisions.some((d) => d.awards.length > 0)) return null;
  return (
    <section>
      <SectionTitle action={<MoreLink href={`/tournaments/${t.id}`}>К турниру</MoreLink>}>
        Итоги: {t.name}
      </SectionTitle>
      <p className="text-muted -mt-1.5 mb-3 text-[13px] first-letter:uppercase">{formatDateLong(t.date)}</p>
      <div className="space-y-3">
        {view.divisions.map((d) => (
          <Cups
            key={d.division.id}
            view={d}
            tournament={t}
            playersById={club.playersById}
            showDivisionName={view.divisions.length > 1}
          />
        ))}
      </div>
    </section>
  );
}

export function OtherTournaments({ views, club }: { views: TournamentView[]; club: Club }) {
  if (views.length === 0) return null;
  return (
    <section>
      <SectionTitle action={<MoreLink href="/tournaments">Все турниры</MoreLink>}>Турниры</SectionTitle>
      <div className="grid gap-3 sm:grid-cols-2">
        {views.map((view) => (
          <TournamentCard key={view.tournament.id} view={view} playersById={club.playersById} />
        ))}
      </div>
    </section>
  );
}

// --- Клуб ---

export function RatingLeaders({ top, club }: { top: PlayerStats[]; club: Club }) {
  if (top.length === 0) return null;
  return (
    <section>
      <SectionTitle action={<MoreLink href="/rating">Весь рейтинг</MoreLink>}>Лидеры рейтинга</SectionTitle>
      <ol className="card divide-line divide-y">
        {top.map((s) => {
          const p = club.playersById.get(s.playerId)!;
          return (
            <li key={s.playerId}>
              <Link href={`/players/${p.id}`} className="hover:bg-ink/[0.03] flex items-center gap-3 px-4 py-2.5 transition">
                <span className="num text-muted w-4 text-center text-sm font-semibold">{s.ratingRank}</span>
                <Avatar player={p} size="sm" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-bold">{fullName(p)}</span>
                  <span className="mt-0.5 flex items-center gap-1.5">
                    <LevelBadge ntrp={p.ntrp} />
                    {s.titles.length > 0 && (
                      <span className="text-gold inline-flex items-center gap-0.5 text-[11px] font-bold" title="Титулы">
                        <Trophy className="size-3" aria-hidden />
                        {s.titles.length}
                      </span>
                    )}
                  </span>
                </span>
                <span className="text-right">
                  <span className="num block text-[15px] font-semibold">{s.rating}</span>
                  {s.lastChange !== null && s.lastChange !== 0 && (
                    <span className={cn("num block text-[11px] font-semibold", s.lastChange > 0 ? "text-brand" : "text-danger")}>
                      {formatSigned(s.lastChange)}
                    </span>
                  )}
                </span>
              </Link>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

/** Кто прибавил в рейтинге по итогам последнего турнира. */
export function RatingRisers({ moves, tournament }: { moves: RatingMove[]; tournament: TournamentView }) {
  if (moves.length === 0) return null;
  return (
    <section>
      <SectionTitle>Рост рейтинга</SectionTitle>
      <div className="card">
        <p className="text-muted border-line border-b px-4 py-2.5 text-xs">
          По итогам турнира «{tournament.tournament.name}»
        </p>
        <ol className="divide-line divide-y">
          {moves.map(({ player, rating, delta }) => (
            <li key={player.id}>
              <Link href={`/players/${player.id}`} className="hover:bg-ink/[0.03] flex items-center gap-3 px-4 py-2.5 transition">
                <Avatar player={player} size="sm" />
                <span className="min-w-0 flex-1 truncate text-sm font-bold">{fullName(player)}</span>
                <span className="num text-muted text-sm">{rating}</span>
                <span className="num bg-brand-soft text-brand rounded-md px-1.5 py-0.5 text-xs font-semibold">
                  {formatSigned(delta)}
                </span>
              </Link>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

export function ClubFigures({ players, tournaments, matches }: { players: number; tournaments: number; matches: number }) {
  const items = [
    { value: players, label: plural(players, "игрок", "игрока", "игроков"), href: "/players" },
    { value: tournaments, label: plural(tournaments, "турнир", "турнира", "турниров"), href: "/tournaments" },
    { value: matches, label: plural(matches, "матч сыгран", "матча сыграно", "матчей сыграно"), href: "/rating" },
  ];
  return (
    <section>
      <SectionTitle>Клуб в цифрах</SectionTitle>
      <ul className="card divide-line grid grid-cols-3 divide-x overflow-hidden">
        {items.map((item) => (
          <li key={item.href}>
            <Link href={item.href} className="hover:bg-ink/[0.03] block px-2 py-3.5 text-center transition">
              <span className="num block text-2xl font-semibold tracking-tight">{item.value}</span>
              <span className="text-muted mt-0.5 block text-xs">{item.label}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
