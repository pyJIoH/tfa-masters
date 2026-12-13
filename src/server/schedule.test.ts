import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { closeDb, getDb, type Db } from "@/db/client";
import { byes, divisions, entries, matches, players, tournaments, type Division, type Entry, type Match, type Tournament } from "@/db/schema";
import { eliminationStandings, groupsPlayoffStandings, toCompetitor } from "@/lib/standings";
import { buildBracket, buildGroups, rebuildAmericano, substituteAmericano, syncBracket } from "./schedule";

/**
 * Жеребьёвка и продвижение по сеткам — на настоящей базе SQLite во временной папке.
 * Игроки названы числами: чем меньше число, тем выше посев.
 */

let db: Db;
let dir: string;

beforeAll(async () => {
  dir = mkdtempSync(path.join(tmpdir(), "tfa-test-"));
  process.env.DATABASE_URL = `file:${path.join(dir, "test.db")}`;
  db = await getDb();
});

afterAll(() => {
  closeDb();
  rmSync(dir, { recursive: true, force: true });
});

type Setup = { tournament: Tournament; division: Division; seeded: Entry[]; seedOf: Map<number, number> };

async function setup(count: number, values: Partial<typeof tournaments.$inferInsert>): Promise<Setup> {
  const [tournament] = await db
    .insert(tournaments)
    .values({ name: "Тест", date: "2026-01-01", format: "single_elimination", discipline: "singles", matchFormat: "set6", ...values })
    .returning();
  const [division] = await db
    .insert(divisions)
    .values({ tournamentId: tournament.id, name: "Основная", courts: ["1", "2"] })
    .returning();
  const people = await db
    .insert(players)
    .values(Array.from({ length: count }, (_, i) => ({ firstName: `Игрок ${i + 1}`, gender: "M" as const, ntrp: 3.5 })))
    .returning();
  const seeded = await db
    .insert(entries)
    .values(people.map((p) => ({ tournamentId: tournament.id, divisionId: division.id, player1Id: p.id })))
    .returning();
  return { tournament, division, seeded, seedOf: new Map(seeded.map((e, i) => [e.id, i + 1])) };
}

const load = (divisionId: number) => db.select().from(matches).where(eq(matches.divisionId, divisionId));

/** Вносит результат и продвигает сетку — как это делает сохранение счёта на сайте. */
async function play(m: Match, winner: "A" | "B") {
  const sets: [number, number][] = [winner === "A" ? [6, 3] : [3, 6]];
  await db.transaction(async (tx) => {
    await tx
      .update(matches)
      .set({ sets, gamesA: sets[0][0], gamesB: sets[0][1], winner, status: "completed" })
      .where(eq(matches.id, m.id));
    await syncBracket(tx, m.divisionId);
  });
}

/** Доигрывает все матчи, в которых известны оба участника: побеждает тот, у кого выше посев. */
async function playBySeed(s: Setup, only: (m: Match) => boolean = () => true) {
  for (;;) {
    const next = (await load(s.division.id))
      .sort((a, b) => a.round - b.round || a.position - b.position)
      .find((m) => m.status === "scheduled" && m.entryA !== null && m.entryB !== null && only(m));
    if (!next) return;
    await play(next, s.seedOf.get(next.entryA!)! < s.seedOf.get(next.entryB!)! ? "A" : "B");
  }
}

const seeds = (s: Setup, m: Match | undefined) => [m?.entryA, m?.entryB].map((id) => (id == null ? null : s.seedOf.get(id)));

describe("группы + плей-офф", () => {
  it("8 участников, 2 группы: сетка заполняется по мере того, как доигрываются группы", async () => {
    const s = await setup(8, { format: "groups_playoff", thirdPlace: true });
    await db.transaction((tx) => buildGroups(tx, s.tournament, s.division, s.seeded, true, { groups: 2, advance: 2 }, 7));

    let all = await load(s.division.id);
    const groupStage = all.filter((m) => m.bracket === null);
    expect(groupStage).toHaveLength(12);
    expect(groupStage.every((m) => m.groupNo === 0 || m.groupNo === 1)).toBe(true);
    expect(Math.max(...groupStage.map((m) => m.round))).toBe(3);
    // Корты достаются группам по очереди: в каждом туре на двух кортах играют обе группы.
    for (const round of [1, 2, 3]) {
      const onCourt = groupStage.filter((m) => m.round === round && m.court !== null);
      expect(new Set(onCourt.map((m) => m.groupNo)).size).toBe(2);
    }
    // Плей-офф: два полуфинала, финал и матч за третье место — пока без участников.
    const playoff = all.filter((m) => m.bracket !== null);
    expect(playoff.map((m) => [m.bracket, m.round, m.position]).sort()).toEqual([
      ["main", 4, 0],
      ["main", 4, 1],
      ["main", 5, 0],
      ["third", 5, 1],
    ]);
    expect(playoff.every((m) => m.entryA === null && m.entryB === null)).toBe(true);

    const drawn = await db.select().from(entries).where(eq(entries.divisionId, s.division.id));
    const groupOf = new Map(drawn.map((e) => [s.seedOf.get(e.id)!, e.groupNo]));
    expect([1, 4, 5, 8].map((n) => groupOf.get(n))).toEqual([0, 0, 0, 0]);
    expect([2, 3, 6, 7].map((n) => groupOf.get(n))).toEqual([1, 1, 1, 1]);
    const [division] = await db.select().from(divisions).where(eq(divisions.id, s.division.id));
    expect(division).toMatchObject({ groupCount: 2, advance: 2, rounds: 5 });

    // Доиграна только группа A — её места в сетке уже известны, соперники ещё нет.
    await playBySeed(s, (m) => m.groupNo === 0);
    all = await load(s.division.id);
    const semi = (position: number) => all.find((m) => m.bracket === "main" && m.round === 4 && m.position === position);
    expect(seeds(s, semi(0))).toEqual([1, null]);
    expect(seeds(s, semi(1))).toEqual([null, 4]);

    // Доиграна и группа B: A1–B2 и B1–A2.
    await playBySeed(s, (m) => m.groupNo === 1);
    all = await load(s.division.id);
    expect(seeds(s, semi(0))).toEqual([1, 3]);
    expect(seeds(s, semi(1))).toEqual([2, 4]);

    await playBySeed(s);
    all = await load(s.division.id);
    expect(all.every((m) => m.status === "completed")).toBe(true);
    expect(seeds(s, all.find((m) => m.bracket === "main" && m.round === 5))).toEqual([1, 2]);
    expect(seeds(s, all.find((m) => m.bracket === "third"))).toEqual([3, 4]);

    const competitors = (await db.select().from(entries).where(eq(entries.divisionId, s.division.id))).map(toCompetitor);
    const place = new Map(groupsPlayoffStandings(competitors, all, 2).overall.map((r) => [s.seedOf.get(r.competitor.entryId), r.placeLabel]));
    expect([1, 2, 3, 4, 5, 6, 7, 8].map((n) => place.get(n))).toEqual(["1", "2", "3", "4", "5–6", "5–6", "7–8", "7–8"]);
  });

  it("исправление счёта в группе меняет состав плей-офф и сбрасывает затронутые матчи", async () => {
    const s = await setup(6, { format: "groups_playoff" });
    await db.transaction((tx) => buildGroups(tx, s.tournament, s.division, s.seeded, true, { groups: 2, advance: 1 }, 3));
    await playBySeed(s);
    let all = await load(s.division.id);
    const final = () => all.find((m) => m.bracket === "main")!;
    expect(seeds(s, final())).toEqual([1, 2]);
    expect(final().status).toBe("completed");

    // Группа A: 1, 4, 5. Переигрываем так, чтобы группу выиграл 4-й номер: он побеждает и 1-го, и 5-го.
    const groupA = all.filter((m) => m.groupNo === 0);
    for (const m of groupA) {
      const pair = seeds(s, m);
      if (pair.includes(4)) await play(m, pair[0] === 4 ? "A" : "B");
    }
    all = await load(s.division.id);
    expect(seeds(s, final())).toEqual([4, 2]);
    expect(final()).toMatchObject({ status: "scheduled", winner: null, sets: null });

    // Если убрать результат в группе, сетка не опустошается: состав сохраняется до нового итога группы.
    await db.transaction(async (tx) => {
      await tx.update(matches).set({ sets: null, gamesA: null, gamesB: null, winner: null, status: "scheduled" }).where(eq(matches.id, groupA[0].id));
      await syncBracket(tx, s.division.id);
    });
    all = await load(s.division.id);
    expect(seeds(s, final())).toEqual([4, 2]);
  });

  it("9 участников, 3 группы: победители групп A и B ждут соперников в полуфинале", async () => {
    const s = await setup(9, { format: "groups_playoff" });
    await db.transaction((tx) => buildGroups(tx, s.tournament, s.division, s.seeded, true, { groups: 3, advance: 2 }, 5));
    let all = await load(s.division.id);
    const opening = all.filter((m) => m.bracket === "main" && m.round === 4);
    expect(opening.filter((m) => m.status === "bye")).toHaveLength(2);
    expect(all.filter((m) => m.bracket === "main")).toHaveLength(7);

    await playBySeed(s);
    all = await load(s.division.id);
    // «Проход без игры» остаётся проходом, но теперь известно, кто проходит.
    const byes = all.filter((m) => m.status === "bye").sort((a, b) => a.position - b.position);
    expect(byes.map((m) => seeds(s, m))).toEqual([
      [1, null],
      [2, null],
    ]);
    expect(all.filter((m) => m.status === "scheduled")).toHaveLength(0);
    expect(seeds(s, all.find((m) => m.bracket === "main" && m.round === 6))).toEqual([1, 2]);
  });

  it("слишком мало участников для выбранного числа групп — понятная ошибка", async () => {
    const s = await setup(5, { format: "groups_playoff" });
    await expect(
      db.transaction((tx) => buildGroups(tx, s.tournament, s.division, s.seeded, true, { groups: 2, advance: 2 })),
    ).rejects.toThrow(/минимум 6 участников/);
  });
});

describe("плей-офф с утешительной сеткой", () => {
  it("8 участников: проигравшие первого круга разыгрывают места с 5-го по 8-е", async () => {
    const s = await setup(8, { consolation: true, thirdPlace: true });
    await db.transaction((tx) => buildBracket(tx, s.tournament, s.division, s.seeded, true));
    let all = await load(s.division.id);
    expect(all.filter((m) => m.bracket === "consolation").map((m) => [m.round, m.position]).sort()).toEqual([
      [2, 0],
      [2, 1],
      [3, 0],
    ]);

    await playBySeed(s, (m) => m.round === 1);
    all = await load(s.division.id);
    const consolation = (round: number, position: number) =>
      all.find((m) => m.bracket === "consolation" && m.round === round && m.position === position);
    expect(seeds(s, consolation(2, 0))).toEqual([8, 5]);
    expect(seeds(s, consolation(2, 1))).toEqual([7, 6]);

    await playBySeed(s);
    all = await load(s.division.id);
    expect(all.every((m) => m.status === "completed")).toBe(true);
    expect(seeds(s, consolation(3, 0))).toEqual([5, 6]);
    const place = new Map(eliminationStandings(s.seeded.map(toCompetitor), all).map((r) => [s.seedOf.get(r.competitor.entryId), r.placeLabel]));
    expect([1, 2, 3, 4, 5, 6, 7, 8].map((n) => place.get(n))).toEqual(["1", "2", "3", "4", "5", "6", "7–8", "7–8"]);
  });

  it("исправление счёта в первом круге меняет участников утешительной сетки", async () => {
    const s = await setup(4, { consolation: true });
    await db.transaction((tx) => buildBracket(tx, s.tournament, s.division, s.seeded, true));
    await playBySeed(s);
    let all = await load(s.division.id);
    const consolationFinal = () => all.find((m) => m.bracket === "consolation")!;
    expect(seeds(s, consolationFinal())).toEqual([4, 3]);
    expect(consolationFinal().status).toBe("completed");

    // На самом деле 4-й номер обыграл 1-го.
    const upset = all.find((m) => m.bracket === "main" && m.round === 1 && seeds(s, m).includes(1))!;
    await play(upset, "B");
    all = await load(s.division.id);
    expect(seeds(s, consolationFinal())).toEqual([1, 3]);
    expect(consolationFinal()).toMatchObject({ status: "scheduled", winner: null });
    expect(seeds(s, all.find((m) => m.bracket === "main" && m.round === 2))).toEqual([4, 2]);
  });

  it("6 участников: двое проигравших первого круга сразу играют утешительный финал", async () => {
    const s = await setup(6, { consolation: true });
    await db.transaction((tx) => buildBracket(tx, s.tournament, s.division, s.seeded, true));
    await playBySeed(s);
    const all = await load(s.division.id);
    const consolation = all.filter((m) => m.bracket === "consolation");
    expect(consolation).toHaveLength(1);
    expect(consolation[0].round).toBe(3);
    expect(seeds(s, consolation[0])).toEqual([5, 6]);
    const place = new Map(eliminationStandings(s.seeded.map(toCompetitor), all).map((r) => [s.seedOf.get(r.competitor.entryId), r.placeLabel]));
    expect([1, 2, 3, 4, 5, 6].map((n) => place.get(n))).toEqual(["1", "2", "3–4", "3–4", "5", "6"]);
  });

  it("без утешительной сетки и без матча за третье место сетка остаётся прежней", async () => {
    const s = await setup(6, {});
    await db.transaction((tx) => buildBracket(tx, s.tournament, s.division, s.seeded, true));
    await playBySeed(s);
    const all = await load(s.division.id);
    expect(all).toHaveLength(7);
    expect(all.every((m) => m.bracket === "main")).toBe(true);
    expect(all.filter((m) => m.status === "bye")).toHaveLength(2);
    const place = new Map(eliminationStandings(s.seeded.map(toCompetitor), all).map((r) => [s.seedOf.get(r.competitor.entryId), r.placeLabel]));
    expect([1, 2, 3, 4, 5, 6].map((n) => place.get(n))).toEqual(["1", "2", "3–4", "3–4", "5–6", "5–6"]);
  });
});

describe("американо: замена игрока", () => {
  /** 9 игроков на двух кортах, 9 раундов: в каждом раунде один отдыхает. */
  async function americano() {
    const s = await setup(9, { format: "americano", discipline: "doubles", matchFormat: "short4" });
    await db.transaction((tx) => rebuildAmericano(tx, s.division, 9, 11));
    const all = async () => ({
      rows: (await load(s.division.id)).sort((a, b) => a.round - b.round || a.position - b.position),
      rests: await db.select().from(byes).where(eq(byes.divisionId, s.division.id)),
    });
    return { s, all };
  }
  const people = (m: Match) => [m.a1, m.a2, m.b1, m.b2];
  const gamesOf = (rows: Match[], id: number) => rows.filter((m) => people(m).includes(id)).length;

  it("опоздавший отдыхает сейчас и играет в свой раунд отдыха; соседний корт не меняется", async () => {
    const { s, all } = await americano();
    const before = await all();
    const [first, neighbour] = before.rows.filter((m) => m.round === 1);
    const late = first.a1!;
    const spare = before.rests.find((b) => b.round === 1)!.playerId;
    const lateRest = before.rests.find((b) => b.playerId === late)!.round;

    const plan = await db.transaction((tx) => substituteAmericano(tx, s.division.id, 1, late, spare));
    expect(plan.back?.round).toBe(lateRest);

    const after = await all();
    expect(after.rows.find((m) => m.id === first.id)!.a1).toBe(spare);
    expect(after.rows.find((m) => m.id === neighbour.id)).toEqual(neighbour);
    expect(after.rests.find((b) => b.round === 1)!.playerId).toBe(late);
    expect(after.rests.find((b) => b.round === lateRest)!.playerId).toBe(spare);
    for (const e of s.seeded) {
      expect(gamesOf(after.rows, e.player1Id)).toBe(gamesOf(before.rows, e.player1Id));
      expect(after.rests.filter((b) => b.playerId === e.player1Id)).toHaveLength(1);
    }
    // Изменились ровно два матча.
    const changed = after.rows.filter((m) => JSON.stringify(m) !== JSON.stringify(before.rows.find((x) => x.id === m.id)));
    expect(changed.map((m) => m.round).sort()).toEqual([1, lateRest].sort());
  });

  it("в сыгранном матче заменить нельзя — база не меняется", async () => {
    const { s, all } = await americano();
    const before = await all();
    const [first] = before.rows;
    await db.update(matches).set({ sets: [[4, 2]], gamesA: 4, gamesB: 2, winner: "A", status: "completed" }).where(eq(matches.id, first.id));
    const spare = before.rests.find((b) => b.round === 1)!.playerId;
    await expect(db.transaction((tx) => substituteAmericano(tx, s.division.id, 1, first.a1!, spare))).rejects.toThrow(/сбросьте результат/);
    const after = await all();
    expect(after.rests).toEqual(before.rests);
    expect(after.rows.map(people)).toEqual(before.rows.map(people));
  });
});
