import type {
  AwardMode,
  Discipline,
  DivisionColor,
  Gender,
  Tournament,
  TournamentFormat,
  TournamentStatus,
} from "@/db/schema";
import { MATCH_FORMATS } from "./scoring";

export const CLUB_NAME = "Tennis Friends Association";
export const CLUB_SHORT = "TFA";

export const NTRP_LEVELS = [2.0, 2.5, 3.0, 3.5, 4.0, 4.5, 5.0];

export const GENDER_LABEL: Record<Gender, string> = { M: "Мужчина", F: "Женщина" };

export const STATUS_LABEL: Record<TournamentStatus, string> = {
  upcoming: "Скоро",
  live: "Идёт сейчас",
  completed: "Завершён",
};

export type TournamentKind = {
  key: string;
  format: TournamentFormat;
  discipline: Discipline;
  title: string;
  description: string;
};

/** Типы турниров, из которых выбирает организатор. */
export const TOURNAMENT_KINDS: TournamentKind[] = [
  {
    key: "americano",
    format: "americano",
    discipline: "doubles",
    title: "Американо",
    description: "Пары со сменой партнёров каждый раунд, личный зачёт по выигранным геймам.",
  },
  {
    key: "singles_rr",
    format: "round_robin",
    discipline: "singles",
    title: "Одиночный — круговой",
    description: "Каждый играет с каждым. Побеждает тот, у кого больше побед.",
  },
  {
    key: "singles_ko",
    format: "single_elimination",
    discipline: "singles",
    title: "Одиночный — плей-офф",
    description: "Олимпийская система: проигравший выбывает. Сетка с посевом.",
  },
  {
    key: "singles_groups",
    format: "groups_playoff",
    discipline: "singles",
    title: "Одиночный — группы и плей-офф",
    description: "Сначала группы «каждый с каждым», затем лучшие из групп играют сетку на выбывание.",
  },
  {
    key: "doubles_rr",
    format: "round_robin",
    discipline: "doubles",
    title: "Парный — круговой",
    description: "Постоянные пары, каждая играет с каждой.",
  },
  {
    key: "doubles_ko",
    format: "single_elimination",
    discipline: "doubles",
    title: "Парный — плей-офф",
    description: "Постоянные пары, олимпийская система с сеткой.",
  },
  {
    key: "doubles_groups",
    format: "groups_playoff",
    discipline: "doubles",
    title: "Парный — группы и плей-офф",
    description: "Постоянные пары: групповой этап, затем сетка плей-офф для лучших.",
  },
];

export function kindOf(t: Pick<Tournament, "format" | "discipline">): TournamentKind {
  return (
    TOURNAMENT_KINDS.find((k) => k.format === t.format && (k.format === "americano" || k.discipline === t.discipline)) ??
    TOURNAMENT_KINDS[0]
  );
}

/** Участник — отдельный игрок (а не постоянная пара). */
export function isIndividual(t: Pick<Tournament, "format" | "discipline">): boolean {
  return t.format === "americano" || t.discipline === "singles";
}

/** В турнире есть сетка на выбывание: победитель определяется в финале. */
export function hasBracket(format: TournamentFormat): boolean {
  return format === "single_elimination" || format === "groups_playoff";
}

/** Можно ли разыгрывать отдельные мужской и женский кубки. */
export function supportsGenderAwards(t: Pick<Tournament, "format" | "discipline">): boolean {
  return t.format === "americano" || (t.format === "round_robin" && t.discipline === "singles");
}

export const AWARD_LABEL: Record<AwardMode, string> = {
  overall: "Один победитель в категории",
  by_gender: "Два кубка в категории: мужской и женский",
};

export const DIVISION_COLOR_LABEL: Record<DivisionColor, string> = {
  green: "Зелёный",
  yellow: "Жёлтый",
  blue: "Синий",
  red: "Красный",
  purple: "Фиолетовый",
  orange: "Оранжевый",
};

/** Классы Tailwind для цветной метки категории. */
export const DIVISION_COLOR_CLASS: Record<DivisionColor, { dot: string; soft: string; text: string; ring: string }> = {
  green: {
    dot: "bg-emerald-500",
    soft: "bg-emerald-500/12",
    text: "text-emerald-700 dark:text-emerald-300",
    ring: "ring-emerald-500/40",
  },
  yellow: {
    dot: "bg-amber-400",
    soft: "bg-amber-400/15",
    text: "text-amber-700 dark:text-amber-300",
    ring: "ring-amber-400/50",
  },
  blue: { dot: "bg-sky-500", soft: "bg-sky-500/12", text: "text-sky-700 dark:text-sky-300", ring: "ring-sky-500/40" },
  red: { dot: "bg-rose-500", soft: "bg-rose-500/12", text: "text-rose-700 dark:text-rose-300", ring: "ring-rose-500/40" },
  purple: {
    dot: "bg-violet-500",
    soft: "bg-violet-500/12",
    text: "text-violet-700 dark:text-violet-300",
    ring: "ring-violet-500/40",
  },
  orange: {
    dot: "bg-orange-500",
    soft: "bg-orange-500/12",
    text: "text-orange-700 dark:text-orange-300",
    ring: "ring-orange-500/40",
  },
};

/** Краткое описание правил турнира — простыми словами, для страницы «О турнире». */
export function rulesSummary(t: Tournament): string[] {
  const f = MATCH_FORMATS[t.matchFormat];
  const rules: string[] = [];
  const scoring = t.noAd ? " Играем no-ad: при счёте 40:40 — одно решающее очко." : "";

  if (t.format === "americano") {
    rules.push("Каждый раунд — новый партнёр и новые соперники. Очки у каждого личные.");
    rules.push(`Матч — ${f.label.toLowerCase()}, ${f.hint}.${scoring}`);
    rules.push("Сколько геймов выиграла твоя пара, столько очков тебе в таблицу.");
    rules.push("Если игроков больше, чем мест на кортах, раунд пропускают по очереди.");
    rules.push("Побеждает набравший больше всех очков. При равенстве смотрим разницу геймов, затем число побед.");
  } else if (t.format === "round_robin") {
    rules.push(
      t.discipline === "singles" ? "Каждый играет с каждым." : "Постоянные пары, каждая пара играет с каждой.",
    );
    rules.push(`Матч — ${f.label.toLowerCase()}, ${f.hint}.${scoring}`);
    rules.push("Побеждает тот, у кого больше побед. При равенстве — личная встреча, затем разница сетов и геймов.");
  } else if (t.format === "groups_playoff") {
    rules.push(
      t.discipline === "singles"
        ? "Сначала групповой этап: в своей группе каждый играет с каждым."
        : "Сначала групповой этап: в своей группе каждая пара играет с каждой.",
    );
    rules.push("Места в группе — по числу побед. При равенстве у двоих решает личная встреча, затем разница сетов и геймов.");
    rules.push("Лучшие из каждой группы выходят в плей-офф и играют на выбывание. Соперники по группе разводятся по разным половинам сетки.");
    rules.push(`Матч — ${f.label.toLowerCase()}, ${f.hint}.${scoring}`);
    rules.push(t.thirdPlace ? "Проигравшие в полуфиналах играют матч за третье место." : "Матч за третье место не играется.");
  } else {
    rules.push("Олимпийская система: проигравший выбывает, победитель идёт дальше по сетке.");
    rules.push(`Матч — ${f.label.toLowerCase()}, ${f.hint}.${scoring}`);
    rules.push(t.thirdPlace ? "Проигравшие в полуфиналах играют матч за третье место." : "Матч за третье место не играется.");
    if (t.consolation) {
      rules.push("Проигравшие в первом круге не уезжают домой: они играют утешительную сетку, так что у каждого минимум два матча.");
    }
  }
  if (t.awards === "by_gender" && supportsGenderAwards(t)) {
    rules.push("В каждой категории два кубка: лучшему среди мужчин и лучшей среди женщин.");
  }
  return rules;
}
