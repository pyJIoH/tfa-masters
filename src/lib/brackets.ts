/** Круговой турнир и олимпийская сетка — чистые функции без базы данных. */

/**
 * Расписание «каждый с каждым» по круговому методу.
 * При нечётном числе участников в каждом туре один отдыхает.
 */
export function roundRobinRounds<T>(items: readonly T[]): [T, T][][] {
  const list: (T | null)[] = items.slice();
  if (list.length < 2) return [];
  if (list.length % 2 === 1) list.push(null);
  const n = list.length;
  const rounds: [T, T][][] = [];
  for (let r = 0; r < n - 1; r++) {
    const pairs: [T, T][] = [];
    for (let i = 0; i < n / 2; i++) {
      const a = list[i];
      const b = list[n - 1 - i];
      if (a !== null && b !== null) pairs.push(r % 2 === 0 ? [a, b] : [b, a]);
    }
    rounds.push(pairs);
    list.splice(1, 0, list.pop() as T | null);
  }
  return rounds;
}

/** Размер сетки — ближайшая степень двойки. */
export function bracketSize(count: number): number {
  let size = 2;
  while (size < count) size *= 2;
  return size;
}

/**
 * Порядок посева в первом круге: [1, 8, 4, 5, 2, 7, 3, 6] для сетки на 8.
 * Первый и второй сеяные встречаются только в финале.
 */
export function seedOrder(size: number): number[] {
  let order = [1];
  while (order.length < size) {
    const next = order.length * 2;
    order = order.flatMap((s) => [s, next + 1 - s]);
  }
  return order;
}

export type BracketSlot<T> = { position: number; a: T | null; b: T | null };

/**
 * Первый круг сетки. Участники передаются в порядке посева (сильнейший — первый);
 * свободные места достаются сильнейшим — они проходят дальше без игры.
 */
export function firstRound<T>(seeded: readonly T[]): BracketSlot<T>[] {
  const size = bracketSize(seeded.length);
  const order = seedOrder(size);
  const slots: BracketSlot<T>[] = [];
  for (let i = 0; i < size / 2; i++) {
    slots.push({
      position: i,
      a: seeded[order[2 * i] - 1] ?? null,
      b: seeded[order[2 * i + 1] - 1] ?? null,
    });
  }
  return slots;
}

export function bracketRounds(count: number): number {
  return Math.log2(bracketSize(count));
}

/** Название круга: «Финал», «Полуфинал», «1/4 финала» … */
export function bracketRoundName(round: number, totalRounds: number): string {
  const fromEnd = totalRounds - round;
  if (fromEnd === 0) return "Финал";
  if (fromEnd === 1) return "Полуфинал";
  return `1/${2 ** fromEnd} финала`;
}

/** Название круга утешительной сетки: «Утешительный финал», «Утешительный полуфинал» … */
export function consolationRoundName(round: number, totalRounds: number): string {
  const fromEnd = totalRounds - round;
  if (fromEnd === 0) return "Утешительный финал";
  if (fromEnd === 1) return "Утешительный полуфинал";
  return `Утешительная сетка, 1/${2 ** fromEnd}`;
}

/** Откуда приходит участник матча утешительной сетки. */
export type ConsolationFeed =
  /** Проигравший матча первого круга основной сетки. */
  | { from: "main"; position: number }
  /** Победитель предыдущего матча утешительной сетки. */
  | { from: "consolation"; round: number; position: number };

export type ConsolationMatch = { round: number; position: number; a: ConsolationFeed; b: ConsolationFeed };

/**
 * Утешительная сетка для проигравших в первом круге.
 * real[p] — в p-м матче первого круга основной сетки играют двое (а не «проход без игры»).
 * Возвращает только матчи, где действительно встретятся двое: если соперника нет,
 * участник сразу переходит в следующий круг. Круги нумеруются с 1.
 */
export function consolationBracket(real: readonly boolean[]): ConsolationMatch[] {
  let level: (ConsolationFeed | null)[] = real.map((played, position) => (played ? { from: "main", position } : null));
  const out: ConsolationMatch[] = [];
  for (let round = 1; level.length > 1; round++) {
    const next: (ConsolationFeed | null)[] = [];
    for (let position = 0; position < level.length / 2; position++) {
      const a = level[2 * position];
      const b = level[2 * position + 1];
      if (a && b) {
        out.push({ round, position, a, b });
        next.push({ from: "consolation", round, position });
      } else {
        next.push(a ?? b);
      }
    }
    level = next;
  }
  return out;
}
