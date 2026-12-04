import { Suspense } from "react";
import Link from "next/link";
import { ArrowRight, CalendarDays, Clock, MapPin, Trophy, UserPlus, Users } from "lucide-react";
import { Avatar, CourtArt, DivisionDot, LevelBadge, SectionTitle, StatusBadge } from "@/components/bits";
import { TournamentCard } from "@/components/tournament-card";
import { competitorLabel, featuredTournament, type Club, type TournamentView } from "@/lib/club";
import { cn, count, formatDateLong, formatSigned, fullName, plural, relativeDay } from "@/lib/format";
import { CLUB_NAME, kindOf } from "@/lib/labels";
import { getAccess } from "@/server/auth";
import { getClub } from "@/server/data";
import { today as getToday } from "@/server/now";

export default function HomePage() {
  return (
    <Suspense fallback={<HomeSkeleton />}>
      <Home />
    </Suspense>
  );
}

function HomeSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Загрузка">
      <div className="skeleton h-72 rounded-3xl" />
      <div className="grid grid-cols-3 gap-3">
        <div className="skeleton h-24" />
        <div className="skeleton h-24" />
        <div className="skeleton h-24" />
      </div>
      <div className="skeleton h-48" />
    </div>
  );
}

async function Home() {
  const [club, access, today] = await Promise.all([getClub(), getAccess(), getToday()]);
  const featured = featuredTournament(club);
  const activePlayers = club.players.filter((p) => !p.archived);
  const completed = club.tournaments.filter((t) => t.tournament.status === "completed");
  const matchesPlayed = completed.reduce((sum, t) => sum + t.completedMatches, 0);
  const top = [...club.stats.values()]
    .filter((s) => s.ratingRank !== null)
    .sort((a, b) => a.ratingRank! - b.ratingRank! || b.rating - a.rating)
    .slice(0, 5);
  const lastCompleted = completed[0];
  const showOnboarding = access.admin && (activePlayers.length === 0 || club.tournaments.length === 0);

  return (
    <div className="space-y-10">
      {featured ? <FeaturedHero view={featured} today={today} /> : <WelcomeHero admin={access.admin} />}

      {showOnboarding && <Onboarding club={club} featured={featured} />}

      <dl className="grid grid-cols-3 gap-3">
        <Figure value={activePlayers.length} label={["игрок", "игрока", "игроков"]} href="/players" />
        <Figure value={club.tournaments.length} label={["турнир", "турнира", "турниров"]} href="/tournaments" />
        <Figure value={matchesPlayed} label={["матч сыгран", "матча сыграно", "матчей сыграно"]} href="/rating" />
      </dl>

      {lastCompleted && (
        <section>
          <SectionTitle
            action={
              <Link href="/champions" className="text-brand inline-flex items-center gap-1 text-sm font-semibold">
                Зал славы <ArrowRight className="size-3.5" aria-hidden />
              </Link>
            }
          >
            Последние победители
          </SectionTitle>
          <Winners view={lastCompleted} club={club} />
        </section>
      )}

      {top.length > 0 && (
        <section>
          <SectionTitle
            action={
              <Link href="/rating" className="text-brand inline-flex items-center gap-1 text-sm font-semibold">
                Весь рейтинг <ArrowRight className="size-3.5" aria-hidden />
              </Link>
            }
          >
            Лидеры рейтинга
          </SectionTitle>
          <ol className="card divide-line divide-y">
            {top.map((s) => {
              const p = club.playersById.get(s.playerId)!;
              return (
                <li key={s.playerId}>
                  <Link href={`/players/${p.id}`} className="hover:bg-ink/[0.03] flex items-center gap-3 px-4 py-3 transition">
                    <span className="num text-muted w-5 text-center text-sm font-semibold">{s.ratingRank}</span>
                    <Avatar player={p} size="md" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-bold">{fullName(p)}</span>
                      <span className="mt-0.5 flex items-center gap-1.5">
                        <LevelBadge ntrp={p.ntrp} />
                        {s.titles.length > 0 && (
                          <span className="text-gold inline-flex items-center gap-0.5 text-[11px] font-bold">
                            <Trophy className="size-3" aria-hidden />
                            {s.titles.length}
                          </span>
                        )}
                      </span>
                    </span>
                    <span className="text-right">
                      <span className="num block text-base font-semibold">{s.rating}</span>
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
      )}

      {club.tournaments.length > (featured ? 1 : 0) && (
        <section>
          <SectionTitle
            action={
              <Link href="/tournaments" className="text-brand inline-flex items-center gap-1 text-sm font-semibold">
                Все турниры <ArrowRight className="size-3.5" aria-hidden />
              </Link>
            }
          >
            Турниры
          </SectionTitle>
          <div className="grid gap-3 lg:grid-cols-2">
            {club.tournaments
              .filter((t) => t.tournament.id !== featured?.tournament.id)
              .slice(0, 4)
              .map((view) => (
                <TournamentCard key={view.tournament.id} view={view} playersById={club.playersById} />
              ))}
          </div>
        </section>
      )}
    </div>
  );
}

function FeaturedHero({ view, today }: { view: TournamentView; today: string }) {
  const t = view.tournament;
  const live = t.status === "live";
  return (
    <section className="court-lines relative overflow-hidden rounded-3xl p-6 text-white sm:p-10">
      <CourtArt />
      <div className="relative max-w-2xl">
        <div className="flex flex-wrap items-center gap-2.5">
          {live ? (
            <StatusBadge status="live" />
          ) : (
            <span className="bg-ball text-ball-ink rounded-full px-2.5 py-1 text-xs font-bold">Ближайший турнир</span>
          )}
          {!live && <span className="text-sm font-semibold text-white/70">{relativeDay(t.date, today)}</span>}
        </div>
        <h1 className="font-display mt-5 text-4xl leading-[1.05] font-semibold tracking-tight sm:text-6xl">{t.name}</h1>
        <ul className="mt-6 space-y-2 text-[15px] text-white/85">
          <li className="flex items-center gap-2.5">
            <CalendarDays className="size-4 shrink-0 text-white/60" aria-hidden />
            <span className="first-letter:uppercase">{formatDateLong(t.date)}</span>
          </li>
          {t.startTime && (
            <li className="flex items-center gap-2.5">
              <Clock className="size-4 shrink-0 text-white/60" aria-hidden />
              Начало в {t.startTime}
              {t.gatherTime ? `, сбор в ${t.gatherTime}` : ""}
            </li>
          )}
          {t.location && (
            <li className="flex items-center gap-2.5">
              <MapPin className="size-4 shrink-0 text-white/60" aria-hidden />
              {t.location}
            </li>
          )}
        </ul>
        <div className="mt-6 flex flex-wrap gap-1.5">
          <span className="rounded-full bg-white/12 px-2.5 py-1 text-xs font-semibold">{kindOf(t).title}</span>
          {view.divisions.map((d) => (
            <span key={d.division.id} className="flex items-center gap-1.5 rounded-full bg-white/12 px-2.5 py-1 text-xs font-semibold">
              <DivisionDot color={d.division.color} className="size-2" />
              {d.division.name}
              {d.competitors.length > 0 && <span className="num text-white/60">{d.competitors.length}</span>}
            </span>
          ))}
        </div>
        <div className="mt-8 flex flex-wrap items-center gap-3">
          <Link href={`/tournaments/${t.id}`} className="btn btn-ball px-5">
            {live ? "Расписание и счёт" : "Открыть турнир"}
            <ArrowRight className="size-4" aria-hidden />
          </Link>
          {live && view.totalMatches > 0 && (
            <span className="text-sm font-semibold text-white/75">
              Сыграно {view.completedMatches} из {view.totalMatches}
            </span>
          )}
          {!live && view.participantCount > 0 && (
            <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-white/75">
              <Users className="size-4" aria-hidden />
              {count(view.participantCount, "участник", "участника", "участников")}
            </span>
          )}
        </div>
      </div>
    </section>
  );
}

function WelcomeHero({ admin }: { admin: boolean }) {
  return (
    <section className="court-lines relative overflow-hidden rounded-3xl p-6 text-white sm:p-10">
      <CourtArt />
      <div className="relative max-w-xl">
        <p className="text-xs font-bold tracking-[0.16em] text-white/60 uppercase">{CLUB_NAME}</p>
        <h1 className="font-display mt-4 text-4xl leading-[1.05] font-semibold tracking-tight sm:text-5xl">
          Турниры клуба друзей тенниса
        </h1>
        <p className="mt-4 text-[15px] leading-relaxed text-white/80">
          Расписание, счёт прямо с корта, таблицы, победители и рейтинг — всё в одном месте.
        </p>
        <div className="mt-7 flex flex-wrap gap-3">
          {admin && (
            <Link href="/tournaments/new" className="btn btn-ball px-5">
              Создать турнир
              <ArrowRight className="size-4" aria-hidden />
            </Link>
          )}
          <Link href="/tournaments" className="btn bg-white/12 px-5 text-white hover:bg-white/20">
            Все турниры
          </Link>
        </div>
      </div>
    </section>
  );
}

function Onboarding({ club, featured }: { club: Club; featured: TournamentView | null }) {
  const hasPlayers = club.players.some((p) => !p.archived);
  const steps = [
    {
      done: hasPlayers,
      title: "Добавьте игроков",
      text: "Имя, пол и уровень — этого достаточно. Фото и остальное можно добавить позже.",
      href: "/players/new",
      cta: "Добавить игрока",
      icon: UserPlus,
    },
    {
      done: Boolean(featured && featured.participantCount > 0),
      title: featured ? "Соберите состав турнира" : "Создайте турнир",
      text: featured
        ? "Распределите игроков по категориям — подходящие по уровню подсветятся."
        : "Выберите тип, укажите место и время.",
      href: featured ? `/tournaments/${featured.tournament.id}?tab=players` : "/tournaments/new",
      cta: featured ? "К составу" : "Создать турнир",
      icon: Users,
    },
    {
      done: Boolean(featured?.divisions.some((d) => d.hasSchedule)),
      title: "Проведите жеребьёвку",
      text: "Сайт сам составит расписание по раундам и кортам. В день турнира останется вносить счёт.",
      href: featured ? `/tournaments/${featured.tournament.id}?tab=schedule` : "/tournaments",
      cta: "К расписанию",
      icon: CalendarDays,
    },
  ];
  return (
    <section>
      <SectionTitle>С чего начать</SectionTitle>
      <ol className="grid gap-3 md:grid-cols-3">
        {steps.map((step, i) => (
          <li key={step.title} className={cn("card flex flex-col p-4", step.done && "opacity-60")}>
            <div className="flex items-center gap-3">
              <span className="bg-brand-soft text-brand num grid size-9 place-items-center rounded-xl text-sm font-semibold">
                {i + 1}
              </span>
              <h3 className="text-sm font-bold">{step.title}</h3>
            </div>
            <p className="text-muted mt-2.5 flex-1 text-sm leading-relaxed">{step.text}</p>
            <Link href={step.href} className="text-brand mt-3 inline-flex items-center gap-1 text-sm font-semibold">
              {step.done ? "Готово — открыть" : step.cta}
              <ArrowRight className="size-3.5" aria-hidden />
            </Link>
          </li>
        ))}
      </ol>
    </section>
  );
}

function Figure({ value, label, href }: { value: number; label: [string, string, string]; href: string }) {
  return (
    <Link href={href} className="card hover:border-brand/40 block p-4 transition">
      <dd className="num text-3xl font-semibold tracking-tight sm:text-4xl">{value}</dd>
      <dt className="text-muted mt-1 text-xs sm:text-sm">{plural(value, label[0], label[1], label[2])}</dt>
    </Link>
  );
}

function Winners({ view, club }: { view: TournamentView; club: Club }) {
  const awards = view.divisions.flatMap((d) => d.awards.map((a) => ({ award: a, division: d.division })));
  return (
    <Link
      href={`/tournaments/${view.tournament.id}`}
      className="card hover:border-gold/50 block p-4 transition sm:p-5"
    >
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
  );
}
