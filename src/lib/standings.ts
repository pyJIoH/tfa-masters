import type { Bye, Entry, Match } from "@/db/schema";

/** Участник таблицы: игрок (личный зачёт) или постоянная пара. */
export type Competitor = {
  entryId: number;
  playerIds: number[];
  withdrawn: boolean;
  seed: number | null;
  /** Номер группы с 0 (группы + плей-офф). */
  group: number | null;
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
    group: entry.groupNo,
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

/** Добавляет сыгранный матч в строки обоих участников: матчи, сеты, геймы, победы. */
function tallyMatch(rows: Map<number, StandingRow>, m: Match) {
  if (!isPlayed(m) || m.winner === null) return;
  const [setsA, setsB] = setsWon(m);
  const add = (entryId: number | null, side: "A" | "B") => {
    const row = entryId === null ? undefined : rows.get(entryId);
    if (!row) return;
    const mine = side === "A";
    row.played += 1;
    row.setsFor += mine ? setsA : setsB;
    row.setsAgainst += mine ? setsB : setsA;
    row.gamesFor += (mine ? m.gamesA : m.gamesB) ?? 0;
    row.gamesAgainst += (mine ? m.gamesB : m.gamesA) ?? 0;
    if (m.winner === side) {
      row.wins += 1;
      row.points += 1;
    } else {
      row.losses += 1;
    }
  };
  add(m.entryA, "A");
  add(m.entryB, "B");
}

const placeText = (from: number, to: number) => (from === to ? String(from) : `${from}–${to}`);

/**
 * Раздаёт места по результатам сетки: чем позже участник выбыл, тем выше место.
 * entrants — сколько участников в сетке (в неполной сетке мест меньше, чем клеток).
 */
function assignBracketPlaces(
  rows: Map<number, StandingRow>,
  parts: { main: Match[]; third: Match[]; consolation: Match[] },
  entrants: number,
) {
  const { main, third, consolation } = parts;
  if (main.length === 0) return;
  const first = main.reduce((min, m) => Math.min(min, m.round), Infinity);
  const last = main.reduce((max, m) => Math.max(max, m.round), 0);
  const size = 2 ** (last - first + 1);
  const hasThird = third.length > 0;

  const setPlace = (entryId: number | null, from: number, to = from) => {
    const row = entryId === null ? undefined : rows.get(entryId);
    if (!row) return;
    row.rank = from;
    row.placeLabel = placeText(from, Math.max(from, Math.min(to, entrants)));
  };
  const outcome = (m: Match) =>
    isPlayed(m) && m.winner !== null
      ? { winner: m.winner === "A" ? m.entryA : m.entryB, loser: m.winner === "A" ? m.entryB : m.entryA }
      : null;

  for (const m of main) {
    const result = outcome(m);
    if (!result) continue;
    if (m.round === last) {
      setPlace(result.winner, 1);
      setPlace(result.loser, 2);
    } else if (!(hasThird && m.round === last - 1)) {
      // Проигравшие одного круга делят места: в четвертьфинале — 5–8, в полуфинале — 3–4.
      const depth = m.round - first + 1;
      setPlace(result.loser, size / 2 ** depth + 1, size / 2 ** (depth - 1));
    }
  }
  for (const m of third) {
    const result = outcome(m);
    if (!result) continue;
    setPlace(result.winner, 3);
    setPlace(result.loser, 4);
  }
  // Утешительная сетка уточняет места проигравших в первом круге: её победитель — лучший из них.
  const consolationFinal = consolation.reduce((max, m) => Math.max(max, m.round), 0);
  for (const m of consolation) {
    const result = outcome(m);
    if (!result) continue;
    if (m.round === consolationFinal) {
      setPlace(result.winner, size / 2 + 1);
      setPlace(result.loser, size / 2 + 2);
    } else {
      const fromEnd = consolationFinal - m.round;
      setPlace(result.loser, Math.min(size / 2 + 2 ** fromEnd + 1, entrants), size / 2 + 2 ** (fromEnd + 1));
    }
  }
}

const byPlace = (x: StandingRow, y: StandingRow) => (x.rank || 999) - (y.rank || 999) || y.wins - x.wins;

/** Плей-офф: места определяются кругом, в котором участник проиграл. */
export function eliminationStandings(competitors: Competitor[], matches: Match[]): StandingRow[] {
  const rows = new Map<number, StandingRow>();
  for (const c of competitors) rows.set(c.entryId, emptyRow(c));
  for (const m of matches) tallyMatch(rows, m);

  const main = matches.filter((m) => m.bracket !== "third" && m.bracket !== "consolation");
  const first = main.reduce((min, m) => Math.min(min, m.round), Infinity);
  // В сетку попадают только те, кто участвовал в жеребьёвке.
  const drawn = new Set(
    main.filter((m) => m.round === first).flatMap((m) => [m.entryA, m.entryB].filter((id): id is number => id !== null)),
  );
  assignBracketPlaces(
    rows,
    {
      main,
      third: matches.filter((m) => m.bracket === "third"),
      consolation: matches.filter((m) => m.bracket === "consolation"),
    },
    drawn.size || competitors.length,
  );

  // Сначала те, чьё место известно, затем остальные.
  return [...rows.values()].sort(byPlace);
}

/** Таблица одной группы. */
export type GroupTable = {
  /** Номер группы с 0. */
  group: number;
  rows: StandingRow[];
  /** Все матчи группы сыграны — места окончательные. */
  complete: boolean;
};

/** Таблицы групп: внутри каждой — круговой турнир со своими местами. */
export function groupTables(competitors: Competitor[], matches: Match[]): GroupTable[] {
  const numbers = [...new Set(competitors.flatMap((c) => (c.group === null ? [] : [c.group])))].sort((a, b) => a - b);
  return numbers.map((group) => {
    const own = matches.filter((m) => m.bracket === null && m.groupNo === group);
    return {
      group,
      rows: roundRobinStandings(
        competitors.filter((c) => c.group === group),
        own,
      ),
      complete: own.length > 0 && own.every((m) => m.status !== "scheduled"),
    };
  });
}

/** Кто вышел из группы в плей-офф, по порядку мест. Пока группа не доиграна — никто. */
export function groupQualifiers(table: GroupTable, advance: number): number[] {
  if (!table.complete) return [];
  return table.rows
    .filter((r) => !r.competitor.withdrawn)
    .slice(0, advance)
    .map((r) => r.competitor.entryId);
}

/**
 * Группы + плей-офф: итоговые места турнира и таблицы групп.
 * Участники плей-офф получают места по сетке; остальные — по месту в своей группе:
 * третьи места групп делят места сразу за сеткой, четвёртые — следующие, и так далее.
 */
export function groupsPlayoffStandings(
  competitors: Competitor[],
  matches: Match[],
  advance: number,
): { overall: StandingRow[]; groups: GroupTable[] } {
  const groups = groupTables(competitors, matches);
  const rows = new Map<number, StandingRow>();
  for (const c of competitors) rows.set(c.entryId, emptyRow(c));
  for (const m of matches) tallyMatch(rows, m);

  const qualifiers = groups.length * advance;
  const left = groups.map((g) => {
    if (!g.complete) return null;
    const passed = new Set(groupQualifiers(g, advance));
    return g.rows.filter((r) => !passed.has(r.competitor.entryId));
  });
  const leftCount = groups.map((g) => Math.max(0, g.rows.length - advance));
  let from = qualifiers + 1;
  for (let tier = 0; tier < Math.max(0, ...leftCount); tier++) {
    const to = from + leftCount.filter((n) => n > tier).length - 1;
    for (const list of left) {
      const row = list?.[tier];
      const target = row ? rows.get(row.competitor.entryId) : undefined;
      if (!target) continue;
      target.rank = from;
      target.placeLabel = placeText(from, to);
    }
    from = to + 1;
  }

  assignBracketPlaces(
    rows,
    {
      main: matches.filter((m) => m.bracket === "main"),
      third: matches.filter((m) => m.bracket === "third"),
      consolation: [],
    },
    qualifiers,
  );
  return { overall: [...rows.values()].sort(byPlace), groups };
}
