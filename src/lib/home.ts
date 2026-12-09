import type { DivisionColor, Match, Player, SetScore, Tournament } from "@/db/schema";
import type { Club, DivisionView, RoundView, TournamentView } from "./club";
import { count, fullName, shortName } from "./format";
import { groupLetter } from "./groups";
import { isPlayed } from "./standings";

/**
 * Данные для главной страницы: что сейчас происходит на кортах, где и с кем играет
 * выбранный посетителем игрок, кто прибавил в рейтинге после последнего турнира.
 */

/** Сторона матча: id и короткие имена («Анна К.»). */
export type HomeSide = { ids: number[]; names: string[] };

export type HomeMatch = {
  id: number;
  /** Подпись над матчем: «Корт 1», «Группа A · Корт 2», «За 3-е место · Корт 1». */
  label: string;
  /**
   * done — сыгран; playing — идёт на корте; queued — следующий на том же корте;
   * scheduled — ещё не начался (турнир не стартовал или корт не назначен).
   */
  state: "done" | "playing" | "queued" | "scheduled";
  walkover: boolean;
  winner: "A" | "B" | null;
  sets: SetScore[] | null;
  a: HomeSide;
  b: HomeSide;
};

export type DivisionNow = {
  divisionId: number;
  name: string;
  color: DivisionColor;
  /** Ссылка на расписание категории — сразу к текущему раунду. */
  href: string;
  /** playing — есть несыгранные матчи; finished — всё сыграно; no-schedule — жеребьёвки ещё не было. */
  state: "playing" | "finished" | "no-schedule";
  /** «Раунд 4 из 9», «Тур 2», «Полуфинал». */
  roundTitle: string | null;
  matches: HomeMatch[];
  /** Кто пропускает текущий раунд (американо). */
  byes: HomeSide;
};

export function scheduleHref(t: Tournament, d: DivisionView, round?: number | null): string {
  return `/tournaments/${t.id}?d=${d.division.id}&tab=schedule${round ? `#round-${round}` : ""}`;
}

function toSide(ids: (number | null)[], playersById: Map<number, Player>): HomeSide {
  const people = ids.flatMap((id) => (id === null ? [] : (playersById.get(id) ?? [])));
  return { ids: people.map((p) => p.id), names: people.map(shortName) };
}

const sideIds = (m: Match) => [m.a1, m.a2, m.b1, m.b2].filter((id): id is number => id !== null);

/** Корты по порядку: «1», «2», … «10»; матчи без корта — в конце. */
function compareCourts(a: string | null, b: string | null): number {
  if (a === b) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  return a.localeCompare(b, "ru", { numeric: true });
}

function matchLabel(m: Match, withStage: boolean): string {
  const parts: string[] = [];
  if (withStage && m.bracket === "consolation") parts.push("Утешительная");
  if (m.groupNo !== null) parts.push(`Группа ${groupLetter(m.groupNo)}`);
  if (m.bracket === "third") parts.push("За 3-е место");
  if (m.court) parts.push(`Корт ${m.court}`);
  else if (m.bracket !== "third") parts.push("Корт по готовности");
  return parts.join(" · ");
}

/** Раунды категории, которые играются сейчас (в плей-офф основная и утешительная сетки могут идти одновременно). */
function currentRounds(d: DivisionView): RoundView[] {
  return d.currentRound === null ? [] : d.rounds.filter((r) => r.round === d.currentRound);
}

function roundTitle(t: Tournament, d: DivisionView, rounds: RoundView[]): string | null {
  if (rounds.length === 0) return null;
  const title = rounds.map((r) => r.name).join(" · ");
  // В американо полезно видеть, сколько раундов впереди.
  const league = d.rounds.filter((r) => r.stage === "league");
  if (t.format === "americano" && rounds.length === 1 && league.length > 1) return `${title} из ${league.length}`;
  return title;
}

/**
 * Текущий раунд каждой категории: кто на каком корте играет и чем закончились уже сыгранные матчи.
 * live=false — турнир ещё не начался: показываем стартовые пары без пометки «играют».
 */
export function divisionsNow(view: TournamentView, playersById: Map<number, Player>, live: boolean): DivisionNow[] {
  const t = view.tournament;
  return view.divisions.map((d) => {
    const rounds = currentRounds(d);
    const withStage = new Set(rounds.map((r) => r.stage)).size > 1;
    const ordered = rounds
      .flatMap((r) => r.matches)
      .filter((m) => m.status !== "bye")
      .map((m, i) => ({ m, i }))
      .sort((x, y) => compareCourts(x.m.court, y.m.court) || x.i - y.i)
      .map((x) => x.m);
    const busyCourts = new Set<string>();
    const matches = ordered.map((m): HomeMatch => {
      let state: HomeMatch["state"];
      if (isPlayed(m)) state = "done";
      else if (!live || m.court === null) state = "scheduled";
      else if (busyCourts.has(m.court)) state = "queued";
      else {
        state = "playing";
        busyCourts.add(m.court);
      }
      return {
        id: m.id,
        label: matchLabel(m, withStage),
        state,
        walkover: m.status === "walkover",
        winner: m.winner,
        sets: m.sets,
        a: toSide([m.a1, m.a2], playersById),
        b: toSide([m.b1, m.b2], playersById),
      };
    });
    return {
      divisionId: d.division.id,
      name: d.division.name,
      color: d.division.color,
      href: scheduleHref(t, d, d.currentRound),
      state: !d.hasSchedule ? "no-schedule" : d.currentRound === null ? "finished" : "playing",
      roundTitle: roundTitle(t, d, rounds),
      matches,
      byes: toSide(
        rounds.filter((r) => r.stage === "league").flatMap((r) => r.byes),
        playersById,
      ),
    };
  });
}

// --- «Ваш следующий матч» ---

export type MyNext = {
  /** Категория игрока (если категорий несколько). */
  division: { name: string; color: DivisionColor } | null;
  href: string;
  /** Жеребьёвка в категории уже проведена. */
  scheduled: boolean;
  /** Место в таблице: «3-е место из 9 · 8 очков». */
  standing: string | null;
  /** Игрок пропускает текущий раунд: «Раунд 4». */
  resting: string | null;
  match: {
    /** «Раунд 5 · Корт 2», «Матч за 3-е место». */
    title: string;
    /** «Сейчас», «Следующий раунд», «Через 2 раунда», «Первый матч». */
    when: string;
    now: boolean;
    mine: HomeSide;
    /** Пустая сторона — соперник ещё определяется. */
    rivals: HomeSide;
  } | null;
};

export type Person = { id: number; name: string; group: string | null };

function standingOf(t: Tournament, d: DivisionView, playerId: number): string | null {
  if (d.completedMatches === 0) return null;
  const has = (ids: number[]) => ids.includes(playerId);
  if (d.groups.length > 0) {
    for (const g of d.groups) {
      const row = g.rows.find((r) => has(r.competitor.playerIds));
      if (row) return row.played > 0 && row.rank > 0 ? `${row.rank}-е место · ${g.name}` : null;
    }
    return null;
  }
  if (t.format === "single_elimination") return null;
  const row = d.standings.find((r) => has(r.competitor.playerIds));
  if (!row || row.rank === 0 || row.played === 0) return null;
  const total = d.standings.filter((r) => !r.competitor.withdrawn).length;
  const score =
    t.format === "americano"
      ? count(row.points, "очко", "очка", "очков")
      : count(row.wins, "победа", "победы", "побед");
  return `${row.rank}-е место из ${total} · ${score}`;
}

function roundUnit(t: Tournament, round: RoundView): [string, string, string] {
  if (round.stage !== "league") return ["круг", "круга", "кругов"];
  return t.format === "americano" ? ["раунд", "раунда", "раундов"] : ["тур", "тура", "туров"];
}

function nextFor(t: Tournament, d: DivisionView, playerId: number, playersById: Map<number, Player>, live: boolean, multi: boolean): MyNext {
  const result: MyNext = {
    division: multi ? { name: d.division.name, color: d.division.color } : null,
    href: scheduleHref(t, d),
    scheduled: d.hasSchedule,
    standing: live ? standingOf(t, d, playerId) : null,
    resting: null,
    match: null,
  };
  for (const round of d.rounds) {
    if (round.complete) continue;
    const m = round.matches.find((x) => x.status === "scheduled" && sideIds(x).includes(playerId));
    if (m) {
      const a = toSide([m.a1, m.a2], playersById);
      const b = toSide([m.b1, m.b2], playersById);
      const mineIsA = a.ids.includes(playerId);
      const ahead = d.currentRound === null ? 0 : m.round - d.currentRound;
      const unit = roundUnit(t, round);
      let when: string;
      if (!live) when = "Первый матч";
      else if (ahead <= 0) when = "Сейчас";
      else if (ahead === 1) when = `Следующий ${unit[0]}`;
      else when = `Через ${count(ahead, ...unit)}`;
      result.match = {
        title: m.bracket === "third" ? "Матч за 3-е место" : `${round.name}${m.court ? ` · Корт ${m.court}` : ""}`,
        when,
        now: live && ahead <= 0,
        mine: mineIsA ? a : b,
        rivals: mineIsA ? b : a,
      };
      result.href = scheduleHref(t, d, m.round);
      return result;
    }
    // Пропуск раунда отмечаем, но продолжаем искать следующий матч.
    if (result.resting === null && round.byes.includes(playerId)) result.resting = round.name;
  }
  return result;
}

/** Участники турнира (для выбора «это я») и следующий матч каждого из них. */
export function nextMatches(
  view: TournamentView,
  playersById: Map<number, Player>,
  live: boolean,
): { people: Person[]; next: Record<number, MyNext> } {
  const multi = view.divisions.length > 1;
  const people: Person[] = [];
  const next: Record<number, MyNext> = {};
  for (const d of view.divisions) {
    for (const c of d.competitors) {
      if (c.withdrawn) continue;
      for (const id of c.playerIds) {
        const p = playersById.get(id);
        if (!p || id in next) continue;
        people.push({ id, name: fullName(p), group: multi ? d.division.name : null });
        next[id] = nextFor(view.tournament, d, id, playersById, live, multi);
      }
    }
  }
  return { people, next };
}

// --- Рейтинг ---

export type RatingMove = { player: Player; rating: number; delta: number };

/** Кто больше всех прибавил в рейтинге по итогам турнира. */
export function ratingRisers(club: Club, tournamentId: number, limit = 3): RatingMove[] {
  const changes = club.ratings.byTournament.get(tournamentId);
  if (!changes) return [];
  return [...changes]
    .flatMap(([id, c]) => {
      const player = club.playersById.get(id);
      if (!player || player.archived) return [];
      const rating = Math.round(c.after);
      return [{ player, rating, delta: rating - Math.round(c.before) }];
    })
    .filter((x) => x.delta > 0)
    .sort((a, b) => b.delta - a.delta || b.rating - a.rating)
    .slice(0, limit);
}
