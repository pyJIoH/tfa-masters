import type { Bracket, MatchFormatKey, SetScore } from "@/db/schema";
import type { RoundStage } from "@/lib/club";

/** Данные расписания в виде, удобном для отрисовки в браузере. */

export type SideItem = {
  ids: number[];
  /** Короткие имена: «Анна К.» */
  names: string[];
  seed?: number | null;
  /** Кто окажется на этом месте, пока участник не определён: «1-е место группы A». */
  placeholder?: string | null;
};

export type MatchItem = {
  id: number;
  round: number;
  roundName: string;
  court: string | null;
  bracket: Bracket | null;
  /** Буква группы — для матчей группового этапа. */
  group: string | null;
  status: "scheduled" | "completed" | "walkover" | "bye";
  winner: "A" | "B" | null;
  sets: SetScore[] | null;
  a: SideItem;
  b: SideItem;
};

export type RoundItem = {
  key: string;
  stage: RoundStage;
  round: number;
  name: string;
  complete: boolean;
  matches: MatchItem[];
  byes: { id: number; name: string }[];
};

export type BoardProps = {
  rounds: RoundItem[];
  formatKey: MatchFormatKey;
  /** Американо: счёт можно сохранить и недоигранным. */
  americano: boolean;
  canScore: boolean;
  isAdmin: boolean;
  /** Американо: организатор может заменить игрока несыгранного матча на отдыхающего. */
  canSubstitute: boolean;
  /** Турнир идёт прямо сейчас. */
  live: boolean;
  currentRound: number | null;
  /** Почему счёт сейчас внести нельзя (подсказка под расписанием). */
  lockedNote: string | null;
};
