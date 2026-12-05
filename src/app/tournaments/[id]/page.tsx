import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CalendarDays, Clock, Flag, MapPin, Pencil, Play, RotateCcw, Settings2, Trophy } from "lucide-react";
import { AutoRefresh } from "@/components/auto-refresh";
import { BackLink, CourtArt, DivisionDot, EmptyState, PageSkeleton, SectionTitle, StatusBadge } from "@/components/bits";
import { ActionButton } from "@/components/confirm-action";
import { RosterManager, type RosterEntry, type RosterPerson } from "@/components/tournament/roster-manager";
import { ScheduleBoard } from "@/components/tournament/schedule-board";
import { SchedulePanel } from "@/components/tournament/schedule-panel";
import { Cups, StandingsTable } from "@/components/tournament/standings";
import type { MatchItem, RoundItem, SideItem } from "@/components/tournament/types";
import type { Match, Player, Tournament } from "@/db/schema";
import type { Club, DivisionView, RoundView, TournamentView } from "@/lib/club";
import { consolationBracket } from "@/lib/brackets";
import { cn, count, formatDateLong, formatNtrp, fullName, relativeDay, shortName } from "@/lib/format";
import { groupLetter, playoffSlots, qualifierLabel } from "@/lib/groups";
import { DIVISION_COLOR_CLASS, isIndividual, kindOf, rulesSummary } from "@/lib/labels";
import { MATCH_FORMATS } from "@/lib/scoring";
import { setTournamentStatus } from "@/server/actions/tournaments";
import { canScore, getAccess, type Access } from "@/server/auth";
import { getClub } from "@/server/data";
import { today as getToday } from "@/server/now";

type Props = PageProps<"/tournaments/[id]">;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const view = (await getClub()).tournamentsById.get(Number(id));
  return { title: view?.tournament.name ?? "Турнир" };
}

export default function TournamentPage({ params, searchParams }: Props) {
  return (
    <Suspense fallback={<PageSkeleton rows={5} />}>
      <TournamentContent params={params} searchParams={searchParams} />
    </Suspense>
  );
}

const TABS = [
  { key: "schedule", label: "Расписание" },
  { key: "table", label: "Таблица" },
  { key: "players", label: "Участники" },
  { key: "info", label: "О турнире" },
] as const;
type TabKey = (typeof TABS)[number]["key"];

function levelNote(d: DivisionView["division"]): string | null {
  if (d.ntrpMin !== null && d.ntrpMax !== null) {
    return d.ntrpMin === d.ntrpMax ? formatNtrp(d.ntrpMin) : `${formatNtrp(d.ntrpMin)}–${formatNtrp(d.ntrpMax)}`;
  }
  if (d.ntrpMin !== null) return `от ${formatNtrp(d.ntrpMin)}`;
  if (d.ntrpMax !== null) return `до ${formatNtrp(d.ntrpMax)}`;
  return null;
}

async function TournamentContent({ params, searchParams }: Props) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const [club, access, today] = await Promise.all([getClub(), getAccess(), getToday()]);
  const view = club.tournamentsById.get(Number(id));
  if (!view) notFound();
  const t = view.tournament;

  const division = view.divisions.find((d) => String(d.division.id) === query.d) ?? view.divisions[0];
  const defaultTab: TabKey =
    t.status === "completed" ? "table" : division?.hasSchedule || !access.admin ? "schedule" : "players";
  const tab = TABS.find((x) => x.key === query.tab)?.key ?? defaultTab;
  const scoring = canScore(access, t);
  const href = (patch: { d?: number; tab?: TabKey }) => {
    const sp = new URLSearchParams();
    sp.set("d", String(patch.d ?? division?.division.id ?? ""));
    sp.set("tab", patch.tab ?? tab);
    return `/tournaments/${t.id}?${sp}`;
  };

  return (
    <div className="space-y-6">
      <BackLink href="/tournaments">Турниры</BackLink>
      <Hero view={view} today={today} />
      {access.admin && <OrganizerBar view={view} />}

      {t.status === "completed" && view.divisions.some((d) => d.awards.length > 0) && (
        <section>
          <SectionTitle>Победители</SectionTitle>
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
      )}

      {division && (
        <>
          <div className="space-y-3">
            {view.divisions.length > 1 && (
              <nav className="flex gap-2 overflow-x-auto" aria-label="Категории">
                {view.divisions.map((d) => {
                  const active = d.division.id === division.division.id;
                  const color = DIVISION_COLOR_CLASS[d.division.color];
                  return (
                    <Link
                      key={d.division.id}
                      href={href({ d: d.division.id })}
                      scroll={false}
                      aria-current={active ? "page" : undefined}
                      className={cn(
                        "flex min-h-12 flex-1 items-center justify-center gap-2 rounded-2xl border px-4 text-sm font-bold whitespace-nowrap transition",
                        active
                          ? cn("bg-surface shadow-card ring-4", color.ring, "border-transparent")
                          : "border-line text-muted hover:text-ink",
                      )}
                    >
                      <DivisionDot color={d.division.color} />
                      {d.division.name}
                      <span className="text-muted num text-xs font-semibold">{d.competitors.length}</span>
                    </Link>
                  );
                })}
              </nav>
            )}
            <nav className="border-line -mx-4 flex gap-1 overflow-x-auto border-b px-4 sm:mx-0 sm:px-0" aria-label="Разделы турнира">
              {TABS.map((x) => (
                <Link
                  key={x.key}
                  href={href({ tab: x.key })}
                  scroll={false}
                  aria-current={tab === x.key ? "page" : undefined}
                  className={cn(
                    "-mb-px border-b-2 px-3 py-2.5 text-sm font-bold whitespace-nowrap transition",
                    tab === x.key ? "border-brand text-ink" : "text-muted hover:text-ink border-transparent",
                  )}
                >
                  {x.label}
                </Link>
              ))}
            </nav>
          </div>

          {tab === "schedule" && <ScheduleTab club={club} view={view} division={division} access={access} scoring={scoring} />}
          {tab === "table" && (
            <div className="space-y-4">
              {t.status !== "completed" && (
                <Cups view={division} tournament={t} playersById={club.playersById} showDivisionName={false} />
              )}
              <StandingsTable tournament={t} view={division} playersById={club.playersById} />
              <TableLegend tournament={t} />
            </div>
          )}
          {tab === "players" && <PlayersTab club={club} view={view} division={division} access={access} />}
          {tab === "info" && <InfoTab view={view} />}
        </>
      )}

      {t.status === "live" && <AutoRefresh />}
    </div>
  );
}

function Hero({ view, today }: { view: TournamentView; today: string }) {
  const t = view.tournament;
  const f = MATCH_FORMATS[t.matchFormat];
  const progress = view.totalMatches > 0 ? Math.round((view.completedMatches / view.totalMatches) * 100) : 0;
  return (
    <header className="court-lines relative overflow-hidden rounded-3xl p-6 text-white sm:p-8">
      <CourtArt />
      <div className="relative">
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge status={t.status} className={t.status === "live" ? "" : "bg-white/15 text-white"} />
          {t.status === "upcoming" && <span className="text-sm font-semibold text-white/70">{relativeDay(t.date, today)}</span>}
        </div>
        <h1 className="font-display mt-4 text-3xl leading-[1.1] font-semibold tracking-tight sm:text-5xl">{t.name}</h1>
        <dl className="mt-5 flex flex-col gap-2 text-[15px] text-white/85 sm:flex-row sm:flex-wrap sm:gap-x-6">
          <div className="flex items-center gap-2">
            <CalendarDays className="size-4 shrink-0 text-white/60" aria-hidden />
            <dt className="sr-only">Дата</dt>
            <dd className="first-letter:uppercase">{formatDateLong(t.date)}</dd>
          </div>
          {t.startTime && (
            <div className="flex items-center gap-2">
              <Clock className="size-4 shrink-0 text-white/60" aria-hidden />
              <dt className="sr-only">Время</dt>
              <dd>
                начало в {t.startTime}
                {t.gatherTime ? `, сбор в ${t.gatherTime}` : ""}
              </dd>
            </div>
          )}
          {t.location && (
            <div className="flex items-center gap-2">
              <MapPin className="size-4 shrink-0 text-white/60" aria-hidden />
              <dt className="sr-only">Место</dt>
              <dd>{t.location}</dd>
            </div>
          )}
        </dl>
        <div className="mt-5 flex flex-wrap gap-1.5">
          {[
            kindOf(t).title,
            f.label,
            t.noAd ? "no-ad" : null,
            t.awards === "by_gender" ? "мужской и женский кубки" : null,
            t.consolation ? "утешительная сетка" : null,
          ]
            .filter(Boolean)
            .map((chip) => (
              <span key={chip} className="rounded-full bg-white/12 px-2.5 py-1 text-xs font-semibold text-white/90">
                {chip}
              </span>
            ))}
        </div>
        {t.status === "live" && view.totalMatches > 0 && (
          <div className="mt-6">
            <div className="mb-1.5 flex justify-between text-xs font-semibold text-white/70">
              <span>
                Сыграно {view.completedMatches} из {count(view.totalMatches, "матча", "матчей", "матчей")}
              </span>
              <span className="num">{progress}%</span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-white/15">
              <div className="bg-ball h-full rounded-full transition-all" style={{ width: `${progress}%` }} />
            </div>
          </div>
        )}
      </div>
    </header>
  );
}

function OrganizerBar({ view }: { view: TournamentView }) {
  const t = view.tournament;
  const hasSchedule = view.divisions.some((d) => d.hasSchedule);
  const pending = view.totalMatches - view.completedMatches;
  const emptyDivisions = view.divisions.filter((d) => !d.hasSchedule && d.entries.length > 0);

  let hint: string;
  if (t.status === "upcoming") {
    hint = !hasSchedule
      ? "Соберите состав на вкладке «Участники», затем проведите жеребьёвку на вкладке «Расписание»."
      : "Расписание готово. Нажмите «Начать турнир», когда выйдете на корт, — после этого можно вносить счёт.";
  } else if (t.status === "live") {
    hint =
      pending > 0
        ? `Осталось сыграть: ${count(pending, "матч", "матча", "матчей")}. Счёт вносится нажатием на матч.`
        : "Все матчи сыграны — можно завершать турнир и поздравлять победителей.";
  } else {
    hint = "Турнир завершён, результаты учтены в рейтинге. Чтобы исправить счёт, верните турнир в работу.";
  }

  return (
    <section className="border-brand/25 bg-brand-soft/50 flex flex-col gap-3 rounded-2xl border p-4 sm:flex-row sm:items-center">
      <div className="flex min-w-0 flex-1 items-start gap-3">
        <span className="bg-brand text-brand-ink mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg">
          <Settings2 className="size-4" aria-hidden />
        </span>
        <div className="min-w-0">
          <p className="eyebrow text-brand">Организатору</p>
          <p className="mt-0.5 text-sm leading-relaxed">{hint}</p>
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        {t.status === "upcoming" && (
          <ActionButton
            action={setTournamentStatus.bind(null, t.id, "live")}
            className="btn btn-primary"
            disabled={!hasSchedule}
            confirm={
              emptyDivisions.length > 0
                ? {
                    title: "Начать турнир?",
                    text: `В категории «${emptyDivisions.map((d) => d.division.name).join("», «")}» ещё нет расписания. Жеребьёвку можно провести и после старта.`,
                    button: "Начать турнир",
                  }
                : undefined
            }
          >
            <Play className="size-4" aria-hidden />
            Начать турнир
          </ActionButton>
        )}
        {t.status === "live" && (
          <>
            <ActionButton
              action={setTournamentStatus.bind(null, t.id, "completed")}
              className="btn btn-primary"
              confirm={{
                title: "Завершить турнир?",
                text:
                  pending > 0
                    ? `Не сыграно: ${count(pending, "матч", "матча", "матчей")}. Итоги подведём по тем, что сыграны. Турнир можно будет вернуть в работу.`
                    : "Итоги будут подведены, а результаты учтены в рейтинге игроков.",
                button: "Завершить турнир",
              }}
            >
              <Flag className="size-4" aria-hidden />
              Завершить турнир
            </ActionButton>
            {view.completedMatches === 0 && (
              <ActionButton action={setTournamentStatus.bind(null, t.id, "upcoming")} className="btn btn-outline">
                <RotateCcw className="size-4" aria-hidden />
                Отменить старт
              </ActionButton>
            )}
          </>
        )}
        {t.status === "completed" && (
          <ActionButton
            action={setTournamentStatus.bind(null, t.id, "live")}
            className="btn btn-outline"
            confirm={{
              title: "Вернуть турнир в работу?",
              text: "Турнир снова станет активным: можно будет исправить счёт или доиграть матчи. Рейтинг пересчитается, когда вы завершите турнир снова.",
              button: "Вернуть в работу",
            }}
          >
            <RotateCcw className="size-4" aria-hidden />
            Вернуть в работу
          </ActionButton>
        )}
        <Link href={`/tournaments/${t.id}/edit`} className="btn btn-outline">
          <Pencil className="size-4" aria-hidden />
          Изменить
        </Link>
      </div>
    </section>
  );
}

function toSide(
  ids: (number | null)[],
  playersById: Map<number, Player>,
  seed: number | null | undefined,
  placeholder: string | null,
): SideItem {
  const people = ids.flatMap((id) => (id === null ? [] : (playersById.get(id) ?? [])));
  return { ids: people.map((p) => p.id), names: people.map(shortName), seed: seed ?? null, placeholder };
}

/**
 * Расписание для отрисовки. hideUnplayed — в завершённом турнире несыгранные матчи раундов
 * не показываем (сетки показываем целиком). showSeeds — рядом с именем виден номер посева.
 */
function toRounds(
  view: DivisionView,
  playersById: Map<number, Player>,
  hideUnplayed: boolean,
  showSeeds: boolean,
): RoundItem[] {
  const seedOf = new Map(view.entries.map((e) => [e.id, e.seed]));
  const seed = (entryId: number | null) => (showSeeds && entryId !== null ? seedOf.get(entryId) : null);
  // Группы + плей-офф: клетки первого круга сетки закреплены за местами в группах.
  const { groupCount, advance } = view.division;
  const slots = groupCount && advance ? playoffSlots(groupCount, advance) : [];
  const opening = view.rounds.find((r) => r.stage === "playoff");
  // Утешительная сетка: в какие матчи приходят проигравшие первого круга, а в какие — победители её же матчей.
  const consolation = view.rounds.some((r) => r.stage === "consolation")
    ? consolationBracket((opening?.matches ?? []).map((m) => m.status !== "bye"))
    : [];
  /** Кто окажется на этом месте, пока участник не определён. */
  const awaited = (round: RoundView, m: Match, side: "a" | "b") => {
    if (m.bracket === "third") return "проигравший в полуфинале";
    if (m.bracket === "consolation") {
      const feed = consolation.find((x) => x.round === m.round - (opening?.round ?? 0) && x.position === m.position)?.[side];
      return feed?.from === "main" ? "проигравший в первом круге" : null;
    }
    if (round !== opening) return null;
    const qualifier = slots[m.position]?.[side];
    return qualifier ? qualifierLabel(qualifier) : null;
  };
  return view.rounds
    .map((round) => {
      const matches: MatchItem[] = round.matches
        .filter((m: Match) => !hideUnplayed || round.stage !== "league" || m.status !== "scheduled")
        .map((m) => ({
          id: m.id,
          round: m.round,
          roundName: round.name,
          court: m.court,
          bracket: m.bracket,
          group: m.groupNo === null ? null : groupLetter(m.groupNo),
          status: m.status,
          winner: m.winner,
          sets: m.sets,
          a: toSide([m.a1, m.a2], playersById, seed(m.entryA), awaited(round, m, "a")),
          b: toSide([m.b1, m.b2], playersById, seed(m.entryB), awaited(round, m, "b")),
        }));
      return {
        key: round.key,
        stage: round.stage,
        round: round.round,
        name: round.name,
        complete: round.complete,
        matches,
        byes: round.byes.flatMap((id) => {
          const p = playersById.get(id);
          return p ? [{ id, name: shortName(p) }] : [];
        }),
      };
    })
    .filter((round) => round.matches.length > 0);
}

function ScheduleTab({
  club,
  view,
  division,
  access,
  scoring,
}: {
  club: Club;
  view: TournamentView;
  division: DivisionView;
  access: Access;
  scoring: boolean;
}) {
  const t = view.tournament;
  const knockout = t.format === "single_elimination";
  const completed = t.status === "completed";
  const rounds = toRounds(division, club.playersById, completed, knockout);
  const active = division.entries.filter((e) => !e.withdrawn).length;
  const canManage = access.admin && !completed;

  let lockedNote: string | null = null;
  if (division.hasSchedule && !scoring) {
    if (t.status === "upcoming") lockedNote = "Счёт можно будет вносить, когда организатор начнёт турнир.";
    else if (t.status === "live") lockedNote = "Счёт в этом турнире вносит организатор.";
  }

  const people =
    isIndividual(t) && !completed
      ? division.competitors
          .filter((c) => !c.withdrawn)
          .flatMap((c) => club.playersById.get(c.playerIds[0]) ?? [])
          .map((p) => ({ id: p.id, name: fullName(p) }))
      : [];

  return (
    <div className="space-y-4">
      {canManage && (
        <details className="card group" open={!division.hasSchedule}>
          <summary className="flex min-h-12 items-center justify-between gap-3 px-4 text-sm font-bold select-none">
            <span className="flex items-center gap-2">
              <Settings2 className="text-brand size-4" aria-hidden />
              {division.hasSchedule ? "Управление расписанием" : "Жеребьёвка"}
            </span>
            <span className="text-muted text-xs font-semibold group-open:hidden">показать</span>
          </summary>
          <div className="border-line border-t p-4">
            <SchedulePanel
              key={`${division.division.id}-${active}-${division.lockedRound}-${division.division.rounds}`}
              divisionId={division.division.id}
              format={t.format}
              activeCount={active}
              courtCount={Math.max(1, division.division.courts.length)}
              hasSchedule={division.hasSchedule}
              lockedRound={division.lockedRound}
              plannedRounds={division.division.rounds}
              completedMatches={division.completedMatches}
              groupCount={division.division.groupCount}
              advance={division.division.advance}
              thirdPlace={t.thirdPlace}
            />
          </div>
        </details>
      )}

      {rounds.length === 0 ? (
        <EmptyState
          icon={<CalendarDays className="size-6" aria-hidden />}
          title="Расписания пока нет"
          text={
            canManage
              ? "Соберите состав категории и проведите жеребьёвку — расписание появится здесь."
              : "Оно появится после жеребьёвки. Загляните ближе к началу турнира."
          }
        />
      ) : (
        <div className={cn("grid grid-cols-1 items-start gap-6", !knockout && "xl:grid-cols-[minmax(0,1fr)_22rem]")}>
          <ScheduleBoard
            rounds={rounds}
            formatKey={t.matchFormat}
            americano={t.format === "americano"}
            canScore={scoring}
            isAdmin={access.admin}
            live={t.status === "live"}
            currentRound={division.currentRound}
            people={people}
            lockedNote={lockedNote}
          />
          {!knockout && (
            <aside className="hidden space-y-3 xl:block">
              <h3 className="font-display flex items-center gap-2 text-base font-semibold">
                <Trophy className="text-gold size-4" aria-hidden />
                Таблица
              </h3>
              <StandingsTable tournament={t} view={division} playersById={club.playersById} compact />
            </aside>
          )}
        </div>
      )}
    </div>
  );
}

function PlayersTab({
  club,
  view,
  division,
  access,
}: {
  club: Club;
  view: TournamentView;
  division: DivisionView;
  access: Access;
}) {
  const t = view.tournament;
  const d = division.division;
  const fits = (p: Player) => (d.ntrpMin === null || p.ntrp >= d.ntrpMin) && (d.ntrpMax === null || p.ntrp <= d.ntrpMax);
  const person = (p: Player): RosterPerson => ({
    id: p.id,
    firstName: p.firstName,
    lastName: p.lastName,
    gender: p.gender,
    ntrp: p.ntrp,
    photoVersion: p.photoVersion,
    fits: fits(p),
  });
  const playedIds = new Set(
    division.matches
      .filter((m) => m.status === "completed" || m.status === "walkover")
      .flatMap((m) => [m.a1, m.a2, m.b1, m.b2])
      .filter((x): x is number => x !== null),
  );
  const entries: RosterEntry[] = division.entries.map((e) => {
    const ids = [e.player1Id, e.player2Id].filter((x): x is number => x !== null);
    return {
      entryId: e.id,
      people: ids.flatMap((pid) => club.playersById.get(pid) ?? []).map(person),
      withdrawn: e.withdrawn,
      hasResults: ids.some((pid) => playedIds.has(pid)),
    };
  });
  const candidates = club.players.filter((p) => !p.archived && !view.playerIds.has(p.id)).map(person);
  const americano = t.format === "americano";

  return (
    <RosterManager
      divisionId={d.id}
      divisionName={d.name}
      levelNote={levelNote(d)}
      individual={isIndividual(t)}
      entries={entries}
      candidates={candidates}
      canManage={access.admin && t.status !== "completed"}
      frozen={!americano && division.hasSchedule}
      willReshuffle={americano && division.hasSchedule}
    />
  );
}

function TableLegend({ tournament }: { tournament: Tournament }) {
  return (
    <p className="text-muted text-xs leading-relaxed">
      {tournament.format === "americano"
        ? "М — матчи, В — победы, П — поражения, ± — разница геймов. Очки — выигранные геймы. При равенстве очков выше тот, у кого лучше разница, затем — у кого больше побед."
        : tournament.format === "round_robin"
          ? "М — матчи, В — победы, П — поражения, ± — разница геймов. При равенстве побед у двоих решает личная встреча, далее — разница сетов и геймов."
          : tournament.format === "groups_playoff"
            ? "М — матчи, В — победы, П — поражения, ± — разница геймов. В группе при равенстве побед у двоих решает личная встреча, далее — разница сетов и геймов. Зелёным отмечены места, дающие выход в плей-офф. Итоговые места определяются по сетке; не вышедшие из групп делят места по занятому в группе."
            : tournament.consolation
              ? "Места определяются кругом сетки, в котором участник выбыл. Проигравшие в первом круге разыгрывают места между собой в утешительной сетке."
              : "Места определяются кругом сетки, в котором участник выбыл."}
    </p>
  );
}

function InfoTab({ view }: { view: TournamentView }) {
  const t = view.tournament;
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <section className="card p-5">
        <h2 className="font-display text-base font-semibold">Как играем</h2>
        <ul className="mt-3 space-y-2.5">
          {rulesSummary(t).map((rule) => (
            <li key={rule} className="flex gap-2.5 text-sm leading-relaxed">
              <span className="bg-ball mt-2 size-1.5 shrink-0 rounded-full" aria-hidden />
              {rule}
            </li>
          ))}
        </ul>
      </section>
      <div className="space-y-4">
        {t.description && (
          <section className="card p-5">
            <h2 className="font-display text-base font-semibold">От организаторов</h2>
            <p className="mt-3 text-sm leading-relaxed whitespace-pre-line">{t.description}</p>
          </section>
        )}
        <section className="card p-5">
          <h2 className="font-display text-base font-semibold">Категории и корты</h2>
          <ul className="divide-line mt-2 divide-y">
            {view.divisions.map((d) => (
              <li key={d.division.id} className="flex items-center gap-3 py-2.5 text-sm">
                <DivisionDot color={d.division.color} />
                <span className="font-bold">{d.division.name}</span>
                <span className="text-muted ml-auto text-right">
                  {d.competitors.length > 0
                    ? isIndividual(t)
                      ? count(d.competitors.length, "участник", "участника", "участников")
                      : count(d.competitors.length, "пара", "пары", "пар")
                    : "состав собирается"}
                  {d.division.groupCount !== null &&
                    d.division.advance !== null &&
                    ` · ${count(d.division.groupCount, "группа", "группы", "групп")}, в плей-офф — по ${d.division.advance}`}
                  {d.division.courts.length > 0 &&
                    ` · ${d.division.courts.length === 1 ? "корт" : "корты"} ${d.division.courts.join(", ")}`}
                </span>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
