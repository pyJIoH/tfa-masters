import { describe, expect, it } from "vitest";
import { generateAmericano } from "./americano";
import { applySubstitution, planSubstitution, type LineupRound } from "./substitution";

const ids = (n: number) => Array.from({ length: n }, (_, i) => 100 + i);

/** Расписание американо в том виде, в каком оно лежит в базе: у матчей есть номера. */
function lineup(players: number, courts: number, rounds: number, seed = 7): LineupRound[] {
  let nextId = 1;
  return generateAmericano({ players: ids(players), courts, rounds, seed }).map((r, i) => ({
    round: i + 1,
    matches: r.matches.map((m) => ({ id: nextId++, status: "scheduled" as const, a: [...m.teamA], b: [...m.teamB] })),
    byes: [...r.byes],
  }));
}

const matchesOf = (rounds: LineupRound[], id: number) =>
  rounds.flatMap((r) => r.matches).filter((m) => m.a.includes(id) || m.b.includes(id)).length;
const restRounds = (rounds: LineupRound[], id: number) => rounds.filter((r) => r.byes.includes(id)).map((r) => r.round);
const inRound = (r: LineupRound) => [...r.matches.flatMap((m) => [...m.a, ...m.b]), ...r.byes].sort((x, y) => x - y);

/** Первый игрок первого матча раунда — «опоздавший». */
const latecomer = (rounds: LineupRound[], round: number) => rounds[round - 1].matches[0].a[0];

describe("замена в американо", () => {
  it("9 игроков, 2 корта: опоздавший отдыхает в 1-м раунде, а в свой раунд отдыха играет за замену", () => {
    const rounds = lineup(9, 2, 9);
    const out = latecomer(rounds, 1);
    const [spare] = rounds[0].byes;
    const outRest = restRounds(rounds, out)[0];

    const result = planSubstitution(rounds, 1, out, spare);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const { swap, back } = result.plan;
    expect(swap).toEqual({ round: 1, matchId: rounds[0].matches[0].id, out, in: spare });
    expect(back).toMatchObject({ round: outRest, out: spare, in: out });

    const after = applySubstitution(rounds, result.plan);
    // Число матчей и отдыхов ни у кого не изменилось.
    for (const id of ids(9)) {
      expect(matchesOf(after, id)).toBe(matchesOf(rounds, id));
      expect(restRounds(after, id)).toHaveLength(1);
    }
    expect(restRounds(after, out)).toEqual([1]);
    expect(restRounds(after, spare)).toEqual([outRest]);
    expect(after[0].matches[0].a).toContain(spare);
    // В каждом раунде по-прежнему все девять, каждый ровно один раз.
    for (const r of after) expect(inRound(r)).toEqual(ids(9));
    // Тронуты только два матча — остальные (в том числе соседний корт) на месте.
    const changed = after.flatMap((r, i) => r.matches.filter((m, j) => m !== rounds[i].matches[j]));
    expect(changed.map((m) => m.id).sort()).toEqual([swap.matchId, back!.matchId].sort());
  });

  it("исходное расписание не меняется", () => {
    const rounds = lineup(9, 2, 9);
    const snapshot = JSON.stringify(rounds);
    const result = planSubstitution(rounds, 1, latecomer(rounds, 1), rounds[0].byes[0]);
    if (result.ok) applySubstitution(rounds, result.plan);
    expect(JSON.stringify(rounds)).toBe(snapshot);
  });

  it("6 игроков на одном корте: обратный обмен — в ближайшем следующем раунде отдыха", () => {
    const rounds = lineup(6, 1, 9);
    const out = latecomer(rounds, 2);
    // Замена — тот из отдыхающих, кто играет в одном из раундов отдыха опоздавшего.
    const spare = rounds[1].byes.find((id) => restRounds(rounds, out).some((r) => r > 2 && !rounds[r - 1].byes.includes(id)))!;
    const result = planSubstitution(rounds, 2, out, spare);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const expected = restRounds(rounds, out).find((r) => r > 2 && !rounds[r - 1].byes.includes(spare));
    expect(result.plan.back?.round).toBe(expected);
    const after = applySubstitution(rounds, result.plan);
    for (const id of ids(6)) expect(matchesOf(after, id)).toBe(matchesOf(rounds, id));
  });

  it("если раунд отдыха опоздавшего уже сыгран, вернуть матч нельзя — план без обратного обмена", () => {
    const rounds = lineup(9, 2, 9);
    const out = latecomer(rounds, 9);
    const outRest = restRounds(rounds, out)[0];
    for (const r of rounds) if (r.round < 9) for (const m of r.matches) m.status = "completed";
    const result = planSubstitution(rounds, 9, out, rounds[8].byes[0]);
    expect(outRest).toBeLessThan(9);
    expect(result.ok && result.plan.back).toBeNull();
    if (!result.ok) return;
    const after = applySubstitution(rounds, result.plan);
    expect(matchesOf(after, out)).toBe(matchesOf(rounds, out) - 1);
    expect(matchesOf(after, rounds[8].byes[0])).toBe(matchesOf(rounds, rounds[8].byes[0]) + 1);
  });

  it("отказывает, если матч сыгран, замена не отдыхает или игрок не в этом раунде", () => {
    const rounds = lineup(9, 2, 9);
    const out = latecomer(rounds, 1);
    const [spare] = rounds[0].byes;
    const busy = rounds[0].matches[1].a[0];

    expect(planSubstitution(rounds, 1, out, busy)).toEqual({
      ok: false,
      error: "Заменить можно только на того, кто пропускает этот раунд",
    });
    expect(planSubstitution(rounds, 1, spare, out).ok).toBe(false);
    expect(planSubstitution(rounds, 1, out, out).ok).toBe(false);
    expect(planSubstitution(rounds, 42, out, spare).ok).toBe(false);

    rounds[0].matches[0].status = "completed";
    const played = planSubstitution(rounds, 1, out, spare);
    expect(played.ok).toBe(false);
    expect(!played.ok && played.error).toMatch(/сбросьте результат/);
  });

  it("сообщает, если после замены кто-то второй раз окажется в паре с тем же партнёром", () => {
    // Раунд 1: 1+2 против 3+4, отдыхает 5. Раунд 2: 5+2 против 3+1, отдыхает 4.
    // Если 1 заменить на 5 в 1-м раунде, пара 5+2 сыграет и в 1-м, и во 2-м раунде.
    // Обратного обмена нет: во 2-м раунде 1 не отдыхает.
    const rounds: LineupRound[] = [
      { round: 1, matches: [{ id: 1, status: "scheduled", a: [1, 2], b: [3, 4] }], byes: [5] },
      { round: 2, matches: [{ id: 2, status: "scheduled", a: [5, 2], b: [3, 1] }], byes: [4] },
    ];
    const result = planSubstitution(rounds, 1, 1, 5);
    expect(result.ok && result.plan.back).toBeNull();
    expect(result.ok && result.plan.repeatPartners).toEqual([[2, 5]]);
  });
});
