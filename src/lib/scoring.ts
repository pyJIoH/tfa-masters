import type { MatchFormatKey, SetScore } from "@/db/schema";

export type MatchFormat = {
  key: MatchFormatKey;
  label: string;
  hint: string;
  /** 1 — матч из одного сета, 3 — до двух выигранных сетов. */
  bestOf: 1 | 3;
  /** До скольких геймов играется сет. */
  games: number;
  /** При каком счёте по геймам играется тай-брейк. */
  tiebreakAt: number;
  /** Решающий сет: обычный или супер-тай-брейк до 10. */
  finalSet?: "full" | "mtb";
};

export const MATCH_FORMATS: Record<MatchFormatKey, MatchFormat> = {
  short4: {
    key: "short4",
    label: "Короткий сет до 4 геймов",
    hint: "при 3:3 — тай-брейк до 7",
    bestOf: 1,
    games: 4,
    tiebreakAt: 3,
  },
  set6: {
    key: "set6",
    label: "Один сет до 6 геймов",
    hint: "при 6:6 — тай-брейк до 7",
    bestOf: 1,
    games: 6,
    tiebreakAt: 6,
  },
  pro8: {
    key: "pro8",
    label: "Про-сет до 8 геймов",
    hint: "при 8:8 — тай-брейк до 7",
    bestOf: 1,
    games: 8,
    tiebreakAt: 8,
  },
  bo3_mtb: {
    key: "bo3_mtb",
    label: "Два сета и супер-тай-брейк",
    hint: "при 1:1 по сетам — тай-брейк до 10",
    bestOf: 3,
    games: 6,
    tiebreakAt: 6,
    finalSet: "mtb",
  },
  bo3: {
    key: "bo3",
    label: "Матч из трёх сетов",
    hint: "до двух выигранных сетов",
    bestOf: 3,
    games: 6,
    tiebreakAt: 6,
    finalSet: "full",
  },
};

export const SINGLE_SET_FORMATS: MatchFormatKey[] = ["short4", "set6", "pro8"];

/** Завершён ли сет по правилам формата. */
export function isCompleteSet([a, b]: SetScore, f: MatchFormat): boolean {
  const hi = Math.max(a, b);
  const lo = Math.min(a, b);
  if (f.tiebreakAt < f.games) {
    // Короткий сет: тай-брейк при (games-1):(games-1), итог — games:(games-1).
    return hi === f.games && lo < f.games;
  }
  if (hi === f.games) return lo <= f.games - 2;
  if (hi === f.games + 1) return lo === f.games - 1 || lo === f.games;
  return false;
}

function isCompleteMatchTiebreak([a, b]: SetScore): boolean {
  const hi = Math.max(a, b);
  const lo = Math.min(a, b);
  return hi >= 10 && hi - lo >= 2 && (hi === 10 || hi - lo === 2);
}

/** Все возможные итоговые счета сета при победе первой стороны: 4:0, 4:1 … */
export function winningSetScores(f: MatchFormat): SetScore[] {
  const out: SetScore[] = [];
  for (let lo = 0; lo <= f.games; lo++) {
    for (const hi of [f.games, f.games + 1]) {
      if (isCompleteSet([hi, lo], f)) out.push([hi, lo]);
    }
  }
  return out;
}

export type ScoreSummary = {
  setsA: number;
  setsB: number;
  gamesA: number;
  gamesB: number;
  winner: "A" | "B" | null;
  /** Счёт завершён по правилам формата. */
  complete: boolean;
};

export function summarizeScore(sets: SetScore[], f: MatchFormat): ScoreSummary {
  let setsA = 0;
  let setsB = 0;
  let gamesA = 0;
  let gamesB = 0;
  let complete = sets.length > 0;

  sets.forEach((set, i) => {
    const [a, b] = set;
    const isDecider = f.bestOf === 3 && i === 2;
    if (isDecider && f.finalSet === "mtb") {
      // Супер-тай-брейк считается как один сет и один гейм.
      if (a > b) gamesA += 1;
      else if (b > a) gamesB += 1;
      if (!isCompleteMatchTiebreak(set)) complete = false;
    } else {
      gamesA += a;
      gamesB += b;
      if (!isCompleteSet(set, f)) complete = false;
    }
    if (a > b) setsA += 1;
    else if (b > a) setsB += 1;
  });

  let winner: "A" | "B" | null = null;
  if (f.bestOf === 1) {
    if (gamesA > gamesB) winner = "A";
    else if (gamesB > gamesA) winner = "B";
    if (sets.length !== 1) complete = false;
  } else {
    const need = 2;
    if (setsA >= need && setsA > setsB) winner = "A";
    else if (setsB >= need && setsB > setsA) winner = "B";
    if (!winner) complete = false;
    if (sets.length === 3 && (setsA === 3 || setsB === 3)) complete = false;
  }
  return { setsA, setsB, gamesA, gamesB, winner, complete };
}

export type ScoreCheck = { ok: true; summary: ScoreSummary } | { ok: false; error: string };

/**
 * Проверка введённого счёта.
 * allowIncomplete — для американо: можно сохранить недоигранный сет (очки = геймы).
 */
export function checkScore(sets: SetScore[], f: MatchFormat, allowIncomplete = false): ScoreCheck {
  if (sets.length === 0) return { ok: false, error: "Введите счёт" };
  if (sets.length > f.bestOf) return { ok: false, error: "Слишком много сетов" };
  for (const [a, b] of sets) {
    if (!Number.isInteger(a) || !Number.isInteger(b) || a < 0 || b < 0 || a > 99 || b > 99) {
      return { ok: false, error: "Счёт должен состоять из целых неотрицательных чисел" };
    }
  }
  const summary = summarizeScore(sets, f);
  if (f.bestOf === 1) {
    const [a, b] = sets[0];
    if (Math.max(a, b) > f.games + 1) {
      return { ok: false, error: `В этом формате сет играется до ${f.games} геймов` };
    }
    if (!summary.complete && !allowIncomplete) {
      return { ok: false, error: `Сет не завершён: играем до ${f.games} геймов (${f.hint})` };
    }
    return { ok: true, summary };
  }
  if (!summary.winner) {
    return { ok: false, error: "Нужно два выигранных сета у одной из сторон" };
  }
  if (!summary.complete) {
    return { ok: false, error: "Проверьте счёт по сетам — он не соответствует формату матча" };
  }
  return { ok: true, summary };
}

export function formatScore(sets: SetScore[] | null | undefined): string {
  if (!sets || sets.length === 0) return "";
  return sets.map(([a, b]) => `${a}:${b}`).join(" ");
}
