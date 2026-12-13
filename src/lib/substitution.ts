/**
 * Американо: точечная замена игрока на того, кто отдыхает в этом раунде.
 *
 * Опоздавший (или тот, кому нужно отойти) уступает место в матче отдыхающему.
 * Чтобы у обоих осталось одинаковое число матчей, в раунде, где по расписанию
 * отдыхал опоздавший, они меняются обратно: опоздавший играет, замена отдыхает.
 * Остальные матчи и пропуски не меняются.
 *
 * Модуль без доступа к базе: тот же расчёт показывает предпросмотр в браузере
 * и выполняется на сервере перед сохранением.
 */

export type LineupMatch = {
  id: number;
  status: "scheduled" | "completed" | "walkover" | "bye";
  a: number[];
  b: number[];
};

export type LineupRound = {
  round: number;
  matches: LineupMatch[];
  byes: number[];
};

export type SubstitutionStep = {
  round: number;
  matchId: number;
  /** Кто выходит из матча и уходит отдыхать. */
  out: number;
  /** Кто играет вместо него (до этого отдыхал). */
  in: number;
};

export type Substitution = {
  /** Замена в выбранном раунде. */
  swap: SubstitutionStep;
  /** Обратный обмен в раунде отдыха заменённого; null — вернуть матч не получится. */
  back: SubstitutionStep | null;
  /** Пары партнёров, которые после замены встретятся больше одного раза (а раньше — нет). */
  repeatPartners: [number, number][];
};

export type SubstitutionResult = { ok: true; plan: Substitution } | { ok: false; error: string };

const isPlayed = (m: LineupMatch) => m.status === "completed" || m.status === "walkover";
const plays = (m: LineupMatch, id: number) => m.a.includes(id) || m.b.includes(id);

export function planSubstitution(rounds: LineupRound[], round: number, outId: number, inId: number): SubstitutionResult {
  if (outId === inId) return { ok: false, error: "Выберите другого игрока на замену" };
  const current = rounds.find((r) => r.round === round);
  if (!current) return { ok: false, error: "Раунд не найден — обновите страницу" };
  const match = current.matches.find((m) => plays(m, outId));
  if (!match || match.status === "bye") return { ok: false, error: "Этот игрок не играет в этом раунде — обновите страницу" };
  if (isPlayed(match)) return { ok: false, error: "Матч уже сыгран. Чтобы заменить игрока, сначала сбросьте результат." };
  if (!current.byes.includes(inId)) {
    return { ok: false, error: "Заменить можно только на того, кто пропускает этот раунд" };
  }

  // Обратный обмен: раунд, где заменённый отдыхает, а замена стоит в ещё не сыгранном матче.
  // Берём ближайший следующий раунд; если такого нет — ближайший из ещё не сыгранных предыдущих.
  const candidates = rounds
    .filter((r) => r.round !== round && r.byes.includes(outId))
    .flatMap((r) => {
      const m = r.matches.find((x) => plays(x, inId) && x.status === "scheduled");
      return m ? [{ round: r.round, matchId: m.id }] : [];
    });
  const later = candidates.filter((c) => c.round > round).sort((x, y) => x.round - y.round);
  const earlier = candidates.filter((c) => c.round < round).sort((x, y) => y.round - x.round);
  const backAt = later[0] ?? earlier[0] ?? null;

  const swap: SubstitutionStep = { round, matchId: match.id, out: outId, in: inId };
  const back: SubstitutionStep | null = backAt && { round: backAt.round, matchId: backAt.matchId, out: inId, in: outId };
  const after = applySubstitution(rounds, { swap, back, repeatPartners: [] });
  const before = partnerCounts(rounds);
  const repeatPartners = [...partnerCounts(after)]
    .filter(([key, n]) => n > 1 && n > (before.get(key) ?? 0))
    .map(([key]) => key.split(":").map(Number) as [number, number])
    .filter(([x, y]) => [outId, inId].includes(x) || [outId, inId].includes(y));
  return { ok: true, plan: { swap, back, repeatPartners } };
}

/** Расписание после замены (исходное не меняется). */
export function applySubstitution(rounds: LineupRound[], plan: Substitution): LineupRound[] {
  const steps = [plan.swap, ...(plan.back ? [plan.back] : [])];
  return rounds.map((r) => {
    const step = steps.find((s) => s.round === r.round);
    if (!step) return r;
    const put = (id: number) => (id === step.out ? step.in : id);
    return {
      round: r.round,
      matches: r.matches.map((m) => (m.id === step.matchId ? { ...m, a: m.a.map(put), b: m.b.map(put) } : m)),
      byes: r.byes.map((id) => (id === step.in ? step.out : id)),
    };
  });
}

function partnerCounts(rounds: LineupRound[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const r of rounds) {
    for (const m of r.matches) {
      for (const team of [m.a, m.b]) {
        if (team.length !== 2) continue;
        const [x, y] = [...team].sort((p, q) => p - q);
        const key = `${x}:${y}`;
        counts.set(key, (counts.get(key) ?? 0) + 1);
      }
    }
  }
  return counts;
}
