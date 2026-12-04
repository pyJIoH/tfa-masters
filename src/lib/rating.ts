/**
 * Рейтинг TFA — система Эло, адаптированная под любительские турниры.
 *
 *  • Стартовый рейтинг зависит от заявленного уровня NTRP: 2.5 → 1000, 3.0 → 1100, 3.5 → 1200 …
 *  • В паре сила команды — средний рейтинг партнёров; оба получают одинаковое изменение.
 *  • Результат матча — наполовину победа, наполовину доля выигранных геймов:
 *    победа 4:0 ценнее победы 4:3, а достойное поражение отнимает меньше.
 */

export const RATING_K = 24;

export function initialRating(ntrp: number): number {
  return Math.round(1000 + (ntrp - 2.5) * 200);
}

export type RatingMatch = {
  a: number[];
  b: number[];
  gamesA: number;
  gamesB: number;
  winner: "A" | "B" | null;
};

export type RatingEvent = {
  tournamentId: number;
  matches: RatingMatch[];
};

export type RatingChange = { before: number; after: number; matches: number };

export type RatingResult = {
  /** Текущий рейтинг каждого игрока. */
  current: Map<number, number>;
  /** Изменение рейтинга по турнирам: tournamentId → playerId → изменение. */
  byTournament: Map<number, Map<number, RatingChange>>;
  /** История игрока: рейтинг после каждого турнира, по порядку. */
  history: Map<number, { tournamentId: number; rating: number }[]>;
};

export function expectedScore(ratingA: number, ratingB: number): number {
  return 1 / (1 + 10 ** ((ratingB - ratingA) / 400));
}

/** Фактический результат стороны A: от 0 до 1. */
export function actualScore(m: Pick<RatingMatch, "gamesA" | "gamesB" | "winner">): number {
  const win = m.winner === "A" ? 1 : m.winner === "B" ? 0 : 0.5;
  const total = m.gamesA + m.gamesB;
  if (total === 0) return win;
  return 0.5 * win + 0.5 * (m.gamesA / total);
}

export function computeRatings(players: { id: number; ntrp: number }[], events: RatingEvent[]): RatingResult {
  const current = new Map<number, number>();
  for (const p of players) current.set(p.id, initialRating(p.ntrp));
  const byTournament = new Map<number, Map<number, RatingChange>>();
  const history = new Map<number, { tournamentId: number; rating: number }[]>();

  const get = (id: number) => current.get(id) ?? 1000;
  const average = (ids: number[]) => ids.reduce((s, id) => s + get(id), 0) / ids.length;

  for (const event of events) {
    const changes = new Map<number, RatingChange>();
    const touch = (id: number) => {
      let c = changes.get(id);
      if (!c) {
        c = { before: get(id), after: get(id), matches: 0 };
        changes.set(id, c);
      }
      return c;
    };

    for (const m of event.matches) {
      if (m.a.length === 0 || m.b.length === 0) continue;
      const delta = RATING_K * (actualScore(m) - expectedScore(average(m.a), average(m.b)));
      for (const id of m.a) {
        const c = touch(id);
        current.set(id, get(id) + delta);
        c.after = get(id);
        c.matches += 1;
      }
      for (const id of m.b) {
        const c = touch(id);
        current.set(id, get(id) - delta);
        c.after = get(id);
        c.matches += 1;
      }
    }

    byTournament.set(event.tournamentId, changes);
    for (const [id, c] of changes) {
      const list = history.get(id) ?? [];
      list.push({ tournamentId: event.tournamentId, rating: c.after });
      history.set(id, list);
    }
  }

  return { current, byTournament, history };
}
