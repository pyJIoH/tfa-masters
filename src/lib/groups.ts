import { bracketRounds, bracketSize, firstRound, seedOrder, type BracketSlot } from "./brackets";

/**
 * Смешанная система: сначала группы «каждый с каждым», затем лучшие играют плей-офф.
 * Чистые функции без базы данных.
 */

export const MIN_GROUP_SIZE = 3;
export const MAX_GROUPS = 8;
/** Сколько участников может выходить из группы. */
export const ADVANCE_OPTIONS = [1, 2] as const;

const LETTERS = "ABCDEFGH";

export function groupLetter(group: number): string {
  return LETTERS[group] ?? String(group + 1);
}

export function groupName(group: number): string {
  return `Группа ${groupLetter(group)}`;
}

/** На сколько групп можно разбить участников: в каждой — минимум трое. */
export function groupCountOptions(count: number): number[] {
  const max = Math.min(MAX_GROUPS, Math.floor(count / MIN_GROUP_SIZE));
  return Array.from({ length: Math.max(0, max - 1) }, (_, i) => i + 2);
}

/** Число групп по умолчанию: 2, 4 или 8 — тогда в плей-офф никто не проходит круг без игры. */
export function recommendedGroups(count: number): number {
  const options = groupCountOptions(count);
  return [...options].reverse().find((g) => (g & (g - 1)) === 0) ?? options[0] ?? 2;
}

/**
 * Распределение по группам «змейкой»: участники идут в порядке посева,
 * сильнейшие расходятся по разным группам, а группы получаются равными по силе.
 */
export function snakeGroups<T>(seeded: readonly T[], groups: number): T[][] {
  const out: T[][] = Array.from({ length: groups }, () => []);
  seeded.forEach((item, i) => {
    const row = Math.floor(i / groups);
    const column = i % groups;
    out[row % 2 === 0 ? column : groups - 1 - column].push(item);
  });
  return out;
}

/** Место в группе, дающее путёвку в плей-офф: place — с 1. */
export type Qualifier = { group: number; place: number };

/** В каком круге (с 1) могут встретиться участники с такими номерами посева. */
function meetingRound(order: number[], seedA: number, seedB: number): number {
  let a = order.indexOf(seedA);
  let b = order.indexOf(seedB);
  let round = 0;
  while (a !== b) {
    a >>= 1;
    b >>= 1;
    round += 1;
  }
  return round;
}

const seedingCache = new Map<string, Qualifier[]>();

/**
 * Порядок посева в плей-офф. Сначала победители групп (A, B, C …), затем вторые места —
 * так, чтобы соперники по группе встретились снова как можно позже (в идеале — только в финале).
 */
export function playoffSeeding(groups: number, advance: number): Qualifier[] {
  const key = `${groups}:${advance}`;
  const cached = seedingCache.get(key);
  if (cached) return cached;

  const result: Qualifier[] = Array.from({ length: groups }, (_, group) => ({ group, place: 1 }));
  if (advance >= 2) {
    const order = seedOrder(bracketSize(groups * 2));
    let best: number[] = [];
    let bestMin = -1;
    let bestSum = -1;
    const current: number[] = [];
    const used: boolean[] = Array.from({ length: groups }, () => false);
    // Групп не больше восьми, поэтому можно просто перебрать все расстановки вторых мест.
    const visit = () => {
      if (current.length === groups) {
        let min = Infinity;
        let sum = 0;
        current.forEach((group, i) => {
          const round = meetingRound(order, group + 1, groups + i + 1);
          min = Math.min(min, round);
          sum += round;
        });
        if (min > bestMin || (min === bestMin && sum > bestSum)) {
          bestMin = min;
          bestSum = sum;
          best = current.slice();
        }
        return;
      }
      for (let group = 0; group < groups; group++) {
        if (used[group]) continue;
        used[group] = true;
        current.push(group);
        visit();
        current.pop();
        used[group] = false;
      }
    };
    visit();
    for (const group of best) result.push({ group, place: 2 });
  }
  seedingCache.set(key, result);
  return result;
}

/** Первый круг плей-офф: какие места каких групп встречаются. */
export function playoffSlots(groups: number, advance: number): BracketSlot<Qualifier>[] {
  return firstRound(playoffSeeding(groups, advance));
}

/** Подпись ещё не определившегося участника плей-офф: «1-е место группы A». */
export function qualifierLabel(q: Qualifier): string {
  return `${q.place}-е место группы ${groupLetter(q.group)}`;
}

export type GroupsPlan = {
  /** Сколько участников в каждой группе. */
  sizes: number[];
  /** Матчей на групповом этапе. */
  groupMatches: number;
  /** Сколько участников выходит в плей-офф. */
  qualifiers: number;
  playoffRounds: number;
  /** Матчей в плей-офф (без матча за третье место). */
  playoffMatches: number;
  /** Кто проходит первый круг плей-офф без игры. */
  byes: Qualifier[];
};

export function groupsPlan(count: number, groups: number, advance: number): GroupsPlan {
  const sizes = snakeGroups(
    Array.from({ length: count }, (_, i) => i),
    groups,
  ).map((g) => g.length);
  const qualifiers = groups * advance;
  return {
    sizes,
    groupMatches: sizes.reduce((sum, n) => sum + (n * (n - 1)) / 2, 0),
    qualifiers,
    playoffRounds: bracketRounds(qualifiers),
    playoffMatches: qualifiers - 1,
    byes: playoffSlots(groups, advance).flatMap((slot) => (slot.a && !slot.b ? [slot.a] : !slot.a && slot.b ? [slot.b] : [])),
  };
}
