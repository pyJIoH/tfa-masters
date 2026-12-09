import type { DivisionColor, Match, Player, Tournament } from "@/db/schema";
import type { DivisionView, RoundView, TournamentView } from "./club";
import { count, fullName, shortName } from "./format";

/**
 * Где, когда и с кем играет участник идущего или предстоящего турнира.
 * Используется на главной («Ваш следующий матч»), на странице турнира и в карточке игрока.
 */

/** Сторона матча: id и короткие имена («Анна К.»). */
export type MatchSide = { ids: number[]; names: string[] };

export function scheduleHref(t: Tournament, d: DivisionView, round?: number | null): string {
  return `/tournaments/${t.id}?d=${d.division.id}&tab=schedule${round ? `#round-${round}` : ""}`;
}

export function toSide(ids: (number | null)[], playersById: Map<number, Player>): MatchSide {
  const people = ids.flatMap((id) => (id === null ? [] : (playersById.get(id) ?? [])));
  return { ids: people.map((p) => p.id), names: people.map(shortName) };
}

const sideIds = (m: Match) => [m.a1, m.a2, m.b1, m.b2].filter((id): id is number => id !== null);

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
    mine: MatchSide;
    /** Пустая сторона — соперник ещё определяется. */
    rivals: MatchSide;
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
