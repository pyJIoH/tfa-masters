import type { Bye, Entry, Match } from "@/db/schema";
import { bracketSize } from "./brackets";

/** Участник таблицы: игрок (личный зачёт) или постоянная пара. */
export type Competitor = {
  entryId: number;
  playerIds: number[];
  withdrawn: boolean;
  seed: number | null;
};

export type StandingRow = {
  competitor: Competitor;
  /** Место с 1; у полностью равных — одинаковое. 0 — место ещё не определено. */
  rank: number;
  /** Подпись места для плей-офф: «3–4», «5–8». */
  placeLabel: string | null;
  played: number;
  wins: number;
  losses: number;
  draws: number;
  setsFor: number;
  setsAgainst: number;
  gamesFor: number;
  gamesAgainst: number;
  /** Очки: в американо — выигранные геймы, в круговом — победы. */
  points: number;
  byes: number;
};

export function toCompetitor(entry: Entry): Competitor {
  return {
    entryId: entry.id,
    playerIds: entry.player2Id ? [entry.player1Id, entry.player2Id] : [entry.player1Id],
    withdrawn: entry.withdrawn,
    seed: entry.seed,
  };
}

function emptyRow(competitor: Competitor): StandingRow {
  return {
    competitor,
    rank: 0,
    placeLabel: null,
    played: 0,
    wins: 0,
    losses: 0,
    draws: 0,
    setsFor: 0,
    setsAgainst: 0,
    gamesFor: 0,
    gamesAgainst: 0,
    points: 0,
    byes: 0,
  };
}

export const isPlayed = (m: Match) => m.status === "completed" || m.status === "walkover";

function setsWon(m: Match): [number, number] {
  let a = 0;
  let b = 0;
  for (const [x, y] of m.sets ?? []) {
    if (x > y) a += 1;
    else if (y > x) b += 1;
  }
  return [a, b];
}

function assignRanks(rows: StandingRow[], same: (a: StandingRow, b: StandingRow) => boolean) {
  rows.forEach((row, i) => {
    row.rank = i > 0 && same(rows[i - 1], row) ? rows[i - 1].rank : i + 1;
  });
}

/**
 * Американо: личный зачёт. Очки = выигранные геймы.
 * При равенстве — разница геймов, затем число побед.
 */
export function americanoStandings(competitors: Competitor[], matches: Match[], byes: Bye[]): StandingRow[] {
  const rows = new Map<number, StandingRow>();
  for (const c of competitors) rows.set(c.playerIds[0], emptyRow(c));

  for (const m of matches) {
    if (m.status !== "completed") continue;
    const gamesA = m.gamesA ?? 0;
    const gamesB = m.gamesB ?? 0;
    const sides: [(number | null)[], number, number, "A" | "B"][] = [
      [[m.a1, m.a2], gamesA, gamesB, "A"],
      [[m.b1, m.b2], gamesB, gamesA, "B"],
    ];
    for (const [ids, won, lost, side] of sides) {
      for (const id of ids) {
        const row = id === null ? undefined : rows.get(id);
        if (!row) continue;
        row.played += 1;
        row.gamesFor += won;
        row.gamesAgainst += lost;
        row.points += won;
        if (m.winner === null) row.draws += 1;
        else if (m.winner === side) row.wins += 1;
        else row.losses += 1;
      }
    }
  }
  for (const bye of byes) {
    const row = rows.get(bye.playerId);
    if (row) row.byes += 1;
  }

  const diff = (r: StandingRow) => r.gamesFor - r.gamesAgainst;
  const list = [...rows.values()].sort(
    (x, y) => y.points - x.points || diff(y) - diff(x) || y.wins - x.wins || x.played - y.played,
  );
  assignRanks(list, (x, y) => x.points === y.points && diff(x) === diff(y) && x.wins === y.wins);
  return list;
}

/**
 * Круговой турнир: побеждает тот, у кого больше побед.
 * При равенстве — личная встреча (если равны двое), затем разница сетов и геймов.
 */
export function roundRobinStandings(competitors: Competitor[], matches: Match[]): StandingRow[] {
  const rows = new Map<number, StandingRow>();
  for (const c of competitors) rows.set(c.entryId, emptyRow(c));
  const beat = new Set<string>();

  for (const m of matches) {
    if (!isPlayed(m) || m.entryA === null || m.entryB === null || m.winner === null) continue;
    const a = rows.get(m.entryA);
    const b = rows.get(m.entryB);
    if (!a || !b) continue;
    const [setsA, setsB] = setsWon(m);
    a.played += 1;
    b.played += 1;
    a.setsFor += setsA;
    a.setsAgainst += setsB;
    b.setsFor += setsB;
    b.setsAgainst += setsA;
    a.gamesFor += m.gamesA ?? 0;
    a.gamesAgainst += m.gamesB ?? 0;
    b.gamesFor += m.gamesB ?? 0;
    b.gamesAgainst += m.gamesA ?? 0;
    const [winner, loser] = m.winner === "A" ? [a, b] : [b, a];
    winner.wins += 1;
    winner.points += 1;
    loser.losses += 1;
    beat.add(`${winner.competitor.entryId}>${loser.competitor.entryId}`);
  }

  const setDiff = (r: StandingRow) => r.setsFor - r.setsAgainst;
  const gameDiff = (r: StandingRow) => r.gamesFor - r.gamesAgainst;
  const list = [...rows.values()].sort(
    (x, y) =>
      y.wins - x.wins || setDiff(y) - setDiff(x) || gameDiff(y) - gameDiff(x) || y.gamesFor - x.gamesFor || x.losses - y.losses,
  );

  // Личная встреча решает, если по победам равны ровно двое.
  const decidedByH2H = new Set<number>();
  for (let i = 0; i + 1 < list.length; i++) {
    const tiedHere = list.filter((r) => r.wins === list[i].wins && r.played > 0).length;
    if (tiedHere !== 2 || list[i + 1].wins !== list[i].wins) continue;
    const upper = list[i].competitor.entryId;
    const lower = list[i + 1].competitor.entryId;
    if (beat.has(`${lower}>${upper}`)) {
      [list[i], list[i + 1]] = [list[i + 1], list[i]];
      decidedByH2H.add(i + 1);
    } else if (beat.has(`${upper}>${lower}`)) {
      decidedByH2H.add(i + 1);
    }
  }

  list.forEach((row, i) => {
    const prev = list[i - 1];
    const same =
      i > 0 &&
      !decidedByH2H.has(i) &&
      prev.wins === row.wins &&
      prev.losses === row.losses &&
      setDiff(prev) === setDiff(row) &&
      gameDiff(prev) === gameDiff(row);
    row.rank = same ? prev.rank : i + 1;
  });
  return list;
}

/** Плей-офф: места определяются кругом, в котором участник проиграл. */
export function eliminationStandings(competitors: Competitor[], matches: Match[]): StandingRow[] {
  const rows = new Map<number, StandingRow>();
  for (const c of competitors) rows.set(c.entryId, emptyRow(c));

  const main = matches.filter((m) => m.bracket !== "third");
  const totalRounds = main.reduce((max, m) => Math.max(max, m.round), 0);
  const size = bracketSize(Math.max(2, competitors.length));
  const hasThird = matches.some((m) => m.bracket === "third");

  for (const m of matches) {
    if (!isPlayed(m) || m.winner === null) continue;
    const winnerId = m.winner === "A" ? m.entryA : m.entryB;
    const loserId = m.winner === "A" ? m.entryB : m.entryA;
    const winner = winnerId === null ? undefined : rows.get(winnerId);
    const loser = loserId === null ? undefined : rows.get(loserId);
    const [setsA, setsB] = setsWon(m);
    const tally = (row: StandingRow | undefined, side: "A" | "B") => {
      if (!row) return;
      row.played += 1;
      row.setsFor += side === "A" ? setsA : setsB;
      row.setsAgainst += side === "A" ? setsB : setsA;
      row.gamesFor += (side === "A" ? m.gamesA : m.gamesB) ?? 0;
      row.gamesAgainst += (side === "A" ? m.gamesB : m.gamesA) ?? 0;
    };
    tally(winner, m.winner);
    tally(loser, m.winner === "A" ? "B" : "A");
    if (winner) {
      winner.wins += 1;
      winner.points += 1;
    }
    if (loser) loser.losses += 1;

    if (m.bracket === "third") {
      if (winner) Object.assign(winner, { rank: 3, placeLabel: "3" });
      if (loser) Object.assign(loser, { rank: 4, placeLabel: "4" });
    } else if (m.round === totalRounds) {
      if (winner) Object.assign(winner, { rank: 1, placeLabel: "1" });
      if (loser) Object.assign(loser, { rank: 2, placeLabel: "2" });
    } else if (loser && !(hasThird && m.round === totalRounds - 1)) {
      const from = size / 2 ** m.round + 1;
      const to = size / 2 ** (m.round - 1);
      loser.rank = from;
      loser.placeLabel = from === to ? String(from) : `${from}–${to}`;
    }
  }

  // Сначала те, чьё место известно, затем остальные.
  return [...rows.values()].sort((x, y) => (x.rank || 999) - (y.rank || 999) || y.wins - x.wins);
}
