import { and, eq, gt } from "drizzle-orm";
import type { Db } from "@/db/client";
import { byes, divisions, entries, matches, type Bye, type Division, type Entry, type Match, type Tournament } from "@/db/schema";
import { generateAmericano, type AmericanoHistoryRound } from "@/lib/americano";
import { bracketRounds, consolationBracket, firstRound, roundRobinRounds, type BracketSlot } from "@/lib/brackets";
import { count } from "@/lib/format";
import { MAX_GROUPS, MIN_GROUP_SIZE, playoffSlots, snakeGroups, type Qualifier } from "@/lib/groups";
import { mulberry32, randomSeed, shuffle } from "@/lib/rng";
import { groupQualifiers, groupTables, toCompetitor } from "@/lib/standings";
import { planSubstitution, type LineupRound, type Substitution } from "@/lib/substitution";
import { UserError } from "./errors";

/** Транзакция Drizzle: внутри неё доступны те же запросы, что и у базы. */
type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

const isPlayed = (m: Match) => m.status === "completed" || m.status === "walkover";

const sides = (entry: Entry | null | undefined) => ({
  p1: entry?.player1Id ?? null,
  p2: entry?.player2Id ?? null,
});

/**
 * Американо: составляет (или досоставляет) расписание до totalRounds раундов.
 * Раунды, в которых уже есть результаты, не трогаются; остальные собираются заново
 * с учётом текущего состава, сыгранных пар и очерёдности пропусков.
 */
export async function rebuildAmericano(tx: Tx, division: Division, totalRounds: number, seed = randomSeed()) {
  const divisionEntries = await tx.select().from(entries).where(eq(entries.divisionId, division.id));
  const active = divisionEntries.filter((e) => !e.withdrawn).map((e) => e.player1Id);
  const existing = await tx.select().from(matches).where(eq(matches.divisionId, division.id));
  const existingByes = await tx.select().from(byes).where(eq(byes.divisionId, division.id));

  const locked = existing.filter(isPlayed).reduce((max, m) => Math.max(max, m.round), 0);
  const courts = division.courts.length > 0 ? division.courts : ["1"];

  await tx.delete(matches).where(and(eq(matches.divisionId, division.id), gt(matches.round, locked)));
  await tx.delete(byes).where(and(eq(byes.divisionId, division.id), gt(byes.round, locked)));

  const newRounds = totalRounds - locked;
  if (newRounds > 0) {
    if (active.length < 4) throw new UserError("Для американо нужно минимум 4 участника в категории");
    const history: AmericanoHistoryRound[] = [];
    for (let round = 1; round <= locked; round++) {
      history.push({
        matches: existing
          .filter((m) => m.round === round)
          .map((m) => ({
            court: m.court === null ? -1 : courts.indexOf(m.court),
            teamA: [m.a1, m.a2].filter((id): id is number => id !== null),
            teamB: [m.b1, m.b2].filter((id): id is number => id !== null),
          })),
        byes: existingByes.filter((b) => b.round === round).map((b) => b.playerId),
      });
    }
    const generated = generateAmericano({ players: active, courts: courts.length, rounds: newRounds, history, seed });
    const matchRows = generated.flatMap((round, i) =>
      round.matches.map((m) => ({
        tournamentId: division.tournamentId,
        divisionId: division.id,
        round: locked + i + 1,
        position: m.court,
        court: courts[m.court],
        a1: m.teamA[0],
        a2: m.teamA[1],
        b1: m.teamB[0],
        b2: m.teamB[1],
      })),
    );
    const byeRows = generated.flatMap((round, i) =>
      round.byes.map((playerId) => ({
        tournamentId: division.tournamentId,
        divisionId: division.id,
        round: locked + i + 1,
        playerId,
      })),
    );
    if (matchRows.length > 0) await tx.insert(matches).values(matchRows);
    if (byeRows.length > 0) await tx.insert(byes).values(byeRows);
  }
  await tx
    .update(divisions)
    .set({ rounds: Math.max(totalRounds, locked) })
    .where(eq(divisions.id, division.id));
}

/** Расписание категории американо в виде раундов: кто в каком матче и кто отдыхает. */
function lineup(rows: Match[], rests: Bye[]): LineupRound[] {
  const numbers = [...new Set([...rows.map((m) => m.round), ...rests.map((b) => b.round)])].sort((a, b) => a - b);
  const ids = (...list: (number | null)[]) => list.filter((id): id is number => id !== null);
  return numbers.map((round) => ({
    round,
    matches: rows
      .filter((m) => m.round === round)
      .map((m) => ({ id: m.id, status: m.status, a: ids(m.a1, m.a2), b: ids(m.b1, m.b2) })),
    byes: rests.filter((b) => b.round === round).map((b) => b.playerId),
  }));
}

/**
 * Американо: точечная замена — игрок уступает место в матче тому, кто отдыхает в этом раунде,
 * а в своём раунде отдыха играет вместо него. Остальное расписание не меняется.
 */
export async function substituteAmericano(
  tx: Tx,
  divisionId: number,
  round: number,
  outId: number,
  inId: number,
): Promise<Substitution> {
  const rows = await tx.select().from(matches).where(eq(matches.divisionId, divisionId));
  const rests = await tx.select().from(byes).where(eq(byes.divisionId, divisionId));
  const result = planSubstitution(lineup(rows, rests), round, outId, inId);
  if (!result.ok) throw new UserError(result.error);
  const { swap, back } = result.plan;
  for (const step of back ? [swap, back] : [swap]) {
    const m = rows.find((x) => x.id === step.matchId)!;
    const put = (id: number | null) => (id === step.out ? step.in : id);
    await tx
      .update(matches)
      .set({ a1: put(m.a1), a2: put(m.a2), b1: put(m.b1), b2: put(m.b2) })
      .where(eq(matches.id, m.id));
    await tx
      .update(byes)
      .set({ playerId: step.out })
      .where(and(eq(byes.divisionId, divisionId), eq(byes.round, step.round), eq(byes.playerId, step.in)));
  }
  return result.plan;
}

export async function clearSchedule(tx: Tx, divisionId: number) {
  await tx.delete(matches).where(eq(matches.divisionId, divisionId));
  await tx.delete(byes).where(eq(byes.divisionId, divisionId));
  // Вместе с расписанием пропадает и разбивка на группы.
  await tx.update(entries).set({ groupNo: null }).where(eq(entries.divisionId, divisionId));
}

/** Круговой турнир: каждый с каждым. */
export async function buildRoundRobin(tx: Tx, division: Division, seed = randomSeed()) {
  const divisionEntries = (await tx.select().from(entries).where(eq(entries.divisionId, division.id))).filter(
    (e) => !e.withdrawn,
  );
  if (divisionEntries.length < 2) throw new UserError("Нужно минимум 2 участника в категории");
  await clearSchedule(tx, division.id);
  const order = shuffle(divisionEntries, mulberry32(seed));
  const rounds = roundRobinRounds(order);
  const rows = rounds.flatMap((pairs, r) =>
    pairs.map(([a, b], i) => ({
      tournamentId: division.tournamentId,
      divisionId: division.id,
      round: r + 1,
      position: i,
      court: division.courts[i] ?? null,
      entryA: a.id,
      entryB: b.id,
      a1: a.player1Id,
      a2: a.player2Id,
      b1: b.player1Id,
      b2: b.player2Id,
    })),
  );
  if (rows.length > 0) await tx.insert(matches).values(rows);
  await tx.update(divisions).set({ rounds: rounds.length }).where(eq(divisions.id, division.id));
}

type MatchInsert = typeof matches.$inferInsert;

/**
 * Клетки сетки без участников: первый круг (с «проходами без игры»), следующие круги
 * и, если нужно, матч за третье место. firstRoundNumber — номер первого круга сетки.
 */
function bracketRows(
  division: Division,
  slots: BracketSlot<unknown>[],
  firstRoundNumber: number,
  thirdPlace: boolean,
): MatchInsert[] {
  const totalRounds = Math.log2(slots.length * 2);
  const courts = division.courts;
  const courtFor = (position: number) => (courts.length > 0 ? courts[position % courts.length] : null);
  const base = { tournamentId: division.tournamentId, divisionId: division.id, bracket: "main" as const };

  const rows: MatchInsert[] = slots.map((slot) => {
    const walkthrough = slot.a === null || slot.b === null;
    return {
      ...base,
      round: firstRoundNumber,
      position: slot.position,
      court: walkthrough ? null : courtFor(slot.position),
      status: walkthrough ? ("bye" as const) : ("scheduled" as const),
      winner: walkthrough ? (slot.a !== null ? ("A" as const) : ("B" as const)) : null,
    };
  });
  for (let depth = 2; depth <= totalRounds; depth++) {
    const matchCount = 2 ** (totalRounds - depth);
    for (let position = 0; position < matchCount; position++) {
      rows.push({ ...base, round: firstRoundNumber + depth - 1, position, court: courtFor(position) });
    }
  }
  if (thirdPlace && totalRounds >= 2) {
    rows.push({ ...base, bracket: "third", round: firstRoundNumber + totalRounds - 1, position: 1, court: courtFor(1) });
  }
  return rows;
}

/**
 * Олимпийская сетка. seeded — участники в порядке посева (сильнейший первый).
 */
export async function buildBracket(tx: Tx, tournament: Tournament, division: Division, seeded: Entry[], withSeeds: boolean) {
  if (seeded.length < 2) throw new UserError("Нужно минимум 2 участника в категории");
  await clearSchedule(tx, division.id);

  for (const [i, entry] of seeded.entries()) {
    await tx
      .update(entries)
      .set({ seed: withSeeds ? i + 1 : null })
      .where(eq(entries.id, entry.id));
  }

  const totalRounds = bracketRounds(seeded.length);
  const slots = firstRound(seeded);
  const rows = bracketRows(division, slots, 1, tournament.thirdPlace).map((row) => {
    if (row.round !== 1 || row.bracket !== "main") return row;
    const slot = slots[row.position];
    const a = sides(slot.a);
    const b = sides(slot.b);
    return { ...row, entryA: slot.a?.id ?? null, entryB: slot.b?.id ?? null, a1: a.p1, a2: a.p2, b1: b.p1, b2: b.p2 };
  });

  if (tournament.consolation) {
    // Утешительная сетка: её первый круг идёт одновременно со вторым кругом основной.
    const courts = division.courts;
    const plan = consolationBracket(slots.map((slot) => slot.a !== null && slot.b !== null));
    // Корты утешительной сетки — следующие по счёту после матчей основной в том же круге.
    const mainRows = rows.slice();
    for (const item of plan) {
      const round = 1 + item.round;
      const busy = mainRows.filter((row) => row.round === round).length;
      rows.push({
        tournamentId: division.tournamentId,
        divisionId: division.id,
        bracket: "consolation",
        round,
        position: item.position,
        court: courts.length > 0 ? courts[(busy + item.position) % courts.length] : null,
      });
    }
  }

  await tx.insert(matches).values(rows);
  await tx.update(divisions).set({ rounds: totalRounds }).where(eq(divisions.id, division.id));
  await syncBracket(tx, division.id);
}

/**
 * Группы + плей-офф. seeded — участники в порядке посева: по группам они расходятся «змейкой».
 * Сразу создаётся и сетка плей-офф — её клетки заполняются сами, когда группы доиграны.
 */
export async function buildGroups(
  tx: Tx,
  tournament: Tournament,
  division: Division,
  seeded: Entry[],
  withSeeds: boolean,
  options: { groups: number; advance: number },
  seed = randomSeed(),
) {
  const { groups, advance } = options;
  if (!Number.isInteger(groups) || groups < 2 || groups > MAX_GROUPS) {
    throw new UserError(`Число групп — от 2 до ${MAX_GROUPS}`);
  }
  if (advance !== 1 && advance !== 2) throw new UserError("Из группы выходит один участник или двое");
  if (seeded.length < groups * MIN_GROUP_SIZE) {
    throw new UserError(
      `Чтобы сделать ${count(groups, "группу", "группы", "групп")}, нужно минимум ${groups * MIN_GROUP_SIZE} участников — по ${MIN_GROUP_SIZE} в группе`,
    );
  }
  await clearSchedule(tx, division.id);

  const split = snakeGroups(seeded, groups);
  const groupOf = new Map<number, number>();
  split.forEach((members, group) => members.forEach((entry) => groupOf.set(entry.id, group)));
  for (const [i, entry] of seeded.entries()) {
    await tx
      .update(entries)
      .set({ seed: withSeeds ? i + 1 : null, groupNo: groupOf.get(entry.id) ?? null })
      .where(eq(entries.id, entry.id));
  }

  // Групповой этап: в каждой группе — свой круговой турнир, порядок туров определяется жребием.
  const rnd = mulberry32(seed);
  const tours = split.map((members) => roundRobinRounds(shuffle(members, rnd)));
  const groupRounds = Math.max(...tours.map((t) => t.length));
  const rows: MatchInsert[] = [];
  for (let r = 0; r < groupRounds; r++) {
    // Матчи групп чередуются, чтобы корты доставались всем группам по очереди.
    const perGroup = tours.map((t) => t[r] ?? []);
    const longest = Math.max(...perGroup.map((pairs) => pairs.length));
    let position = 0;
    for (let i = 0; i < longest; i++) {
      for (const [group, pairs] of perGroup.entries()) {
        const pair = pairs[i];
        if (!pair) continue;
        const [a, b] = pair;
        rows.push({
          tournamentId: division.tournamentId,
          divisionId: division.id,
          round: r + 1,
          position,
          court: division.courts[position] ?? null,
          groupNo: group,
          entryA: a.id,
          entryB: b.id,
          a1: a.player1Id,
          a2: a.player2Id,
          b1: b.player1Id,
          b2: b.player2Id,
        });
        position += 1;
      }
    }
  }

  const playoffRounds = bracketRounds(groups * advance);
  rows.push(...bracketRows(division, playoffSlots(groups, advance), groupRounds + 1, tournament.thirdPlace));

  await tx.insert(matches).values(rows);
  await tx
    .update(divisions)
    .set({ rounds: groupRounds + playoffRounds, groupCount: groups, advance })
    .where(eq(divisions.id, division.id));
  await syncBracket(tx, division.id);
}

/**
 * Расставляет участников по сеткам. Вызывается после каждого изменения счёта:
 * пересчитывает, кто вышел из групп, кто должен стоять в каждом следующем матче основной
 * и утешительной сетки. Если состав уже сыгранного матча из-за исправления изменился,
 * его результат сбрасывается.
 */
export async function syncBracket(tx: Tx, divisionId: number) {
  const all = await tx.select().from(matches).where(eq(matches.divisionId, divisionId));
  const main = all.filter((m) => m.bracket === "main");
  if (main.length === 0) return;
  const [division] = await tx.select().from(divisions).where(eq(divisions.id, divisionId));
  const divisionEntries = await tx.select().from(entries).where(eq(entries.divisionId, divisionId));
  const entryById = new Map(divisionEntries.map((e) => [e.id, e]));
  const openingRound = main.reduce((min, m) => Math.min(min, m.round), Infinity);
  const finalRound = main.reduce((max, m) => Math.max(max, m.round), 0);
  const at = (round: number, position: number) => main.find((m) => m.round === round && m.position === position);

  const decided = (m: Match | undefined) => m !== undefined && m.winner !== null && (isPlayed(m) || m.status === "bye");
  const winnerOf = (m: Match | undefined) => (decided(m) ? (m!.winner === "A" ? m!.entryA : m!.entryB) : null);
  const loserOf = (m: Match | undefined) =>
    m !== undefined && decided(m) && m.status !== "bye" ? (m.winner === "A" ? m.entryB : m.entryA) : null;

  const place = async (target: Match, entryA: number | null, entryB: number | null) => {
    if (target.entryA === entryA && target.entryB === entryB) return;
    const a = sides(entryA === null ? null : entryById.get(entryA));
    const b = sides(entryB === null ? null : entryById.get(entryB));
    const lineup = { entryA, entryB, a1: a.p1, a2: a.p2, b1: b.p1, b2: b.p2 };
    const patch =
      target.status === "bye"
        ? // «Проход без игры» остаётся проходом — меняется только тот, кто проходит.
          lineup
        : // Состав изменился — прежний результат больше не действителен.
          { ...lineup, sets: null, gamesA: null, gamesB: null, winner: null, status: "scheduled" as const };
    await tx.update(matches).set(patch).where(eq(matches.id, target.id));
    Object.assign(target, patch);
  };

  // 1. Выход из групп: клетки первого круга плей-офф закреплены за местами в группах.
  if (division?.groupCount && division.advance) {
    const tables = groupTables(divisionEntries.map(toCompetitor), all);
    const finished = new Set<number>();
    const qualified = new Map<string, number>();
    for (const table of tables) {
      if (!table.complete) continue;
      finished.add(table.group);
      groupQualifiers(table, division.advance).forEach((entryId, i) => qualified.set(`${table.group}:${i + 1}`, entryId));
    }
    // Пока группа не доиграна (или её счёт исправляют), клетка остаётся как была.
    const resolve = (q: Qualifier | null, current: number | null) =>
      q === null ? null : finished.has(q.group) ? (qualified.get(`${q.group}:${q.place}`) ?? null) : current;
    for (const slot of playoffSlots(division.groupCount, division.advance)) {
      const target = at(openingRound, slot.position);
      if (target) await place(target, resolve(slot.a, target.entryA), resolve(slot.b, target.entryB));
    }
  }

  // 2. Основная сетка: победители идут в следующий круг.
  for (let round = openingRound + 1; round <= finalRound; round++) {
    const inRound = main.filter((m) => m.round === round).sort((x, y) => x.position - y.position);
    for (const target of inRound) {
      await place(target, winnerOf(at(round - 1, target.position * 2)), winnerOf(at(round - 1, target.position * 2 + 1)));
    }
  }

  // 3. Матч за третье место — проигравшие полуфиналов.
  const third = all.find((m) => m.bracket === "third");
  if (third && finalRound > openingRound) {
    await place(third, loserOf(at(finalRound - 1, 0)), loserOf(at(finalRound - 1, 1)));
  }

  // 4. Утешительная сетка — проигравшие первого круга.
  const consolation = all.filter((m) => m.bracket === "consolation");
  if (consolation.length > 0) {
    const opening = main.filter((m) => m.round === openingRound).sort((x, y) => x.position - y.position);
    const consolationAt = (round: number, position: number) =>
      consolation.find((m) => m.round === openingRound + round && m.position === position);
    for (const item of consolationBracket(opening.map((m) => m.status !== "bye"))) {
      const target = consolationAt(item.round, item.position);
      if (!target) continue;
      const entrant = (feed: typeof item.a) =>
        feed.from === "main" ? loserOf(at(openingRound, feed.position)) : winnerOf(consolationAt(feed.round, feed.position));
      await place(target, entrant(item.a), entrant(item.b));
    }
  }
}
