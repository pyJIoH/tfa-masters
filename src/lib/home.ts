import type { DivisionColor, Match, Player, SetScore, Tournament } from "@/db/schema";
import type { Club, DivisionView, RoundView, TournamentView } from "./club";
import { groupLetter } from "./groups";
import { scheduleHref, toSide, type MatchSide } from "./next-match";
import { isPlayed } from "./standings";

/**
 * Данные для главной страницы: что сейчас происходит на кортах
 * и кто прибавил в рейтинге после последнего турнира.
 */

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
  a: MatchSide;
  b: MatchSide;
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
  byes: MatchSide;
};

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
