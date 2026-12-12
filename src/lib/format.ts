import type { Player } from "@/db/schema";

export function cn(...parts: (string | false | null | undefined)[]): string {
  return parts.filter(Boolean).join(" ");
}

/** Склонение: plural(5, "игрок", "игрока", "игроков") → «игроков». */
export function plural(n: number, one: string, few: string, many: string): string {
  const abs = Math.abs(n) % 100;
  const last = abs % 10;
  if (abs > 10 && abs < 20) return many;
  if (last === 1) return one;
  if (last >= 2 && last <= 4) return few;
  return many;
}

export function count(n: number, one: string, few: string, many: string): string {
  return `${n} ${plural(n, one, few, many)}`;
}

function parseDate(date: string): Date {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, (m ?? 1) - 1, d ?? 1));
}

const fmt = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("ru-RU", { ...options, timeZone: "UTC" });

/** «суббота, 12 декабря 2026 г.» */
export function formatDateLong(date: string): string {
  return fmt({ weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(parseDate(date));
}

/** «сб, 12 декабря» */
export function formatDateShort(date: string): string {
  return fmt({ weekday: "short", day: "numeric", month: "long" }).format(parseDate(date));
}

/** «12 дек. 2026 г.» */
export function formatDateCompact(date: string): string {
  return fmt({ day: "numeric", month: "short", year: "numeric" }).format(parseDate(date));
}

export function dayOfMonth(date: string): string {
  return String(parseDate(date).getUTCDate());
}

export function monthShort(date: string): string {
  return fmt({ month: "short" }).format(parseDate(date)).replace(".", "");
}

export function weekdayShort(date: string): string {
  return fmt({ weekday: "short" }).format(parseDate(date));
}

/**
 * Сегодняшняя дата в формате YYYY-MM-DD.
 * Часовой пояс — из CLUB_TIME_ZONE (например, America/New_York), иначе пояс компьютера, на котором работает сайт.
 * На хостинге часы сервера идут по UTC, поэтому там CLUB_TIME_ZONE нужно задать: иначе вечером «сегодня» станет завтрашним днём.
 */
export function todayISO(now = new Date(), timeZone = process.env.CLUB_TIME_ZONE || undefined): string {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(now);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

/** Сколько дней от today до date (отрицательное — дата в прошлом). */
export function daysUntil(date: string, today: string): number {
  return Math.round((parseDate(date).getTime() - parseDate(today).getTime()) / 86_400_000);
}

export function relativeDay(date: string, today: string): string {
  const d = daysUntil(date, today);
  if (d === 0) return "сегодня";
  if (d === 1) return "завтра";
  if (d === -1) return "вчера";
  if (d > 1) return `через ${count(d, "день", "дня", "дней")}`;
  return `${count(-d, "день", "дня", "дней")} назад`;
}

export function fullName(p: Pick<Player, "firstName" | "lastName">): string {
  return `${p.firstName} ${p.lastName}`.trim();
}

/** Короткое имя для расписания: «Анна К.» */
export function shortName(p: Pick<Player, "firstName" | "lastName">): string {
  const last = p.lastName.trim();
  return last ? `${p.firstName} ${last[0]}.` : p.firstName;
}

export function initials(p: Pick<Player, "firstName" | "lastName">): string {
  return `${p.firstName.trim()[0] ?? ""}${p.lastName.trim()[0] ?? ""}`.toUpperCase();
}

export function formatNtrp(ntrp: number): string {
  return ntrp.toFixed(1);
}

export function formatSigned(n: number): string {
  if (n > 0) return `+${n}`;
  if (n < 0) return `−${Math.abs(n)}`;
  return "0";
}

export function percent(part: number, total: number): string {
  if (total === 0) return "—";
  return `${Math.round((part / total) * 100)}%`;
}
