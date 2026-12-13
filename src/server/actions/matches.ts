"use server";

import { eq } from "drizzle-orm";
import { getDb } from "@/db/client";
import { matches, tournaments, type SetScore } from "@/db/schema";
import { hasBracket } from "@/lib/labels";
import { checkScore, MATCH_FORMATS } from "@/lib/scoring";
import { canScore, getAccess } from "../auth";
import { adminAction, guardedAction, UserError } from "../result";
import { substituteAmericano, syncBracket } from "../schedule";

async function loadMatch(matchId: number) {
  const db = await getDb();
  const [match] = await db.select().from(matches).where(eq(matches.id, matchId));
  if (!match) throw new UserError("Матч не найден — возможно, расписание изменилось. Обновите страницу.");
  const [tournament] = await db.select().from(tournaments).where(eq(tournaments.id, match.tournamentId));
  if (!tournament) throw new UserError("Турнир не найден");
  return { db, match, tournament };
}

async function assertCanScore(tournament: typeof tournaments.$inferSelect) {
  const access = await getAccess();
  if (tournament.status === "upcoming") {
    throw new UserError("Турнир ещё не начался. Счёт можно вносить после кнопки «Начать турнир».");
  }
  if (tournament.status === "completed") {
    throw new UserError("Турнир завершён. Чтобы исправить счёт, организатор должен вернуть турнир в работу.");
  }
  if (!canScore(access, tournament)) {
    throw new UserError("Вносить счёт в этом турнире может только организатор.");
  }
}

const now = () => new Date().toISOString();

export async function saveScore(matchId: number, sets: SetScore[]) {
  return guardedAction(async () => {
    const { db, match, tournament } = await loadMatch(matchId);
    await assertCanScore(tournament);
    if (match.status === "bye") throw new UserError("В этом матче соперника нет — участник проходит дальше без игры.");
    if (match.a1 === null || match.b1 === null) throw new UserError("Участники этого матча ещё не определены.");
    if (!Array.isArray(sets) || !sets.every((s) => Array.isArray(s) && s.length === 2)) {
      throw new UserError("Введите счёт");
    }
    const americano = tournament.format === "americano";
    const check = checkScore(sets, MATCH_FORMATS[tournament.matchFormat], americano);
    if (!check.ok) throw new UserError(check.error);
    if (!americano && check.summary.winner === null) throw new UserError("В матче должен быть победитель.");

    await db.transaction(async (tx) => {
      await tx
        .update(matches)
        .set({
          sets,
          gamesA: check.summary.gamesA,
          gamesB: check.summary.gamesB,
          winner: check.summary.winner,
          status: "completed",
          updatedAt: now(),
        })
        .where(eq(matches.id, matchId));
      if (hasBracket(tournament.format)) await syncBracket(tx, match.divisionId);
    });
    return undefined;
  });
}

/** Победа без игры (неявка соперника) — для всех форматов, кроме американо. */
export async function saveWalkover(matchId: number, winner: "A" | "B") {
  return guardedAction(async () => {
    const { db, match, tournament } = await loadMatch(matchId);
    await assertCanScore(tournament);
    if (tournament.format === "americano") throw new UserError("В американо победы без игры не засчитываются.");
    if (match.a1 === null || match.b1 === null) throw new UserError("Участники этого матча ещё не определены.");
    if (winner !== "A" && winner !== "B") throw new UserError("Выберите победителя");
    await db.transaction(async (tx) => {
      await tx
        .update(matches)
        .set({ sets: null, gamesA: 0, gamesB: 0, winner, status: "walkover", updatedAt: now() })
        .where(eq(matches.id, matchId));
      if (hasBracket(tournament.format)) await syncBracket(tx, match.divisionId);
    });
    return undefined;
  });
}

export async function clearScore(matchId: number) {
  return guardedAction(async () => {
    const { db, match, tournament } = await loadMatch(matchId);
    await assertCanScore(tournament);
    if (match.status === "bye") return undefined;
    await db.transaction(async (tx) => {
      await tx
        .update(matches)
        .set({ sets: null, gamesA: null, gamesB: null, winner: null, status: "scheduled", updatedAt: now() })
        .where(eq(matches.id, matchId));
      if (hasBracket(tournament.format)) await syncBracket(tx, match.divisionId);
    });
    return undefined;
  });
}

/** Убрать несыгранный матч из расписания (например, если игрок получил травму). */
export async function cancelMatch(matchId: number) {
  return adminAction(async () => {
    const { db, match, tournament } = await loadMatch(matchId);
    if (match.bracket !== null) throw new UserError("Матч сетки удалить нельзя.");
    if (match.status !== "scheduled") throw new UserError("Сначала сбросьте результат матча.");
    await db.transaction(async (tx) => {
      await tx.delete(matches).where(eq(matches.id, matchId));
      // Без этого матча группа могла оказаться доигранной — тогда определяются вышедшие в плей-офф.
      if (hasBracket(tournament.format)) await syncBracket(tx, match.divisionId);
    });
    return undefined;
  });
}

/** Американо: заменить игрока несыгранного матча на того, кто отдыхает в этом раунде. */
export async function substitutePlayer(matchId: number, outId: number, inId: number) {
  return adminAction(async () => {
    const { db, match, tournament } = await loadMatch(matchId);
    if (tournament.format !== "americano") throw new UserError("Замена игрока есть только в американо.");
    if (tournament.status === "completed") {
      throw new UserError("Турнир завершён. Чтобы заменить игрока, сначала верните турнир в работу.");
    }
    if (!Number.isInteger(outId) || !Number.isInteger(inId)) throw new UserError("Выберите, кого и на кого заменить");
    if (![match.a1, match.a2, match.b1, match.b2].includes(outId)) {
      throw new UserError("Этот игрок не играет в этом матче — обновите страницу.");
    }
    await db.transaction(async (tx) => {
      await substituteAmericano(tx, match.divisionId, match.round, outId, inId);
    });
    return undefined;
  });
}
