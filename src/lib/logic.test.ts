import { describe, expect, it } from "vitest";
import type { Match, SetScore } from "@/db/schema";
import { bracketRoundName, bracketSize, firstRound, roundRobinRounds, seedOrder } from "./brackets";
import { computeRatings, expectedScore, initialRating } from "./rating";
import { checkScore, formatScore, MATCH_FORMATS, summarizeScore, winningSetScores } from "./scoring";
import { americanoStandings, eliminationStandings, roundRobinStandings, type Competitor } from "./standings";

let nextId = 1;
function match(partial: Partial<Match>): Match {
  return {
    id: nextId++,
    tournamentId: 1,
    divisionId: 1,
    round: 1,
    position: 0,
    court: null,
    bracket: null,
    a1: null,
    a2: null,
    b1: null,
    b2: null,
    entryA: null,
    entryB: null,
    sets: [],
    gamesA: 0,
    gamesB: 0,
    winner: null,
    status: "scheduled",
    updatedAt: null,
    ...partial,
  } as Match;
}

/** Сыгранный матч американо: пары игроков и счёт в геймах. */
function americanoMatch(a: [number, number], b: [number, number], score: SetScore, round = 1): Match {
  return match({
    round,
    a1: a[0],
    a2: a[1],
    b1: b[0],
    b2: b[1],
    sets: [score],
    gamesA: score[0],
    gamesB: score[1],
    winner: score[0] === score[1] ? null : score[0] > score[1] ? "A" : "B",
    status: "completed",
  });
}

const solo = (ids: number[]): Competitor[] =>
  ids.map((id) => ({ entryId: id, playerIds: [id], withdrawn: false, seed: null }));

describe("счёт", () => {
  const short = MATCH_FORMATS.short4;

  it("короткий сет до 4 геймов: 4:0–4:3 и ничего другого", () => {
    expect(winningSetScores(short)).toEqual([
      [4, 0],
      [4, 1],
      [4, 2],
      [4, 3],
    ]);
    expect(checkScore([[4, 3]], short).ok).toBe(true);
    expect(checkScore([[3, 4]], short).ok).toBe(true);
    expect(checkScore([[4, 4]], short).ok).toBe(false);
    expect(checkScore([[5, 3]], short).ok).toBe(false);
    expect(checkScore([[3, 2]], short).ok).toBe(false);
  });

  it("недоигранный матч принимается только когда это разрешено", () => {
    expect(checkScore([[3, 2]], short, true).ok).toBe(true);
    const summary = summarizeScore([[3, 2]], short);
    expect(summary.complete).toBe(false);
    expect([summary.gamesA, summary.gamesB]).toEqual([3, 2]);
  });

  it("сет до 6: 6:4, 7:5, 7:6 — да; 6:5, 8:6 — нет", () => {
    const f = MATCH_FORMATS.set6;
    for (const ok of [[6, 4], [7, 5], [7, 6], [0, 6]] as SetScore[]) expect(checkScore([ok], f).ok, String(ok)).toBe(true);
    for (const bad of [[6, 5], [8, 6], [7, 4], [6, 6]] as SetScore[]) expect(checkScore([bad], f).ok, String(bad)).toBe(false);
  });

  it("два сета и супер-тай-брейк: победитель и геймы", () => {
    const f = MATCH_FORMATS.bo3_mtb;
    const result = checkScore(
      [
        [6, 4],
        [3, 6],
        [10, 8],
      ],
      f,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.summary.winner).toBe("A");
    expect([result.summary.setsA, result.summary.setsB]).toEqual([2, 1]);
    // Супер-тай-брейк считается за один гейм.
    expect([result.summary.gamesA, result.summary.gamesB]).toEqual([10, 10]);
    // Третий сет не играют, если счёт по сетам уже 2:0.
    expect(
      checkScore(
        [
          [6, 4],
          [6, 3],
          [10, 5],
        ],
        f,
      ).ok,
    ).toBe(false);
  });

  it("счёт печатается компактно", () => {
    expect(
      formatScore([
        [6, 4],
        [3, 6],
        [10, 8],
      ]),
    ).toBe("6:4 3:6 10:8");
  });
});

describe("таблица американо", () => {
  it("очки — выигранные геймы каждого игрока; при равенстве решает разница", () => {
    const matches = [
      americanoMatch([1, 2], [3, 4], [4, 2], 1), // 1,2 → 4; 3,4 → 2
      americanoMatch([1, 3], [2, 4], [4, 3], 2), // 1,3 → 4; 2,4 → 3
      americanoMatch([1, 4], [2, 3], [1, 4], 3), // 1,4 → 1; 2,3 → 4
    ];
    const rows = americanoStandings(solo([1, 2, 3, 4]), matches, []);
    const byId = new Map(rows.map((r) => [r.competitor.entryId, r]));
    expect(byId.get(1)!.points).toBe(9);
    expect(byId.get(2)!.points).toBe(11);
    expect(byId.get(3)!.points).toBe(10);
    expect(byId.get(4)!.points).toBe(6);
    expect(rows.map((r) => r.competitor.entryId)).toEqual([2, 3, 1, 4]);
    expect(rows.map((r) => r.rank)).toEqual([1, 2, 3, 4]);
    expect(byId.get(2)!.wins).toBe(2);
    expect(byId.get(2)!.gamesFor - byId.get(2)!.gamesAgainst).toBe(4);
  });

  it("полное равенство показателей — общее место", () => {
    const rows = americanoStandings(solo([1, 2, 3, 4]), [americanoMatch([1, 2], [3, 4], [4, 1])], []);
    expect(rows.map((r) => r.rank)).toEqual([1, 1, 3, 3]);
  });

  it("несыгранные матчи в таблицу не попадают", () => {
    const scheduled = match({ a1: 1, a2: 2, b1: 3, b2: 4 });
    const rows = americanoStandings(solo([1, 2, 3, 4]), [scheduled], []);
    expect(rows.every((r) => r.played === 0 && r.points === 0)).toBe(true);
  });
});

describe("круговой турнир", () => {
  it("расписание: каждый с каждым ровно один раз, никто не играет дважды за тур", () => {
    for (const n of [4, 5, 6, 7]) {
      const items = Array.from({ length: n }, (_, i) => i + 1);
      const rounds = roundRobinRounds(items);
      const seen = new Set<string>();
      for (const round of rounds) {
        const busy = new Set<number>();
        for (const [a, b] of round) {
          expect(busy.has(a) || busy.has(b)).toBe(false);
          busy.add(a).add(b);
          seen.add([a, b].sort((x, y) => x - y).join("-"));
        }
      }
      expect(seen.size, `пар для ${n}`).toBe((n * (n - 1)) / 2);
    }
  });

  it("при равенстве побед у двоих решает личная встреча", () => {
    const single = (a: number, b: number, score: SetScore) =>
      match({
        entryA: a,
        entryB: b,
        a1: a,
        b1: b,
        sets: [score],
        gamesA: score[0],
        gamesB: score[1],
        winner: score[0] > score[1] ? "A" : "B",
        status: "completed",
      });
    // 1 и 2 выиграли по два матча; 2 обыграл 1 в личной встрече, хотя по геймам хуже.
    const matches = [single(2, 1, [7, 6]), single(1, 3, [6, 0]), single(1, 4, [6, 0]), single(2, 3, [7, 5]), single(4, 2, [6, 4]), single(3, 4, [6, 4])];
    const rows = roundRobinStandings(solo([1, 2, 3, 4]), matches);
    expect(rows[0].competitor.entryId).toBe(2);
    expect(rows[1].competitor.entryId).toBe(1);
  });
});

describe("сетка плей-офф", () => {
  it("размер сетки и порядок посева", () => {
    expect([2, 3, 5, 8, 9].map(bracketSize)).toEqual([2, 4, 8, 8, 16]);
    expect(seedOrder(8)).toEqual([1, 8, 4, 5, 2, 7, 3, 6]);
  });

  it("первый и второй сеяные встречаются только в финале; сильнейшие пропускают первый круг", () => {
    const pairs = firstRound([1, 2, 3, 4, 5, 6]);
    expect(pairs).toHaveLength(4);
    const byes = pairs.filter((p) => p.b === null).map((p) => p.a);
    expect(byes.sort()).toEqual([1, 2]);
    const half = (seed: number) => Math.floor(pairs.findIndex((p) => p.a === seed || p.b === seed) / 2);
    expect(half(1)).not.toBe(half(2));
  });

  it("названия кругов", () => {
    expect(bracketRoundName(3, 3)).toBe("Финал");
    expect(bracketRoundName(2, 3)).toBe("Полуфинал");
    expect(bracketRoundName(1, 3)).toBe("1/4 финала");
  });

  it("места: победитель финала — первый, проигравший — второй", () => {
    const ko = (round: number, a: number, b: number, winner: "A" | "B", bracket: "main" | "third" = "main") =>
      match({ round, bracket, entryA: a, entryB: b, a1: a, b1: b, sets: [[6, 3]], gamesA: 6, gamesB: 3, winner, status: "completed" });
    const rows = eliminationStandings(solo([1, 2, 3, 4]), [ko(1, 1, 4, "A"), ko(1, 2, 3, "A"), ko(2, 1, 2, "B")]);
    const place = new Map(rows.map((r) => [r.competitor.entryId, r.rank]));
    expect(place.get(2)).toBe(1);
    expect(place.get(1)).toBe(2);
    expect(place.get(3)).toBe(place.get(4));
  });
});

describe("рейтинг", () => {
  const player = (id: number, ntrp: number) => ({ id, ntrp });
  const win = (a: number[], b: number[], gamesA: number, gamesB: number) => ({ a, b, gamesA, gamesB, winner: "A" as const });

  it("стартовое значение зависит от уровня", () => {
    expect([2.5, 3.0, 3.5, 4.0].map(initialRating)).toEqual([1000, 1100, 1200, 1300]);
    expect(expectedScore(1200, 1200)).toBeCloseTo(0.5);
    expect(expectedScore(1300, 1100)).toBeGreaterThan(0.7);
  });

  it("победа поднимает рейтинг, поражение опускает на столько же", () => {
    const ratings = computeRatings([player(1, 3.0), player(2, 3.0)], [{ tournamentId: 1, matches: [win([1], [2], 6, 2)] }]);
    const a = ratings.current.get(1)!;
    const b = ratings.current.get(2)!;
    expect(a).toBeGreaterThan(1100);
    expect(b).toBeLessThan(1100);
    expect(a + b).toBeCloseTo(2200, 5);
    expect(ratings.byTournament.get(1)!.get(1)).toMatchObject({ before: 1100, matches: 1 });
    expect(ratings.history.get(1)).toHaveLength(1);
  });

  it("победа над более сильным соперником ценится выше", () => {
    const upset = computeRatings([player(1, 2.5), player(2, 4.0)], [{ tournamentId: 1, matches: [win([1], [2], 6, 4)] }]);
    const expected = computeRatings([player(1, 4.0), player(2, 2.5)], [{ tournamentId: 1, matches: [win([1], [2], 6, 4)] }]);
    expect(upset.current.get(1)! - 1000).toBeGreaterThan(expected.current.get(1)! - 1300);
  });

  it("в паре оба партнёра получают одинаковое изменение", () => {
    const players = [player(1, 3.0), player(2, 3.5), player(3, 3.0), player(4, 3.5)];
    const ratings = computeRatings(players, [{ tournamentId: 1, matches: [win([1, 2], [3, 4], 4, 2)] }]);
    const delta = (id: number, start: number) => ratings.current.get(id)! - start;
    expect(delta(1, 1100)).toBeCloseTo(delta(2, 1200), 5);
    expect(delta(3, 1100)).toBeCloseTo(delta(4, 1200), 5);
    expect(delta(1, 1100)).toBeCloseTo(-delta(3, 1100), 5);
  });
});
