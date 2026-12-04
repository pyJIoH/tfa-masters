import { mulberry32, shuffle } from "./rng";

/**
 * Американо: пары меняются каждый раунд, очки идут в личный зачёт.
 *
 * Генератор расписания старается, чтобы:
 *  1. все сыграли одинаковое число матчей (пропуски раунда — строго по очереди);
 *  2. партнёры не повторялись;
 *  3. соперники распределялись равномерно;
 *  4. игроки менялись кортами.
 */

export type AmericanoMatch = {
  /** Индекс корта с 0. */
  court: number;
  teamA: [number, number];
  teamB: [number, number];
};

export type AmericanoRound = {
  matches: AmericanoMatch[];
  /** Кто пропускает раунд. */
  byes: number[];
};

export type AmericanoHistoryRound = {
  matches: { court: number; teamA: number[]; teamB: number[] }[];
  byes: number[];
};

export type AmericanoOptions = {
  /** Игроки, которые участвуют в новых раундах. */
  players: number[];
  /** Сколько кортов доступно. */
  courts: number;
  /** Сколько новых раундов нужно составить. */
  rounds: number;
  /** Уже сыгранные раунды — учитываются при подборе пар и очерёдности пропусков. */
  history?: AmericanoHistoryRound[];
  seed?: number;
  /** Тонкая настройка поиска (для экспериментов). */
  tuning?: { opponentWeight?: number; stepFactor?: number; sweeps?: number };
};

function gcd(a: number, b: number): number {
  return b === 0 ? a : gcd(b, a % b);
}

export type AmericanoPlan = {
  /** Сколько кортов реально задействовано. */
  activeCourts: number;
  /** Сколько человек играет в каждом раунде. */
  playing: number;
  /** Сколько человек пропускает каждый раунд. */
  resting: number;
  /**
   * Число раундов должно быть кратно этому значению,
   * чтобы все сыграли поровну (1 — подходит любое число раундов).
   */
  fairStep: number;
  /** Число раундов, за которое каждый сыграет в паре с каждым (если никто не пропускает). */
  fullCircle: number | null;
  recommended: number;
};

export function americanoPlan(playerCount: number, courts: number): AmericanoPlan {
  const activeCourts = Math.max(0, Math.min(courts, Math.floor(playerCount / 4)));
  const playing = activeCourts * 4;
  const resting = playerCount - playing;
  if (activeCourts === 0) {
    return { activeCourts, playing, resting, fairStep: 1, fullCircle: null, recommended: 0 };
  }
  const fairStep = resting === 0 ? 1 : playerCount / gcd(playerCount, resting);
  const fullCircle = resting === 0 ? playerCount - 1 : null;

  // Ориентир — 7–8 матчей на человека (около трёх часов коротких сетов).
  const unit = resting === 0 ? playerCount - 1 : fairStep;
  const MAX_ROUNDS = 11;
  const TARGET = 7.5;
  let recommended = 0;
  let bestGap = Infinity;
  for (let r = unit; r <= MAX_ROUNDS; r += unit) {
    const perPlayer = (r * playing) / playerCount;
    const gap = Math.abs(perPlayer - TARGET);
    if (gap < bestGap) {
      bestGap = gap;
      recommended = r;
    }
  }
  if (recommended === 0) recommended = 8;
  return { activeCourts, playing, resting, fairStep, fullCircle, recommended };
}

/** Сколько матчей сыграет каждый при заданном числе раундов: минимум и максимум. */
export function matchesPerPlayer(playerCount: number, courts: number, rounds: number): { min: number; max: number } {
  const plan = americanoPlan(playerCount, courts);
  if (plan.playing === 0) return { min: 0, max: 0 };
  const total = rounds * plan.playing;
  return { min: Math.floor(total / playerCount), max: Math.ceil(total / playerCount) };
}

const W_PARTNER = 12;
const W_COURT = 0.15;

export function generateAmericano(options: AmericanoOptions): AmericanoRound[] {
  const { players, courts, rounds } = options;
  const history = options.history ?? [];
  const n = players.length;
  const activeCourts = Math.min(courts, Math.floor(n / 4));
  if (activeCourts < 1) throw new Error("Для американо нужно минимум 4 игрока и 1 корт");
  if (rounds < 1) return [];
  if (new Set(players).size !== n) throw new Error("Список игроков содержит повторы");

  const perRound = activeCourts * 4;
  const rnd = mulberry32(options.seed ?? 1);
  const W_OPPONENT = options.tuning?.opponentWeight ?? 4;
  const indexOf = new Map<number, number>();
  players.forEach((id, i) => indexOf.set(id, i));

  // --- Счётчики: сколько раз были партнёрами / соперниками / на каком корте ---
  const partner = new Int32Array(n * n);
  const opponent = new Int32Array(n * n);
  const courtUse = new Int32Array(n * courts);
  const played = new Int32Array(n);
  const byeCount = new Int32Array(n);
  const lastBye = new Int32Array(n).fill(-1000);

  const key = (i: number, j: number) => (i < j ? i * n + j : j * n + i);

  history.forEach((round, hi) => {
    const when = hi - history.length; // последний сыгранный раунд = -1
    for (const m of round.matches) {
      const a = m.teamA.map((id) => indexOf.get(id));
      const b = m.teamB.map((id) => indexOf.get(id));
      if (a[0] !== undefined && a[1] !== undefined) partner[key(a[0], a[1])] += 1;
      if (b[0] !== undefined && b[1] !== undefined) partner[key(b[0], b[1])] += 1;
      for (const x of a) for (const y of b) if (x !== undefined && y !== undefined) opponent[key(x, y)] += 1;
      for (const x of [...a, ...b]) {
        if (x === undefined) continue;
        played[x] += 1;
        if (m.court >= 0 && m.court < courts) courtUse[x * courts + m.court] += 1;
      }
    }
    for (const id of round.byes) {
      const x = indexOf.get(id);
      if (x === undefined) continue;
      byeCount[x] += 1;
      lastBye[x] = when;
    }
  });

  // --- 1. Кто пропускает каждый раунд: строго по очереди ---
  const playingByRound: number[][] = [];
  const byesByRound: number[][] = [];
  {
    const simPlayed = Array.from(played);
    const simByes = Array.from(byeCount);
    const simLast = Array.from(lastBye);
    const all = Array.from({ length: n }, (_, i) => i);
    for (let r = 0; r < rounds; r++) {
      const order = shuffle(all, rnd).sort(
        (x, y) =>
          simPlayed[y] - simPlayed[x] || // сначала отдыхают те, кто сыграл больше
          simByes[x] - simByes[y] || // затем те, кто пропускал реже
          Number(simLast[x] === r - 1) - Number(simLast[y] === r - 1), // не два пропуска подряд
      );
      const resting = order.slice(0, n - perRound);
      const active = order.slice(n - perRound);
      for (const x of resting) {
        simByes[x] += 1;
        simLast[x] = r;
      }
      for (const x of active) simPlayed[x] += 1;
      byesByRound.push(resting);
      playingByRound.push(active);
    }
  }

  // --- 2. Расстановка по парам и кортам: имитация отжига по всем раундам сразу ---
  const bump = (table: Int32Array, k: number, sign: 1 | -1, weight: number) => {
    const c = table[k];
    table[k] = c + sign;
    return sign === 1 ? weight * (2 * c + 1) : -weight * (2 * c - 1);
  };

  const slots: Int32Array[] = playingByRound.map((active) => Int32Array.from(shuffle(active, rnd)));

  /** Добавляет (sign=1) или убирает (sign=-1) матч из счётчиков; возвращает изменение штрафа. */
  const applyMatch = (r: number, court: number, sign: 1 | -1): number => {
    const s = slots[r];
    const o = court * 4;
    const a = s[o];
    const b = s[o + 1];
    const c = s[o + 2];
    const d = s[o + 3];
    let delta = 0;
    delta += bump(partner, key(a, b), sign, W_PARTNER);
    delta += bump(partner, key(c, d), sign, W_PARTNER);
    delta += bump(opponent, key(a, c), sign, W_OPPONENT);
    delta += bump(opponent, key(a, d), sign, W_OPPONENT);
    delta += bump(opponent, key(b, c), sign, W_OPPONENT);
    delta += bump(opponent, key(b, d), sign, W_OPPONENT);
    delta += bump(courtUse, a * courts + court, sign, W_COURT);
    delta += bump(courtUse, b * courts + court, sign, W_COURT);
    delta += bump(courtUse, c * courts + court, sign, W_COURT);
    delta += bump(courtUse, d * courts + court, sign, W_COURT);
    return delta;
  };

  let cost = 0;
  for (let r = 0; r < rounds; r++) for (let c = 0; c < activeCourts; c++) cost += applyMatch(r, c, 1);

  let best = slots.map((s) => s.slice());
  let bestCost = cost;

  const sweeps = options.tuning?.sweeps ?? 4;
  const stepFactor = options.tuning?.stepFactor ?? 3;
  const stepsPerSweep = Math.round(stepFactor * Math.min(400_000, Math.max(30_000, 6_000 * rounds * activeCourts)));
  for (let sweep = 0; sweep < sweeps; sweep++) {
    let temperature = sweep === 0 ? 14 : 5;
    const cooling = Math.pow(0.02 / temperature, 1 / stepsPerSweep);
    for (let step = 0; step < stepsPerSweep; step++) {
      temperature *= cooling;
      const r = Math.floor(rnd() * rounds);
      let i = Math.floor(rnd() * perRound);
      let j = Math.floor(rnd() * (perRound - 1));
      if (j >= i) j += 1;
      if (i >> 1 === j >> 1) continue; // перестановка внутри одной пары ничего не меняет
      const ci = i >> 2;
      const cj = j >> 2;
      // Два вида ходов: поменять местами двух игроков или две пары целиком
      // (второе сохраняет партнёров и меняет только соперников).
      const wholePair = cj !== ci && rnd() < 0.4;
      if (wholePair) {
        i &= ~1;
        j &= ~1;
      }
      const s = slots[r];
      const swap = () => {
        const t = s[i];
        s[i] = s[j];
        s[j] = t;
        if (wholePair) {
          const u = s[i + 1];
          s[i + 1] = s[j + 1];
          s[j + 1] = u;
        }
      };

      let delta = applyMatch(r, ci, -1);
      if (cj !== ci) delta += applyMatch(r, cj, -1);
      swap();
      delta += applyMatch(r, ci, 1);
      if (cj !== ci) delta += applyMatch(r, cj, 1);

      if (delta <= 0 || rnd() < Math.exp(-delta / temperature)) {
        cost += delta;
        if (cost < bestCost - 1e-9) {
          bestCost = cost;
          best = slots.map((x) => x.slice());
        }
      } else {
        applyMatch(r, ci, -1);
        if (cj !== ci) applyMatch(r, cj, -1);
        swap();
        applyMatch(r, ci, 1);
        if (cj !== ci) applyMatch(r, cj, 1);
      }
    }
    // Следующий заход начинаем с лучшего найденного варианта.
    for (let r = 0; r < rounds; r++) for (let c = 0; c < activeCourts; c++) applyMatch(r, c, -1);
    for (let r = 0; r < rounds; r++) slots[r].set(best[r]);
    for (let r = 0; r < rounds; r++) for (let c = 0; c < activeCourts; c++) applyMatch(r, c, 1);
    cost = bestCost;
  }

  return best.map((s, r) => {
    const matches: AmericanoMatch[] = [];
    for (let c = 0; c < activeCourts; c++) {
      const o = c * 4;
      matches.push({
        court: c,
        teamA: [players[s[o]], players[s[o + 1]]],
        teamB: [players[s[o + 2]], players[s[o + 3]]],
      });
    }
    return { matches, byes: byesByRound[r].map((x) => players[x]).sort((a, b) => a - b) };
  });
}

/** Сводка качества расписания — для тестов и подсказок организатору. */
export function scheduleQuality(rounds: AmericanoHistoryRound[]) {
  const partner = new Map<string, number>();
  const opponent = new Map<string, number>();
  const played = new Map<number, number>();
  const pairKey = (a: number, b: number) => (a < b ? `${a}-${b}` : `${b}-${a}`);
  const inc = (m: Map<string, number>, k: string) => m.set(k, (m.get(k) ?? 0) + 1);
  for (const round of rounds) {
    for (const m of round.matches) {
      inc(partner, pairKey(m.teamA[0], m.teamA[1]));
      inc(partner, pairKey(m.teamB[0], m.teamB[1]));
      for (const x of m.teamA) for (const y of m.teamB) inc(opponent, pairKey(x, y));
      for (const x of [...m.teamA, ...m.teamB]) played.set(x, (played.get(x) ?? 0) + 1);
    }
  }
  const partnerCounts = [...partner.values()];
  const opponentCounts = [...opponent.values()];
  const playedCounts = [...played.values()];
  return {
    maxPartnerRepeat: Math.max(0, ...partnerCounts),
    repeatedPartnerships: partnerCounts.filter((c) => c > 1).length,
    maxOpponentRepeat: Math.max(0, ...opponentCounts),
    minPlayed: Math.min(...playedCounts),
    maxPlayed: Math.max(...playedCounts),
  };
}
