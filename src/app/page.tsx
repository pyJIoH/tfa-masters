import { Suspense } from "react";
import Link from "next/link";
import { ArrowRight, CalendarDays, UserPlus, Users } from "lucide-react";
import { AutoRefresh } from "@/components/auto-refresh";
import { SectionTitle } from "@/components/bits";
import {
  ClubFigures,
  HomeGrid,
  LatestResults,
  LatestWinners,
  LiveStandings,
  OtherTournaments,
  Participants,
  RatingLeaders,
  RatingRisers,
  type HomeBlock,
} from "@/components/home/blocks";
import { CourtsNow } from "@/components/home/courts-now";
import { FeaturedHero, WelcomeHero } from "@/components/home/hero";
import { MeHighlight } from "@/components/me/me-highlight";
import { MyNextMatch } from "@/components/me/my-next-match";
import { featuredTournament, type Club, type TournamentView } from "@/lib/club";
import { cn } from "@/lib/format";
import { divisionsNow, ratingRisers } from "@/lib/home";
import { nextMatches } from "@/lib/next-match";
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
    <div className="space-y-8" aria-busy="true" aria-label="Загрузка">
      <div className="skeleton h-64 rounded-3xl" />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem] xl:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="space-y-4">
          <div className="skeleton h-32" />
          <div className="skeleton h-72" />
        </div>
        <div className="hidden space-y-4 lg:block">
          <div className="skeleton h-96" />
        </div>
      </div>
    </div>
  );
}

/**
 * Главная меняется вместе с жизнью клуба:
 * — турнир идёт: ваш следующий матч, что сейчас на кортах, текущая таблица;
 * — турнир скоро: кто записался, стартовые пары, итоги прошлого турнира;
 * — турниров не намечено: итоги последнего турнира, рейтинг и его движение.
 */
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
  // Последний турнир, в котором есть результаты (завершённый «пустым» турнир не в счёт).
  const lastCompleted = completed.find((t) => t.completedMatches > 0);
  const lastHasWinners = Boolean(lastCompleted?.divisions.some((d) => d.awards.length > 0));
  const showOnboarding = access.admin && (activePlayers.length === 0 || club.tournaments.length === 0);
  // Турниры, которые уже есть на странице отдельными блоками, в общий список не повторяем.
  const shown = new Set([featured?.tournament.id, lastHasWinners ? lastCompleted?.tournament.id : undefined]);
  const others = club.tournaments.filter((t) => !shown.has(t.tournament.id)).slice(0, 4);

  const leaders = <RatingLeaders top={top} club={club} />;
  const figures = (
    <ClubFigures players={activePlayers.length} tournaments={club.tournaments.length} matches={matchesPlayed} />
  );
  const otherList = <OtherTournaments views={others} club={club} />;
  const risers = lastCompleted && (
    <RatingRisers moves={ratingRisers(club, lastCompleted.tournament.id)} tournament={lastCompleted} />
  );

  let blocks: HomeBlock[];
  if (featured?.tournament.status === "live") {
    blocks = liveBlocks(featured, club);
    blocks.push(
      { key: "winners", column: "main", mobile: 4, node: lastCompleted && <LatestWinners view={lastCompleted} club={club} /> },
      { key: "others", column: "main", mobile: 6, node: otherList },
      { key: "leaders", column: "side", mobile: 5, node: leaders },
      { key: "figures", column: "side", mobile: 7, node: figures },
    );
  } else if (featured) {
    blocks = upcomingBlocks(featured, club);
    blocks.push(
      { key: "results", column: "main", mobile: 4, node: lastCompleted && <LatestResults view={lastCompleted} club={club} /> },
      { key: "others", column: "main", mobile: 7, node: otherList },
      { key: "leaders", column: "side", mobile: 5, node: leaders },
      { key: "risers", column: "side", mobile: 6, node: risers },
      { key: "figures", column: "side", mobile: 8, node: figures },
    );
  } else {
    blocks = [
      { key: "results", column: "main", mobile: 1, node: lastCompleted && <LatestResults view={lastCompleted} club={club} /> },
      { key: "others", column: "main", mobile: 3, node: otherList },
      { key: "leaders", column: "side", mobile: 2, node: leaders },
      { key: "risers", column: "side", mobile: 4, node: risers },
      { key: "figures", column: "side", mobile: 5, node: figures },
    ];
  }

  return (
    <div className="space-y-8">
      {featured ? <FeaturedHero view={featured} today={today} /> : <WelcomeHero admin={access.admin} />}
      {showOnboarding && <Onboarding club={club} featured={featured} />}
      <HomeGrid blocks={blocks} />
      {featured && <MeHighlight />}
      {featured?.tournament.status === "live" && <AutoRefresh />}
    </div>
  );
}

/** Турнир идёт: ваш матч, корты, таблица. */
function liveBlocks(view: TournamentView, club: Club): HomeBlock[] {
  const t = view.tournament;
  const { people, next } = nextMatches(view, club.playersById, true);
  const hasTable = t.format !== "single_elimination" && view.divisions.some((d) => d.hasSchedule);
  return [
    {
      key: "me",
      column: "main",
      mobile: 1,
      node: people.length > 0 && <MyNextMatch title="Ваш следующий матч" people={people} next={next} />,
    },
    {
      key: "courts",
      column: "main",
      mobile: 2,
      node: (
        <CourtsNow
          title="Сейчас на кортах"
          divisions={divisionsNow(view, club.playersById, true)}
          href={`/tournaments/${t.id}?tab=schedule`}
        />
      ),
    },
    { key: "table", column: "side", mobile: 3, node: hasTable && <LiveStandings view={view} playersById={club.playersById} /> },
  ];
}

/** Турнир скоро: ваш первый матч и стартовые пары (если жеребьёвка уже была), состав. */
function upcomingBlocks(view: TournamentView, club: Club): HomeBlock[] {
  const t = view.tournament;
  const drawn = view.divisions.some((d) => d.hasSchedule);
  const { people, next } = nextMatches(view, club.playersById, false);
  return [
    {
      key: "me",
      column: "main",
      mobile: 1,
      node: drawn && people.length > 0 && <MyNextMatch title="Ваш первый матч" people={people} next={next} />,
    },
    {
      key: "courts",
      column: "main",
      mobile: 2,
      node: drawn && (
        <CourtsNow
          title="Кто с кем начинает"
          divisions={divisionsNow(view, club.playersById, false)}
          href={`/tournaments/${t.id}?tab=schedule`}
        />
      ),
    },
    { key: "participants", column: "main", mobile: 3, node: <Participants view={view} playersById={club.playersById} /> },
  ];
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
