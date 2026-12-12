import { DIVISION_COLORS, type AwardMode, type DivisionColor, type MatchFormatKey } from "@/db/schema";
import type { TournamentView } from "./club";
import { kindOf } from "./labels";

/** Черновик турнира — то, что редактируется в форме. */

export type DivisionDraft = {
  key: string;
  id?: number;
  name: string;
  color: DivisionColor;
  ntrpMin: number | null;
  ntrpMax: number | null;
  /** Корты через запятую. */
  courts: string;
  /** Сколько участников уже в категории — чтобы предупредить при удалении. */
  participants: number;
};

export type TournamentDraft = {
  id?: number;
  name: string;
  date: string;
  startTime: string;
  gatherTime: string;
  location: string;
  description: string;
  kind: string;
  matchFormat: MatchFormatKey;
  noAd: boolean;
  awards: AwardMode;
  thirdPlace: boolean;
  consolation: boolean;
  openScoring: boolean;
  divisions: DivisionDraft[];
};

export function newDivisionDraft(index: number, key: string): DivisionDraft {
  return {
    key,
    name: index === 0 ? "Основная" : `Категория ${index + 1}`,
    color: DIVISION_COLORS[index % DIVISION_COLORS.length],
    ntrpMin: null,
    ntrpMax: null,
    courts: "1, 2",
    participants: 0,
  };
}

export function newTournamentDraft(date: string): TournamentDraft {
  return {
    name: "",
    date,
    startTime: "10:00",
    gatherTime: "",
    location: "",
    description: "",
    kind: "americano",
    matchFormat: "short4",
    noAd: true,
    awards: "overall",
    thirdPlace: false,
    consolation: false,
    // Счёт по умолчанию вносит только организатор; разрешить участникам можно в настройках турнира.
    openScoring: false,
    divisions: [newDivisionDraft(0, "d0")],
  };
}

export function draftFromView(view: TournamentView): TournamentDraft {
  const t = view.tournament;
  return {
    id: t.id,
    name: t.name,
    date: t.date,
    startTime: t.startTime ?? "",
    gatherTime: t.gatherTime ?? "",
    location: t.location,
    description: t.description,
    kind: kindOf(t).key,
    matchFormat: t.matchFormat,
    noAd: t.noAd,
    awards: t.awards,
    thirdPlace: t.thirdPlace,
    consolation: t.consolation,
    openScoring: t.openScoring,
    divisions: view.divisions.map((d) => ({
      key: `d${d.division.id}`,
      id: d.division.id,
      name: d.division.name,
      color: d.division.color,
      ntrpMin: d.division.ntrpMin,
      ntrpMax: d.division.ntrpMax,
      courts: d.division.courts.join(", "),
      participants: d.entries.length,
    })),
  };
}
