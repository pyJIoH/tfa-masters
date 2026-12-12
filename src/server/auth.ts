import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies, headers } from "next/headers";
import type { Tournament } from "@/db/schema";

/**
 * Режим организатора.
 *
 * Пока сайт работает только на вашем компьютере, пароль не нужен: если переменная
 * ADMIN_PASSWORD не задана, редактировать может любой, кто открыл сайт.
 * Перед тем как открывать сайт другим людям, задайте ADMIN_PASSWORD в файле .env.local —
 * тогда изменения будут доступны только после входа.
 * На хостинге (Vercel) сайт открыт всему интернету, поэтому там без пароля менять ничего нельзя.
 */

const COOKIE = "tfa_admin";
const MAX_AGE = 60 * 60 * 24 * 90;

/** Сайт работает на хостинге, а не на компьютере организатора. */
function hosted(): boolean {
  return Boolean(process.env.VERCEL);
}

function password(): string | undefined {
  const value = process.env.ADMIN_PASSWORD?.trim();
  return value ? value : undefined;
}

function sessionToken(secret: string): string {
  return createHmac("sha256", secret).update("tfa-admin-session-v1").digest("hex");
}

function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

export type Access = {
  /** Может всё: игроки, турниры, расписание. */
  admin: boolean;
  /** Задан ли пароль организатора. */
  passwordSet: boolean;
};

export async function getAccess(): Promise<Access> {
  const store = await cookies();
  const secret = password();
  if (!secret) return hosted() ? { admin: false, passwordSet: true } : { admin: true, passwordSet: false };
  const value = store.get(COOKIE)?.value;
  return { admin: Boolean(value) && safeEqual(value!, sessionToken(secret)), passwordSet: true };
}

export async function isAdmin(): Promise<boolean> {
  return (await getAccess()).admin;
}

/** Вносить счёт может организатор, а пока турнир идёт — и участники (если это разрешено). */
export function canScore(access: Access, tournament: Pick<Tournament, "status" | "openScoring">): boolean {
  if (tournament.status !== "live") return false;
  return access.admin || tournament.openScoring;
}

export async function signIn(candidate: string): Promise<boolean> {
  const secret = password();
  if (!secret) return !hosted();
  if (!safeEqual(candidate, secret)) return false;
  const proto = (await headers()).get("x-forwarded-proto");
  (await cookies()).set(COOKIE, sessionToken(secret), {
    httpOnly: true,
    sameSite: "lax",
    // В локальной сети сайт открывается по http — «secure» там не сработал бы.
    secure: proto === "https",
    maxAge: MAX_AGE,
    path: "/",
  });
  return true;
}

export async function signOut(): Promise<void> {
  (await cookies()).delete(COOKIE);
}
