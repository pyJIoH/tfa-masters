import { and, eq, gt } from "drizzle-orm";
import type { Db } from "@/db/client";
import { byes, divisions, entries, matches, type Division, type Entry, type Match, type Tournament } from "@/db/schema";
import { generateAmericano, type AmericanoHistoryRound } from "@/lib/americano";
import { bracketRounds, firstRound, roundRobinRounds } from "@/lib/brackets";
import { mulberry32, randomSeed, shuffle } from "@/lib/rng";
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

export async function clearSchedule(tx: Tx, divisionId: number) {
  await tx.delete(matches).where(eq(matches.divisionId, divisionId));
  await tx.delete(byes).where(eq(byes.divisionId, divisionId));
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
  const courts = division.courts;
  const courtFor = (position: number) => (courts.length > 0 ? courts[position % courts.length] : null);
  const base = { tournamentId: division.tournamentId, divisionId: division.id, bracket: "main" as const };

  const rows: (typeof matches.$inferInsert)[] = firstRound(seeded).map((slot) => {
    const a = sides(slot.a);
    const b = sides(slot.b);
    const walkthrough = slot.a === null || slot.b === null;
    return {
      ...base,
      round: 1,
      position: slot.position,
      court: walkthrough ? null : courtFor(slot.position),
      entryA: slot.a?.id ?? null,
      entryB: slot.b?.id ?? null,
      a1: a.p1,
      a2: a.p2,
      b1: b.p1,
      b2: b.p2,
      status: walkthrough ? ("bye" as const) : ("scheduled" as const),
      winner: walkthrough ? (slot.a ? ("A" as const) : ("B" as const)) : null,
    };
  });
  for (let round = 2; round <= totalRounds; round++) {
    const count = 2 ** (totalRounds - round);
    for (let position = 0; position < count; position++) {
      rows.push({ ...base, round, position, court: courtFor(position) });
    }
  }
  if (tournament.thirdPlace && totalRounds >= 2) {
    rows.push({ ...base, bracket: "third", round: totalRounds, position: 1, court: courtFor(1) });
  }
  await tx.insert(matches).values(rows);
  await tx.update(divisions).set({ rounds: totalRounds }).where(eq(divisions.id, division.id));
  await syncBracket(tx, division.id);
}

/**
 * Продвигает победителей по сетке. Вызывается после каждого изменения счёта:
 * пересчитывает, кто должен стоять в каждом следующем матче. Если состав уже сыгранного
 * матча из-за исправления изменился, его результат сбрасывается.
 */
export async function syncBracket(tx: Tx, divisionId: number) {
  const all = await tx.select().from(matches).where(eq(matches.divisionId, divisionId));
  const divisionEntries = await tx.select().from(entries).where(eq(entries.divisionId, divisionId));
  const entryById = new Map(divisionEntries.map((e) => [e.id, e]));
  const main = all.filter((m) => m.bracket !== "third");
  const totalRounds = main.reduce((max, m) => Math.max(max, m.round), 0);
  const at = (round: number, position: number) => main.find((m) => m.round === round && m.position === position);

  const decided = (m: Match | undefined) => m !== undefined && m.winner !== null && (isPlayed(m) || m.status === "bye");
  const winnerOf = (m: Match | undefined) => (decided(m) ? (m!.winner === "A" ? m!.entryA : m!.entryB) : null);
  const loserOf = (m: Match | undefined) =>
    m !== undefined && decided(m) && m.status !== "bye" ? (m.winner === "A" ? m.entryB : m.entryA) : null;

  const place = async (target: Match, entryA: number | null, entryB: number | null) => {
    if (target.entryA === entryA && target.entryB === entryB) return;
    const a = sides(entryA === null ? null : entryById.get(entryA));
    const b = sides(entryB === null ? null : entryById.get(entryB));
    const patch = {
      entryA,
      entryB,
      a1: a.p1,
      a2: a.p2,
      b1: b.p1,
      b2: b.p2,
      // Состав изменился — прежний результат больше не действителен.
      sets: null,
      gamesA: null,
      gamesB: null,
      winner: null,
      status: "scheduled" as const,
    };
    await tx.update(matches).set(patch).where(eq(matches.id, target.id));
    Object.assign(target, patch);
  };

  for (let round = 2; round <= totalRounds; round++) {
    const inRound = main.filter((m) => m.round === round).sort((x, y) => x.position - y.position);
    for (const target of inRound) {
      await place(target, winnerOf(at(round - 1, target.position * 2)), winnerOf(at(round - 1, target.position * 2 + 1)));
    }
  }
  const third = all.find((m) => m.bracket === "third");
  if (third && totalRounds >= 2) {
    await place(third, loserOf(at(totalRounds - 1, 0)), loserOf(at(totalRounds - 1, 1)));
  }
}
