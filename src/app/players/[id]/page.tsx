import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Pencil, Send, Trophy } from "lucide-react";
import { Avatar, BackLink, DivisionDot, PageSkeleton, SectionTitle, StatusBadge } from "@/components/bits";
import { NextMatchDetails } from "@/components/me/next-match-details";
import { RatingChart } from "@/components/rating-chart";
import type { Match, Player } from "@/db/schema";
import type { Club, TournamentView } from "@/lib/club";
import { cn, count, formatDateCompact, formatDateShort, formatSigned, fullName, percent, relativeDay, shortName } from "@/lib/format";
import { GENDER_LABEL } from "@/lib/labels";
import { nextMatches, type MyNext } from "@/lib/next-match";
import { initialRating } from "@/lib/rating";
import { formatScore } from "@/lib/scoring";
import { getAccess } from "@/server/auth";
import { getClub } from "@/server/data";
import { today as getToday } from "@/server/now";

export async function generateMetadata({ params }: PageProps<"/players/[id]">): Promise<Metadata> {
  const { id } = await params;
  const player = (await getClub()).playersById.get(Number(id));
  return { title: player ? fullName(player) : "Игрок" };
}

export default function PlayerPage({ params }: PageProps<"/players/[id]">) {
  return (
    <Suspense fallback={<PageSkeleton rows={4} />}>
      <PlayerProfile params={params} />
    </Suspense>
  );
}

type PlayedMatch = {
  match: Match;
  tournamentId: number;
  tournamentName: string;
  date: string;
  side: "A" | "B";
  partner: Player | null;
  opponents: Player[];
  won: boolean | null;
};

function collectMatches(club: Club, playerId: number): PlayedMatch[] {
  const out: PlayedMatch[] = [];
  for (const t of club.tournaments) {
    if (t.tournament.status !== "completed") continue;
    for (const d of t.divisions) {
      for (const m of d.matches) {
        if (m.status !== "completed") continue;
        const a = [m.a1, m.a2];
        const b = [m.b1, m.b2];
        const side = a.includes(playerId) ? "A" : b.includes(playerId) ? "B" : null;
        if (!side) continue;
        const mine = side === "A" ? a : b;
        const theirs = side === "A" ? b : a;
        const partnerId = mine.find((id) => id !== null && id !== playerId) ?? null;
        out.push({
          match: m,
          tournamentId: t.tournament.id,
          tournamentName: t.tournament.name,
          date: t.tournament.date,
          side,
          partner: partnerId === null ? null : (club.playersById.get(partnerId) ?? null),
          opponents: theirs.flatMap((id) => (id === null ? [] : (club.playersById.get(id) ?? []))),
          won: m.winner === null ? null : m.winner === side,
        });
      }
    }
  }
  return out.sort((x, y) => y.date.localeCompare(x.date) || y.match.round - x.match.round);
}

async function PlayerProfile({ params }: Pick<PageProps<"/players/[id]">, "params">) {
  const { id } = await params;
  const [club, access, today] = await Promise.all([getClub(), getAccess(), getToday()]);
  const player = club.playersById.get(Number(id));
  if (!player) notFound();
  const ahead = tournamentsAhead(club, player.id);
  const stats = club.stats.get(player.id)!;
  const played = collectMatches(club, player.id);

  const partners = new Map<number, { player: Player; matches: number; wins: number }>();
  for (const pm of played) {
    if (!pm.partner) continue;
    const entry = partners.get(pm.partner.id) ?? { player: pm.partner, matches: 0, wins: 0 };
    entry.matches += 1;
    if (pm.won) entry.wins += 1;
    partners.set(pm.partner.id, entry);
  }
  const topPartners = [...partners.values()].sort((a, b) => b.wins - a.wins || b.matches - a.matches).slice(0, 5);

  const start = initialRating(player.ntrp);
  const history = club.ratings.history.get(player.id) ?? [];
  const chartPoints = [
    { label: "Старт", value: start },
    ...history.map((h) => ({
      label: club.tournamentsById.get(h.tournamentId)?.tournament.name ?? "",
      value: Math.round(h.rating),
    })),
  ];

  const facts = [
    GENDER_LABEL[player.gender],
    player.hand === "L" ? "Левша" : player.hand === "R" ? "Правша" : null,
    player.backhand === "one" ? "Одноручный бэкхенд" : player.backhand === "two" ? "Двуручный бэкхенд" : null,
    player.joinedYear ? `В клубе с ${player.joinedYear}` : null,
  ].filter(Boolean);

  const results = [...stats.results].reverse();

  return (
    <div className="space-y-8">
      <div className="flex items-center justify-between">
        <BackLink href="/players">Игроки</BackLink>
        {access.admin && (
          <Link href={`/players/${player.id}/edit`} className="btn btn-outline btn-sm">
            <Pencil className="size-3.5" aria-hidden />
            Изменить
          </Link>
        )}
      </div>

      <header className="court-lines relative overflow-hidden rounded-3xl p-6 text-white sm:p-8">
        <div className="relative flex flex-col gap-5 sm:flex-row sm:items-center">
          <Avatar player={player} size="xl" className="ring-4 ring-white/15" />
          <div className="min-w-0 flex-1">
            {player.archived && <p className="mb-2 text-xs font-bold tracking-wider text-white/60 uppercase">В архиве</p>}
            <h1 className="font-display text-3xl leading-tight font-semibold tracking-tight sm:text-4xl">
              {player.firstName}
              <br className="sm:hidden" /> {player.lastName}
            </h1>
            <div className="mt-3 flex flex-wrap items-center gap-2 text-sm text-white/80">
              <span className="bg-ball text-ball-ink num rounded-md px-2 py-0.5 text-xs font-semibold">
                NTRP {player.ntrp.toFixed(1)}
              </span>
              {facts.map((fact) => (
                <span key={fact} className="rounded-md bg-white/10 px-2 py-0.5 text-xs font-semibold">
                  {fact}
                </span>
              ))}
              {player.telegram && (
                <a
                  href={`https://t.me/${player.telegram}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 rounded-md bg-white/10 px-2 py-0.5 text-xs font-semibold hover:bg-white/20"
                >
                  <Send className="size-3" aria-hidden />@{player.telegram}
                </a>
              )}
            </div>
            {player.bio && <p className="mt-4 max-w-xl text-sm leading-relaxed text-white/75">{player.bio}</p>}
          </div>
        </div>
      </header>

      {ahead.length > 0 && <TournamentsAhead items={ahead} playerId={player.id} today={today} />}

      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat
          label={stats.matches > 0 ? "Рейтинг TFA" : "Стартовый рейтинг"}
          value={String(stats.rating)}
          note={
            stats.ratingRank
              ? `${stats.ratingRank}-е место${stats.lastChange ? ` · ${formatSigned(stats.lastChange)} за турнир` : ""}`
              : "по заявленному уровню"
          }
          accent
        />
        <Stat label="Турниры" value={String(stats.tournaments)} note={stats.tournaments ? undefined : "пока без турниров"} />
        <Stat
          label="Матчи"
          value={stats.matches ? `${stats.wins}–${stats.losses}` : "—"}
          note={stats.matches ? `${percent(stats.wins, stats.matches)} побед` : undefined}
        />
        <Stat
          label="Титулы"
          value={String(stats.titles.length)}
          note={stats.matches ? `геймы ${stats.gamesFor}:${stats.gamesAgainst}` : undefined}
        />
      </dl>

      {stats.titles.length > 0 && (
        <section>
          <SectionTitle>Титулы</SectionTitle>
          <ul className="grid gap-2 sm:grid-cols-2">
            {stats.titles.map((title, i) => {
              const t = club.tournamentsById.get(title.tournamentId);
              const d = t?.divisions.find((x) => x.division.id === title.divisionId);
              return (
                <li key={i}>
                  <Link
                    href={`/tournaments/${title.tournamentId}`}
                    className="card hover:border-gold/50 flex items-center gap-3 p-3.5 transition"
                  >
                    <span className="bg-gold-soft text-gold grid size-10 shrink-0 place-items-center rounded-xl">
                      <Trophy className="size-5" aria-hidden />
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-bold">{t?.tournament.name}</span>
                      <span className="text-muted block truncate text-xs">
                        {title.title}
                        {t && t.divisions.length > 1 && d ? ` · ${d.division.name}` : ""}
                      </span>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {chartPoints.length > 1 && (
        <section>
          <SectionTitle>Динамика рейтинга</SectionTitle>
          <div className="card p-4 sm:p-5">
            <RatingChart points={chartPoints} />
          </div>
        </section>
      )}

      {results.length > 0 && (
        <section>
          <SectionTitle>Турниры</SectionTitle>
          <ul className="card divide-line divide-y">
            {results.map((r, i) => {
              const t = club.tournamentsById.get(r.tournamentId);
              const d = t?.divisions.find((x) => x.division.id === r.divisionId);
              if (!t || !d) return null;
              const change = club.ratings.byTournament.get(r.tournamentId)?.get(player.id);
              const delta = change ? Math.round(change.after) - Math.round(change.before) : null;
              return (
                <li key={i}>
                  <Link href={`/tournaments/${t.tournament.id}?d=${d.division.id}&tab=table`} className="hover:bg-ink/[0.03] flex items-center gap-3 px-4 py-3 transition">
                    <span
                      className={cn(
                        "num grid size-10 shrink-0 place-items-center rounded-xl text-sm font-semibold",
                        r.titles.length > 0 ? "bg-gold-soft text-gold" : "bg-ink/5",
                      )}
                    >
                      {r.placeLabel ?? (r.rank || "—")}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-bold">{t.tournament.name}</span>
                      <span className="text-muted flex items-center gap-1.5 text-xs">
                        <DivisionDot color={d.division.color} className="size-2" />
                        <span className="truncate">
                          {d.division.name} · {formatDateCompact(t.tournament.date)}
                        </span>
                      </span>
                    </span>
                    {delta !== null && (
                      <span className={cn("num text-sm font-semibold", delta >= 0 ? "text-brand" : "text-danger")}>
                        {formatSigned(delta)}
                      </span>
                    )}
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {topPartners.length > 0 && (
        <section>
          <SectionTitle>С кем играет лучше всего</SectionTitle>
          <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {topPartners.map((p) => (
              <li key={p.player.id}>
                <Link href={`/players/${p.player.id}`} className="card hover:border-brand/40 flex items-center gap-3 p-3 transition">
                  <Avatar player={p.player} size="md" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-bold">{fullName(p.player)}</span>
                    <span className="text-muted text-xs">
                      {count(p.matches, "матч", "матча", "матчей")} вместе · {count(p.wins, "победа", "победы", "побед")}
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {played.length > 0 && (
        <section>
          <SectionTitle>Последние матчи</SectionTitle>
          <ul className="card divide-line divide-y">
            {played.slice(0, 12).map((pm) => {
              const sets = pm.match.sets ?? [];
              const mine = pm.side === "A" ? sets : sets.map(([a, b]) => [b, a] as [number, number]);
              return (
                <li key={pm.match.id} className="flex items-center gap-3 px-4 py-3">
                  <span
                    className={cn(
                      "grid size-7 shrink-0 place-items-center rounded-lg text-[11px] font-bold",
                      pm.won === true && "bg-brand-soft text-brand",
                      pm.won === false && "bg-danger-soft text-danger",
                      pm.won === null && "bg-ink/5 text-muted",
                    )}
                  >
                    {pm.won === true ? "В" : pm.won === false ? "П" : "Н"}
                  </span>
                  <span className="min-w-0 flex-1 text-sm">
                    <span className="block truncate font-semibold">
                      {pm.partner && <span className="text-muted font-medium">в паре: {shortName(pm.partner)} · </span>}
                      {pm.opponents.length > 1 ? "соперники" : "соперник"}: {pm.opponents.map(shortName).join(" / ")}
                    </span>
                    <span className="text-muted block truncate text-xs">{pm.tournamentName}</span>
                  </span>
                  <span className="num text-sm font-semibold">{formatScore(mine)}</span>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {stats.matches === 0 && (
        <p className="text-muted text-center text-sm">
          Статистика и рейтинг появятся после первого завершённого турнира.
        </p>
      )}
    </div>
  );
}

type Ahead = { view: TournamentView; info: MyNext };

/** Идущий и предстоящие турниры игрока: где и с кем он играет сейчас или в каком составе заявлен. */
function tournamentsAhead(club: Club, playerId: number): Ahead[] {
  return club.tournaments
    .filter((view) => view.tournament.status !== "completed")
    .flatMap((view) => {
      const info = nextMatches(view, club.playersById, view.tournament.status === "live").next[playerId];
      return info ? [{ view, info }] : [];
    })
    .sort(
      (a, b) =>
        Number(b.view.tournament.status === "live") - Number(a.view.tournament.status === "live") ||
        a.view.tournament.date.localeCompare(b.view.tournament.date),
    );
}

function TournamentsAhead({ items, playerId, today }: { items: Ahead[]; playerId: number; today: string }) {
  const live = items.some((x) => x.view.tournament.status === "live");
  const upcoming = items.some((x) => x.view.tournament.status === "upcoming");
  const title = live && upcoming ? "Сейчас и впереди" : live ? "Сейчас играет" : items.length > 1 ? "Записан на турниры" : "Записан на турнир";
  return (
    <section>
      <SectionTitle>{title}</SectionTitle>
      <div className={cn("grid gap-3", items.length > 1 && "lg:grid-cols-2")}>
        {items.map(({ view, info }) => {
          const t = view.tournament;
          return (
            <div
              key={t.id}
              className={cn("card p-4 sm:p-5", info.match?.now && "border-brand/50 ring-brand/10 ring-4")}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Link href={`/tournaments/${t.id}`} className="font-display hover:text-brand text-base font-semibold transition">
                  {t.name}
                </Link>
                <StatusBadge status={t.status} />
              </div>
              <p className="text-muted mt-1 mb-3 text-xs">
                <span className="inline-block first-letter:uppercase">{formatDateShort(t.date)}</span>
                {t.startTime ? `, ${t.startTime}` : ""}
                {t.status === "upcoming" && ` · ${relativeDay(t.date, today)}`}
              </p>
              <NextMatchDetails info={info} who="they" highlight={playerId} />
            </div>
          );
        })}
      </div>
    </section>
  );
}

function Stat({ label, value, note, accent }: { label: string; value: string; note?: string; accent?: boolean }) {
  return (
    <div className={cn("card p-4", accent && "border-brand/30 bg-brand-soft/50")}>
      <dt className="eyebrow">{label}</dt>
      <dd className="num mt-2 text-2xl font-semibold tracking-tight sm:text-3xl">{value}</dd>
      {note && <p className="text-muted mt-1 text-xs">{note}</p>}
    </div>
  );
}
