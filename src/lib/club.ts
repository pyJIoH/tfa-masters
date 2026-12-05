import type { Bye, Division, Entry, Match, Player, Tournament } from "@/db/schema";
import { bracketRoundName, consolationRoundName } from "./brackets";
import { groupName } from "./groups";
import { hasBracket, isIndividual, supportsGenderAwards } from "./labels";
import { computeRatings, type RatingEvent, type RatingResult } from "./rating";
import {
  americanoStandings,
  eliminationStandings,
  groupsPlayoffStandings,
  isPlayed,
  roundRobinStandings,
  toCompetitor,
  type Competitor,
  type StandingRow,
} from "./standings";

/**
 * Всё содержимое базы превращается здесь в удобную для страниц модель:
 * расписания, таблицы, победители, рейтинг и статистика игроков.
 * Данных у клуба немного, поэтому всё считается «на лету» при каждом запросе —
 * так таблицы и рейтинг никогда не расходятся с введёнными результатами.
 */

export type ClubData = {
  players: Player[];
  tournaments: Tournament[];
  divisions: Division[];
  entries: Entry[];
  matches: Match[];
  byes: Bye[];
};

export type Award = {
  kind: "overall" | "men" | "women";
  title: string;
  /** Победители (несколько — при полном равенстве показателей). */
  winners: StandingRow[];
  /** Первые три места в этом зачёте. */
  podium: { place: number; row: StandingRow }[];
};

/** Этап, к которому относится раунд: раунды и туры (в том числе групповые), сетка плей-офф, утешительная сетка. */
export type RoundStage = "league" | "playoff" | "consolation";

export type RoundView = {
  /** Уникальный ключ раунда внутри категории. */
  key: string;
  stage: RoundStage;
  round: number;
  name: string;
  matches: Match[];
  byes: number[];
  /** Все матчи раунда сыграны. */
  complete: boolean;
};

export type GroupView = {
  /** Номер группы с 0. */
  group: number;
  name: string;
  rows: StandingRow[];
  /** Все матчи группы сыграны. */
  complete: boolean;
  /** Кто сейчас занимает места, дающие выход в плей-офф. */
  passing: number[];
};

export type DivisionView = {
  division: Division;
  entries: Entry[];
  competitors: Competitor[];
  matches: Match[];
  rounds: RoundView[];
  /** Итоговые места категории. */
  standings: StandingRow[];
  /** Таблицы групп (только для формата «группы + плей-офф» после жеребьёвки). */
  groups: GroupView[];
  awards: Award[];
  totalMatches: number;
  completedMatches: number;
  /** Первый раунд, в котором остались несыгранные матчи. */
  currentRound: number | null;
  /** Последний раунд, в котором уже есть результаты (0 — результатов нет). */
  lockedRound: number;
  hasSchedule: boolean;
};

export type TournamentView = {
  tournament: Tournament;
  divisions: DivisionView[];
  participantCount: number;
  playerIds: Set<number>;
  totalMatches: number;
  completedMatches: number;
};

export type PlayerResult = {
  tournamentId: number;
  divisionId: number;
  rank: number;
  placeLabel: string | null;
  points: number;
  titles: string[];
};

export type PlayerStats = {
  playerId: number;
  rating: number;
  /** Место в рейтинге среди сыгравших хотя бы один матч; null — ещё не играл. */
  ratingRank: number | null;
  /** Изменение рейтинга за последний турнир. */
  lastChange: number | null;
  tournaments: number;
  matches: number;
  wins: number;
  losses: number;
  draws: number;
  gamesFor: number;
  gamesAgainst: number;
  titles: { tournamentId: number; divisionId: number; title: string }[];
  results: PlayerResult[];
};

export type Club = {
  players: Player[];
  playersById: Map<number, Player>;
  tournaments: TournamentView[];
  tournamentsById: Map<number, TournamentView>;
  ratings: RatingResult;
  stats: Map<number, PlayerStats>;
};

const STAGES: RoundStage[] = ["league", "playoff", "consolation"];

function stageOf(m: Match): RoundStage {
  if (m.bracket === "consolation") return "consolation";
  return m.bracket === null ? "league" : "playoff";
}

function buildRounds(tournament: Tournament, matches: Match[], byes: Bye[]): RoundView[] {
  // Последний круг основной сетки — финал; утешительный финал играется в том же круге.
  const finalRound = matches.filter((m) => m.bracket === "main").reduce((max, m) => Math.max(max, m.round), 0);
  return STAGES.flatMap((stage) => {
    const own = matches.filter((m) => stageOf(m) === stage);
    const ownByes = stage === "league" ? byes : [];
    const numbers = [...new Set([...own.map((m) => m.round), ...ownByes.map((b) => b.round)])].sort((a, b) => a - b);
    return numbers.map((round) => {
      const roundMatches = own
        .filter((m) => m.round === round)
        .sort((a, b) => Number(a.bracket === "third") - Number(b.bracket === "third") || a.position - b.position);
      let name: string;
      if (stage === "playoff") name = bracketRoundName(round, finalRound);
      else if (stage === "consolation") name = consolationRoundName(round, finalRound);
      else if (tournament.format === "americano") name = `Раунд ${round}`;
      else name = `Тур ${round}`;
      return {
        key: `${stage}-${round}`,
        stage,
        round,
        name,
        matches: roundMatches,
        byes: ownByes.filter((b) => b.round === round).map((b) => b.playerId),
        complete: roundMatches.length > 0 && roundMatches.every((m) => m.status !== "scheduled"),
      };
    });
  });
}

function buildAwards(
  tournament: Tournament,
  standings: StandingRow[],
  playersById: Map<number, Player>,
  hasResults: boolean,
): Award[] {
  if (!hasResults) return [];
  // В зачёт кубков идут только те, кто доиграл турнир и провёл хотя бы один матч.
  const eligible = standings.filter((r) => !r.competitor.withdrawn && r.rank > 0 && r.played > 0);

  const make = (kind: Award["kind"], title: string, rows: StandingRow[]): Award | null => {
    if (rows.length === 0) return null;
    // Места внутри зачёта: равные показатели — одно место.
    const placed: { place: number; row: StandingRow }[] = [];
    rows.forEach((row, i) => {
      const prev = placed[i - 1];
      placed.push({ place: prev && prev.row.rank === row.rank ? prev.place : i + 1, row });
    });
    // Там, где есть сетка, победитель появляется только после финала.
    if (hasBracket(tournament.format) && placed[0].row.rank !== 1) return null;
    return {
      kind,
      title,
      winners: placed.filter((p) => p.place === 1).map((p) => p.row),
      podium: placed.filter((p) => p.place <= 3),
    };
  };

  if (tournament.awards === "by_gender" && supportsGenderAwards(tournament)) {
    const ofGender = (g: "M" | "F") => eligible.filter((r) => playersById.get(r.competitor.playerIds[0])?.gender === g);
    return [make("men", "Мужской кубок", ofGender("M")), make("women", "Женский кубок", ofGender("F"))].filter(
      (a): a is Award => a !== null,
    );
  }
  const overall = make("overall", "Победитель", eligible);
  return overall ? [overall] : [];
}

function buildDivision(
  tournament: Tournament,
  division: Division,
  entries: Entry[],
  matches: Match[],
  byes: Bye[],
  playersById: Map<number, Player>,
): DivisionView {
  const nameOf = (c: Competitor) => {
    const p = playersById.get(c.playerIds[0]);
    return p ? `${p.lastName} ${p.firstName}` : "";
  };
  const competitors = entries.map(toCompetitor).sort((a, b) => nameOf(a).localeCompare(nameOf(b), "ru"));
  const ordered = [...matches].sort((a, b) => a.round - b.round || a.position - b.position);
  // Технические «проходы» в сетке за матчи не считаем.
  const real = ordered.filter((m) => m.status !== "bye");

  let standings: StandingRow[];
  let groups: GroupView[] = [];
  if (tournament.format === "americano") standings = americanoStandings(competitors, ordered, byes);
  else if (tournament.format === "round_robin") standings = roundRobinStandings(competitors, ordered);
  else if (tournament.format === "groups_playoff") {
    const advance = division.advance ?? 2;
    const result = groupsPlayoffStandings(competitors, ordered, advance);
    standings = result.overall;
    groups = result.groups.map((g) => ({
      ...g,
      name: groupName(g.group),
      passing: g.rows.some((r) => r.played > 0)
        ? g.rows
            .filter((r) => !r.competitor.withdrawn)
            .slice(0, advance)
            .map((r) => r.competitor.entryId)
        : [],
    }));
  } else standings = eliminationStandings(competitors, ordered);

  const completed = real.filter(isPlayed);
  const pending = real.filter((m) => m.status === "scheduled");
  const rounds = buildRounds(tournament, ordered, byes);

  return {
    division,
    entries,
    competitors,
    matches: ordered,
    rounds,
    standings,
    groups,
    awards: buildAwards(tournament, standings, playersById, completed.length > 0),
    totalMatches: real.length,
    completedMatches: completed.length,
    currentRound: pending.length > 0 ? Math.min(...pending.map((m) => m.round)) : null,
    lockedRound: completed.reduce((max, m) => Math.max(max, m.round), 0),
    hasSchedule: ordered.length > 0,
  };
}

function groupBy<T>(items: T[], keyOf: (item: T) => number): Map<number, T[]> {
  const map = new Map<number, T[]>();
  for (const item of items) {
    const key = keyOf(item);
    const list = map.get(key);
    if (list) list.push(item);
    else map.set(key, [item]);
  }
  return map;
}

export function buildClub(data: ClubData): Club {
  const playersById = new Map(data.players.map((p) => [p.id, p]));
  const divisionsByTournament = groupBy(data.divisions, (d) => d.tournamentId);
  const entriesByDivision = groupBy(data.entries, (e) => e.divisionId);
  const matchesByDivision = groupBy(data.matches, (m) => m.divisionId);
  const byesByDivision = groupBy(data.byes, (b) => b.divisionId);

  const tournaments: TournamentView[] = data.tournaments
    .map((tournament) => {
      const divisions = (divisionsByTournament.get(tournament.id) ?? [])
        .sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id)
        .map((division) =>
          buildDivision(
            tournament,
            division,
            entriesByDivision.get(division.id) ?? [],
            matchesByDivision.get(division.id) ?? [],
            byesByDivision.get(division.id) ?? [],
            playersById,
          ),
        );
      const playerIds = new Set<number>();
      for (const d of divisions) for (const c of d.competitors) for (const id of c.playerIds) playerIds.add(id);
      return {
        tournament,
        divisions,
        playerIds,
        participantCount: playerIds.size,
        totalMatches: divisions.reduce((s, d) => s + d.totalMatches, 0),
        completedMatches: divisions.reduce((s, d) => s + d.completedMatches, 0),
      };
    })
    // Новые турниры — первыми.
    .sort((a, b) => b.tournament.date.localeCompare(a.tournament.date) || b.tournament.id - a.tournament.id);

  // --- Рейтинг и статистика считаются только по завершённым турнирам ---
  const finished = tournaments
    .filter((t) => t.tournament.status === "completed")
    .sort((a, b) => a.tournament.date.localeCompare(b.tournament.date) || a.tournament.id - b.tournament.id);

  const events: RatingEvent[] = finished.map((t) => ({
    tournamentId: t.tournament.id,
    matches: t.divisions
      .flatMap((d) => d.matches)
      .filter((m) => m.status === "completed")
      .sort((a, b) => a.round - b.round || a.divisionId - b.divisionId || a.position - b.position)
      .map((m) => ({
        a: [m.a1, m.a2].filter((id): id is number => id !== null),
        b: [m.b1, m.b2].filter((id): id is number => id !== null),
        gamesA: m.gamesA ?? 0,
        gamesB: m.gamesB ?? 0,
        winner: m.winner,
      })),
  }));
  const ratings = computeRatings(data.players, events);

  const stats = new Map<number, PlayerStats>();
  for (const p of data.players) {
    stats.set(p.id, {
      playerId: p.id,
      rating: Math.round(ratings.current.get(p.id) ?? 0),
      ratingRank: null,
      lastChange: null,
      tournaments: 0,
      matches: 0,
      wins: 0,
      losses: 0,
      draws: 0,
      gamesFor: 0,
      gamesAgainst: 0,
      titles: [],
      results: [],
    });
  }

  for (const t of finished) {
    const changes = ratings.byTournament.get(t.tournament.id);
    for (const id of t.playerIds) {
      const s = stats.get(id);
      if (!s) continue;
      s.tournaments += 1;
      const change = changes?.get(id);
      s.lastChange = change ? Math.round(change.after) - Math.round(change.before) : null;
    }
    for (const d of t.divisions) {
      for (const m of d.matches) {
        if (m.status !== "completed") continue;
        const sides: [(number | null)[], number, number, "A" | "B"][] = [
          [[m.a1, m.a2], m.gamesA ?? 0, m.gamesB ?? 0, "A"],
          [[m.b1, m.b2], m.gamesB ?? 0, m.gamesA ?? 0, "B"],
        ];
        for (const [ids, won, lost, side] of sides) {
          for (const id of ids) {
            const s = id === null ? undefined : stats.get(id);
            if (!s) continue;
            s.matches += 1;
            s.gamesFor += won;
            s.gamesAgainst += lost;
            if (m.winner === null) s.draws += 1;
            else if (m.winner === side) s.wins += 1;
            else s.losses += 1;
          }
        }
      }
      const titlesByEntry = new Map<number, string[]>();
      for (const award of d.awards) {
        for (const row of award.winners) {
          const list = titlesByEntry.get(row.competitor.entryId) ?? [];
          list.push(award.title);
          titlesByEntry.set(row.competitor.entryId, list);
        }
      }
      for (const row of d.standings) {
        const titles = titlesByEntry.get(row.competitor.entryId) ?? [];
        for (const id of row.competitor.playerIds) {
          const s = stats.get(id);
          if (!s) continue;
          s.results.push({
            tournamentId: t.tournament.id,
            divisionId: d.division.id,
            rank: row.rank,
            placeLabel: row.placeLabel,
            points: row.points,
            titles,
          });
          for (const title of titles) {
            s.titles.push({ tournamentId: t.tournament.id, divisionId: d.division.id, title });
          }
        }
      }
    }
  }

  const ranked = [...stats.values()]
    .filter((s) => s.matches > 0 && !playersById.get(s.playerId)?.archived)
    .sort((a, b) => b.rating - a.rating || b.wins - a.wins);
  ranked.forEach((s, i) => {
    s.ratingRank = i > 0 && ranked[i - 1].rating === s.rating ? ranked[i - 1].ratingRank : i + 1;
  });

  return {
    players: data.players,
    playersById,
    tournaments,
    tournamentsById: new Map(tournaments.map((t) => [t.tournament.id, t])),
    ratings,
    stats,
  };
}

/** Турнир, который показываем как «активный»: идущий, иначе ближайший предстоящий. */
export function featuredTournament(club: Club): TournamentView | null {
  const live = club.tournaments.filter((t) => t.tournament.status === "live");
  if (live.length > 0) return live[live.length - 1];
  const upcoming = club.tournaments.filter((t) => t.tournament.status === "upcoming");
  // Список отсортирован от новых к старым — ближайший предстоящий стоит последним.
  return upcoming.length > 0 ? upcoming[upcoming.length - 1] : null;
}

export function competitorLabel(c: Competitor, playersById: Map<number, Player>, short = false): string {
  return c.playerIds
    .map((id) => {
      const p = playersById.get(id);
      if (!p) return "?";
      const last = p.lastName.trim();
      if (short) return last ? `${p.firstName} ${last[0]}.` : p.firstName;
      return `${p.firstName} ${p.lastName}`.trim();
    })
    .join(" / ");
}

export { isIndividual };
