import type { MatchFormatKey, SetScore } from "@/db/schema";

/** Данные расписания в виде, удобном для отрисовки в браузере. */

export type SideItem = {
  ids: number[];
  /** Короткие имена: «Анна К.» */
  names: string[];
  seed?: number | null;
};

export type MatchItem = {
  id: number;
  round: number;
  roundName: string;
  court: string | null;
  bracket: "main" | "third" | null;
  status: "scheduled" | "completed" | "walkover" | "bye";
  winner: "A" | "B" | null;
  sets: SetScore[] | null;
  a: SideItem;
  b: SideItem;
};

export type RoundItem = {
  round: number;
  name: string;
  complete: boolean;
  matches: MatchItem[];
  byes: { id: number; name: string }[];
};

export type BoardProps = {
  rounds: RoundItem[];
  layout: "rounds" | "bracket";
  formatKey: MatchFormatKey;
  /** Американо: счёт можно сохранить и недоигранным. */
  americano: boolean;
  canScore: boolean;
  isAdmin: boolean;
  /** Турнир идёт прямо сейчас. */
  live: boolean;
  currentRound: number | null;
  /** Игроки категории — для выбора «мои матчи». */
  people: { id: number; name: string }[];
  /** Почему счёт сейчас внести нельзя (подсказка под расписанием). */
  lockedNote: string | null;
};
