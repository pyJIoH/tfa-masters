/**
 * Демо-данные: вымышленные игроки и несколько турниров разных типов.
 * Пишет в ОТДЕЛЬНУЮ базу (data/demo.db) — настоящие данные клуба не затрагиваются.
 * Запуск: npm run demo
 */
import { rmSync } from "node:fs";
import { eq } from "drizzle-orm";
import { closeDb, databaseUrl, getDb, type Db } from "@/db/client";
import {
  divisions,
  entries,
  matches,
  players,
  tournaments,
  type Division,
  type Entry,
  type Match,
  type MatchFormatKey,
  type SetScore,
} from "@/db/schema";
import { mulberry32 } from "@/lib/rng";
import { MATCH_FORMATS, summarizeScore } from "@/lib/scoring";
import { buildBracket, buildGroups, buildRoundRobin, rebuildAmericano, syncBracket } from "@/server/schedule";
import { DECEMBER_CUP, DECEMBER_CUP_DIVISIONS } from "./seed";

const url = databaseUrl();
if (!url.includes("demo")) {
  console.error(`Отказ: демо-данные пишутся только в демо-базу, а сейчас выбрана ${url}.`);
  process.exit(1);
}
// Каждый запуск начинает с чистой демо-базы.
for (const suffix of ["", "-wal", "-shm", "-journal"]) rmSync(url.replace("file:", "") + suffix, { force: true });

const rnd = mulberry32(2026);

type Seed = [first: string, last: string, gender: "M" | "F", ntrp: number, extra?: Partial<typeof players.$inferInsert>];

const PEOPLE: Seed[] = [
  // Уровень 2.5–3.0
  ["Анна", "Ковалёва", "F", 3.0, { hand: "R", backhand: "two", joinedYear: 2024, bio: "Люблю длинные розыгрыши и укороченные." }],
  ["Мария", "Соколова", "F", 2.5, { hand: "R", backhand: "two", joinedYear: 2025 }],
  ["Елена", "Морозова", "F", 3.0, { hand: "L", backhand: "two", joinedYear: 2024 }],
  ["Ольга", "Лебедева", "F", 2.5, { hand: "R", joinedYear: 2026 }],
  ["Игорь", "Васильев", "M", 3.0, { hand: "R", backhand: "one", joinedYear: 2023 }],
  ["Павел", "Новиков", "M", 2.5, { hand: "R", backhand: "two", joinedYear: 2025 }],
  ["Сергей", "Фёдоров", "M", 3.0, { hand: "R", backhand: "two", joinedYear: 2024 }],
  ["Денис", "Егоров", "M", 3.0, { hand: "L", backhand: "two", joinedYear: 2025 }],
  ["Кирилл", "Орлов", "M", 2.5, { hand: "R", joinedYear: 2026 }],
  // Уровень 3.5–4.0
  ["Алексей", "Смирнов", "M", 4.0, { hand: "R", backhand: "one", joinedYear: 2022, bio: "Подача и выход к сетке." }],
  ["Дмитрий", "Кузнецов", "M", 3.5, { hand: "R", backhand: "two", joinedYear: 2023 }],
  ["Михаил", "Попов", "M", 4.0, { hand: "R", backhand: "two", joinedYear: 2022 }],
  ["Андрей", "Волков", "M", 3.5, { hand: "L", backhand: "two", joinedYear: 2023 }],
  ["Роман", "Зайцев", "M", 3.5, { hand: "R", backhand: "two", joinedYear: 2024 }],
  ["Николай", "Белов", "M", 4.0, { hand: "R", backhand: "one", joinedYear: 2023 }],
  ["Екатерина", "Павлова", "F", 3.5, { hand: "R", backhand: "two", joinedYear: 2023 }],
  ["Наталья", "Семёнова", "F", 4.0, { hand: "R", backhand: "two", joinedYear: 2022 }],
  ["Юлия", "Голубева", "F", 3.5, { hand: "R", backhand: "two", joinedYear: 2024 }],
  ["Татьяна", "Виноградова", "F", 3.5, { hand: "L", backhand: "two", joinedYear: 2025 }],
];

/** Скрытая «сила» игрока — чтобы результаты выглядели правдоподобно. */
const skill = new Map<number, number>();

function randomSetScore(winnerIsA: boolean, games: number, tiebreakAt: number): SetScore {
  const short = tiebreakAt < games;
  const options: SetScore[] = short
    ? Array.from({ length: games }, (_, lo) => [games, lo] as SetScore)
    : [...Array.from({ length: games - 1 }, (_, lo) => [games, lo] as SetScore), [games + 1, games - 1], [games + 1, games]];
  // Близкий счёт встречается чаще разгромного.
  const weights = options.map((_, i) => 1 + i * 0.9);
  let pick = rnd() * weights.reduce((s, w) => s + w, 0);
  let chosen = options[options.length - 1];
  for (let i = 0; i < options.length; i++) {
    pick -= weights[i];
    if (pick <= 0) {
      chosen = options[i];
      break;
    }
  }
  return winnerIsA ? chosen : [chosen[1], chosen[0]];
}

function strength(ids: (number | null)[]): number {
  const known = ids.filter((id): id is number => id !== null);
  return known.reduce((s, id) => s + (skill.get(id) ?? 0), 0) / Math.max(1, known.length);
}

function playMatch(m: Match, formatKey: MatchFormatKey) {
  const f = MATCH_FORMATS[formatKey];
  const edge = strength([m.a1, m.a2]) - strength([m.b1, m.b2]);
  const chanceA = 1 / (1 + Math.exp(-edge * 2.2));
  const sets: SetScore[] = [];
  if (f.bestOf === 1) {
    sets.push(randomSetScore(rnd() < chanceA, f.games, f.tiebreakAt));
  } else {
    let a = 0;
    let b = 0;
    while (a < 2 && b < 2) {
      const aWins = rnd() < chanceA;
      if (a === 1 && b === 1 && f.finalSet === "mtb") {
        const loser = 3 + Math.floor(rnd() * 6);
        sets.push(aWins ? [10, loser] : [loser, 10]);
      } else {
        sets.push(randomSetScore(aWins, f.games, f.tiebreakAt));
      }
      if (aWins) a += 1;
      else b += 1;
    }
  }
  const summary = summarizeScore(sets, f);
  return {
    sets,
    gamesA: summary.gamesA,
    gamesB: summary.gamesB,
    winner: summary.winner,
    status: "completed" as const,
    updatedAt: new Date().toISOString(),
  };
}

async function playAll(db: Db, divisionId: number, formatKey: MatchFormatKey, untilRound = Infinity) {
  const list = await db.select().from(matches).where(eq(matches.divisionId, divisionId));
  for (const m of list.sort((x, y) => x.round - y.round || x.position - y.position)) {
    if (m.status !== "scheduled" || m.round > untilRound || m.a1 === null || m.b1 === null) continue;
    await db.update(matches).set(playMatch(m, formatKey)).where(eq(matches.id, m.id));
  }
}

async function addDivision(db: Db, tournamentId: number, values: Omit<typeof divisions.$inferInsert, "tournamentId">) {
  const [row] = await db
    .insert(divisions)
    .values({ ...values, tournamentId })
    .returning();
  return row as Division;
}

async function addEntries(db: Db, division: Division, list: [number, number?][]): Promise<Entry[]> {
  return db
    .insert(entries)
    .values(
      list.map(([player1Id, player2Id]) => ({
        tournamentId: division.tournamentId,
        divisionId: division.id,
        player1Id,
        player2Id: player2Id ?? null,
      })),
    )
    .returning();
}

async function main() {
  const db = await getDb();

  const created = await db
    .insert(players)
    .values(PEOPLE.map(([firstName, lastName, gender, ntrp, extra]) => ({ firstName, lastName, gender, ntrp, ...extra })))
    .returning();
  for (const p of created) skill.set(p.id, p.ntrp + (rnd() - 0.5) * 0.7);
  const id = (lastName: string) => created.find((p) => p.lastName === lastName)!.id;
  const lower = created.filter((p) => p.ntrp <= 3.0).map((p) => p.id);
  const upper = created.filter((p) => p.ntrp >= 3.5).map((p) => p.id);

  // --- 1. Одиночный круговой турнир (завершён) ---
  {
    const [t] = await db
      .insert(tournaments)
      .values({
        name: "Кубок открытия сезона",
        date: "2026-09-12",
        startTime: "09:00",
        location: "NMAC Tennis Courts",
        description: "Одиночный турнир: каждый с каждым, один сет до 6 геймов.",
        format: "round_robin",
        discipline: "singles",
        matchFormat: "set6",
        noAd: false,
        awards: "overall",
        status: "completed",
        completedAt: "2026-09-12T14:00:00.000Z",
      })
      .returning();
    const d = await addDivision(db, t.id, { name: "Основная", color: "blue", courts: ["1", "2", "3"], sortOrder: 0 });
    await addEntries(db, d, ["Смирнов", "Кузнецов", "Попов", "Волков", "Зайцев", "Белов"].map((n) => [id(n)]));
    await db.transaction(async (tx) => buildRoundRobin(tx, d, 11));
    await playAll(db, d.id, "set6");
  }

  // --- 2. Американо в два уровня (завершён) ---
  {
    const [t] = await db
      .insert(tournaments)
      .values({
        ...DECEMBER_CUP,
        name: "Осенний кубок",
        date: "2026-10-17",
        description: "Американо в два уровня, по два кубка в каждом.",
        status: "completed",
        completedAt: "2026-10-17T14:00:00.000Z",
      })
      .returning();
    const groups = [lower.slice(0, 8), upper.slice(0, 9)];
    for (const [i, spec] of DECEMBER_CUP_DIVISIONS.entries()) {
      const d = await addDivision(db, t.id, { ...spec, courts: [...spec.courts] });
      await addEntries(db, d, groups[i].map((p) => [p]));
      await db.transaction(async (tx) => rebuildAmericano(tx, d, i === 0 ? 7 : 9, 100 + i));
      await playAll(db, d.id, "short4");
    }
  }

  // --- 3. Парный плей-офф (завершён) ---
  {
    const [t] = await db
      .insert(tournaments)
      .values({
        name: "Парный кубок ноября",
        date: "2026-11-14",
        startTime: "11:00",
        location: "NMAC Tennis Courts",
        description: "Постоянные пары, игра на вылет. Матч — два сета и супер-тай-брейк.",
        format: "single_elimination",
        discipline: "doubles",
        matchFormat: "bo3_mtb",
        noAd: true,
        awards: "overall",
        thirdPlace: true,
        status: "completed",
        completedAt: "2026-11-14T16:00:00.000Z",
      })
      .returning();
    const d = await addDivision(db, t.id, { name: "Основная сетка", color: "purple", courts: ["1", "2"], sortOrder: 0 });
    const pairs: [string, string][] = [
      ["Смирнов", "Павлова"],
      ["Попов", "Семёнова"],
      ["Белов", "Голубева"],
      ["Кузнецов", "Виноградова"],
      ["Волков", "Ковалёва"],
      ["Зайцев", "Морозова"],
    ];
    const list = await addEntries(db, d, pairs.map(([a, b]) => [id(a), id(b)]));
    const seeded = [...list].sort(
      (x, y) => strength([y.player1Id, y.player2Id]) - strength([x.player1Id, x.player2Id]),
    );
    await db.transaction(async (tx) => buildBracket(tx, t, d, seeded, true));
    for (let round = 1; round <= 3; round++) {
      await playAll(db, d.id, "bo3_mtb", round);
      await db.transaction(async (tx) => syncBracket(tx, d.id));
    }
    await playAll(db, d.id, "bo3_mtb");
  }

  // --- 4. Декабрьский Кубок: идёт прямо сейчас, сыграно три раунда ---
  {
    const [t] = await db
      .insert(tournaments)
      .values({ ...DECEMBER_CUP, status: "live" })
      .returning();
    const groups = [lower, upper];
    for (const [i, spec] of DECEMBER_CUP_DIVISIONS.entries()) {
      const d = await addDivision(db, t.id, { ...spec, courts: [...spec.courts] });
      await addEntries(db, d, groups[i].map((p) => [p]));
      await db.transaction(async (tx) => rebuildAmericano(tx, d, i === 0 ? 9 : 10, 200 + i));
      await playAll(db, d.id, "short4", 3);
    }
  }

  // Новые турниры добавляются в конец: так результаты предыдущих (они случайные) не меняются.

  // --- 5. Одиночный турнир «группы + плей-офф» (завершён) ---
  {
    const [t] = await db
      .insert(tournaments)
      .values({
        name: "Ноябрьский мастерс",
        date: "2026-11-28",
        startTime: "10:00",
        location: "NMAC Tennis Courts",
        description: "Две группы по четыре, двое лучших из каждой выходят в полуфинал.",
        format: "groups_playoff",
        discipline: "singles",
        matchFormat: "set6",
        noAd: false,
        awards: "overall",
        thirdPlace: true,
        status: "completed",
        completedAt: "2026-11-28T16:00:00.000Z",
      })
      .returning();
    const d = await addDivision(db, t.id, { name: "Основная", color: "orange", courts: ["1", "2"], sortOrder: 0 });
    const list = await addEntries(db, d, upper.slice(0, 8).map((p) => [p]));
    const seeded = [...list].sort((x, y) => strength([y.player1Id]) - strength([x.player1Id]));
    await db.transaction(async (tx) => buildGroups(tx, t, d, seeded, true, { groups: 2, advance: 2 }, 31));
    // Три тура в группах, затем полуфиналы и финал: после каждого круга сетка заполняется сама.
    for (let round = 3; round <= 5; round++) {
      await playAll(db, d.id, "set6", round);
      await db.transaction(async (tx) => syncBracket(tx, d.id));
    }
  }

  // --- 6. Одиночный плей-офф с утешительной сеткой (предстоит, жеребьёвка проведена) ---
  {
    const [t] = await db
      .insert(tournaments)
      .values({
        name: "Новогодний турнир",
        date: "2026-12-26",
        startTime: "11:00",
        location: "NMAC Tennis Courts",
        description: "Игра на вылет, но домой после первого поражения никто не уезжает: есть утешительная сетка.",
        format: "single_elimination",
        discipline: "singles",
        matchFormat: "pro8",
        noAd: true,
        awards: "overall",
        thirdPlace: true,
        consolation: true,
        status: "upcoming",
      })
      .returning();
    const d = await addDivision(db, t.id, { name: "Основная сетка", color: "red", courts: ["1", "2"], sortOrder: 0 });
    const list = await addEntries(db, d, lower.slice(0, 8).map((p) => [p]));
    const seeded = [...list].sort((x, y) => strength([y.player1Id]) - strength([x.player1Id]));
    await db.transaction(async (tx) => buildBracket(tx, t, d, seeded, true));
  }

  console.log(`Демо-база готова: ${url} — ${created.length} игроков, 6 турниров.`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(closeDb);
