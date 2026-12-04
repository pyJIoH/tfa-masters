import { describe, expect, it } from "vitest";
import { americanoPlan, generateAmericano, matchesPerPlayer, scheduleQuality, type AmericanoRound } from "./americano";

const ids = (n: number) => Array.from({ length: n }, (_, i) => 100 + i);

function checkRoundsAreValid(rounds: AmericanoRound[], players: number[], courts: number) {
  for (const round of rounds) {
    const seen = new Set<number>();
    for (const m of round.matches) {
      expect(m.court).toBeGreaterThanOrEqual(0);
      expect(m.court).toBeLessThan(courts);
      for (const p of [...m.teamA, ...m.teamB]) {
        expect(players).toContain(p);
        expect(seen.has(p)).toBe(false);
        seen.add(p);
      }
    }
    for (const p of round.byes) {
      expect(seen.has(p)).toBe(false);
      seen.add(p);
    }
    expect(seen.size).toBe(players.length);
  }
}

describe("americanoPlan", () => {
  it("8 игроков на 2 кортах: никто не пропускает, полный круг — 7 раундов", () => {
    const plan = americanoPlan(8, 2);
    expect(plan).toMatchObject({ activeCourts: 2, playing: 8, resting: 0, fullCircle: 7, recommended: 7 });
  });

  it("9 игроков: один пропускает, честно — 9 раундов", () => {
    const plan = americanoPlan(9, 2);
    expect(plan).toMatchObject({ playing: 8, resting: 1, fairStep: 9, recommended: 9 });
    expect(matchesPerPlayer(9, 2, 9)).toEqual({ min: 8, max: 8 });
  });

  it("10 игроков: двое пропускают, честно — кратно 5, рекомендуем 10", () => {
    const plan = americanoPlan(10, 2);
    expect(plan).toMatchObject({ playing: 8, resting: 2, fairStep: 5, recommended: 10 });
    expect(matchesPerPlayer(10, 2, 10)).toEqual({ min: 8, max: 8 });
    expect(matchesPerPlayer(10, 2, 7)).toEqual({ min: 5, max: 6 });
  });

  it("меньше 4 игроков — играть нельзя", () => {
    expect(americanoPlan(3, 2).activeCourts).toBe(0);
  });

  it("6 игроков на 2 кортах — задействован один корт", () => {
    expect(americanoPlan(6, 2)).toMatchObject({ activeCourts: 1, playing: 4, resting: 2, fairStep: 3 });
  });
});

describe("generateAmericano", () => {
  it("8 игроков, 7 раундов: каждый с каждым в паре ровно один раз", () => {
    const players = ids(8);
    const rounds = generateAmericano({ players, courts: 2, rounds: 7, seed: 42 });
    expect(rounds).toHaveLength(7);
    checkRoundsAreValid(rounds, players, 2);
    const q = scheduleQuality(rounds);
    expect(q.maxPartnerRepeat).toBe(1);
    expect(q.minPlayed).toBe(7);
    expect(q.maxPlayed).toBe(7);
    // Идеальное расписание: каждый против каждого ровно дважды.
    expect(q.maxOpponentRepeat).toBe(2);
  });

  it("9 игроков, 9 раундов: все пропускают по разу, партнёры не повторяются", () => {
    const players = ids(9);
    const rounds = generateAmericano({ players, courts: 2, rounds: 9, seed: 7 });
    checkRoundsAreValid(rounds, players, 2);
    const byes = rounds.flatMap((r) => r.byes);
    expect(byes).toHaveLength(9);
    expect(new Set(byes).size).toBe(9);
    const q = scheduleQuality(rounds);
    expect(q.maxPartnerRepeat).toBe(1);
    expect(q.minPlayed).toBe(8);
    expect(q.maxPlayed).toBe(8);
  });

  it("10 игроков, 10 раундов: каждый пропускает ровно два раунда и не подряд", () => {
    const players = ids(10);
    const rounds = generateAmericano({ players, courts: 2, rounds: 10, seed: 3 });
    checkRoundsAreValid(rounds, players, 2);
    const count = new Map<number, number>();
    rounds.forEach((r) => r.byes.forEach((p) => count.set(p, (count.get(p) ?? 0) + 1)));
    expect([...count.values()].every((c) => c === 2)).toBe(true);
    for (let i = 1; i < rounds.length; i++) {
      for (const p of rounds[i].byes) expect(rounds[i - 1].byes).not.toContain(p);
    }
    const q = scheduleQuality(rounds);
    expect(q.maxPartnerRepeat).toBe(1);
    expect(q.minPlayed).toBe(8);
    expect(q.maxPlayed).toBe(8);
  });

  it("одно зерно — одно расписание, разные зёрна — разные", () => {
    const players = ids(8);
    const a = generateAmericano({ players, courts: 2, rounds: 7, seed: 5 });
    const b = generateAmericano({ players, courts: 2, rounds: 7, seed: 5 });
    const c = generateAmericano({ players, courts: 2, rounds: 7, seed: 6 });
    expect(a).toEqual(b);
    expect(a).not.toEqual(c);
  });

  it("досоставление: учитывает сыгранные раунды и нового состава", () => {
    const players = ids(9);
    const first = generateAmericano({ players, courts: 2, rounds: 4, seed: 11 });
    // После 4 раундов один игрок снялся — осталось 8.
    const remaining = players.slice(0, 8);
    const rest = generateAmericano({ players: remaining, courts: 2, rounds: 4, history: first, seed: 12 });
    checkRoundsAreValid(rest, remaining, 2);
    expect(rest.every((r) => r.byes.length === 0)).toBe(true);
    // Пары из сыгранных раундов почти не повторяются (совсем без повторов тут может не получиться).
    const before = new Set(
      first.flatMap((r) => r.matches.flatMap((m) => [m.teamA, m.teamB])).map((t) => [...t].sort().join("-")),
    );
    const after = rest.flatMap((r) => r.matches.flatMap((m) => [m.teamA, m.teamB])).map((t) => [...t].sort().join("-"));
    expect(after.filter((k) => before.has(k)).length).toBeLessThanOrEqual(1);
  });

  it("другие составы: 5, 6, 7, 12 и 16 игроков", () => {
    for (const [n, courts, r] of [
      [5, 1, 5],
      [6, 2, 6],
      [7, 2, 7],
      [12, 3, 8],
      [16, 4, 8],
      [4, 1, 6],
    ] as const) {
      const players = ids(n);
      const rounds = generateAmericano({ players, courts, rounds: r, seed: n });
      expect(rounds).toHaveLength(r);
      checkRoundsAreValid(rounds, players, courts);
      const q = scheduleQuality(rounds);
      expect(q.maxPlayed - q.minPlayed).toBeLessThanOrEqual(1);
    }
  });

  it("меньше 4 игроков — ошибка", () => {
    expect(() => generateAmericano({ players: ids(3), courts: 2, rounds: 3 })).toThrow();
  });
});
