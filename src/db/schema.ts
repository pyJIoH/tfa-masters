import { sql } from "drizzle-orm";
import { blob, index, integer, real, sqliteTable, text } from "drizzle-orm/sqlite-core";

/** Счёт одного сета: [геймы стороны A, геймы стороны B]. */
export type SetScore = [number, number];

export const GENDERS = ["M", "F"] as const;
export const FORMATS = ["americano", "round_robin", "single_elimination", "groups_playoff"] as const;
export const DISCIPLINES = ["singles", "doubles"] as const;
export const MATCH_FORMAT_KEYS = ["short4", "set6", "pro8", "bo3_mtb", "bo3"] as const;
export const AWARD_MODES = ["overall", "by_gender"] as const;
export const TOURNAMENT_STATUSES = ["upcoming", "live", "completed"] as const;
export const MATCH_STATUSES = ["scheduled", "completed", "walkover", "bye"] as const;
/** Сетки плей-офф: основная, матч за третье место, утешительная (для проигравших в первом круге). */
export const BRACKETS = ["main", "third", "consolation"] as const;
export const DIVISION_COLORS = ["green", "yellow", "blue", "red", "purple", "orange"] as const;

export const players = sqliteTable("players", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  firstName: text("first_name").notNull(),
  lastName: text("last_name").notNull().default(""),
  gender: text("gender", { enum: GENDERS }).notNull(),
  /** Уровень по шкале NTRP: 2.0, 2.5, 3.0 … */
  ntrp: real("ntrp").notNull(),
  hand: text("hand", { enum: ["R", "L"] }),
  backhand: text("backhand", { enum: ["one", "two"] }),
  telegram: text("telegram"),
  joinedYear: integer("joined_year"),
  bio: text("bio"),
  /** 0 — фото нет; растёт при каждой замене фото (сброс кэша браузера). */
  photoVersion: integer("photo_version").notNull().default(0),
  archived: integer("archived", { mode: "boolean" }).notNull().default(false),
  createdAt: text("created_at")
    .notNull()
    .default(sql`(datetime('now'))`),
});

export const playerPhotos = sqliteTable("player_photos", {
  playerId: integer("player_id")
    .primaryKey()
    .references(() => players.id, { onDelete: "cascade" }),
  mime: text("mime").notNull(),
  data: blob("data", { mode: "buffer" }).notNull(),
});

export const tournaments = sqliteTable("tournaments", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  /** Дата в формате YYYY-MM-DD (местное время, без часового пояса). */
  date: text("date").notNull(),
  startTime: text("start_time"),
  gatherTime: text("gather_time"),
  location: text("location").notNull().default(""),
  description: text("description").notNull().default(""),
  format: text("format", { enum: FORMATS }).notNull(),
  discipline: text("discipline", { enum: DISCIPLINES }).notNull(),
  matchFormat: text("match_format", { enum: MATCH_FORMAT_KEYS }).notNull(),
  noAd: integer("no_ad", { mode: "boolean" }).notNull().default(false),
  awards: text("awards", { enum: AWARD_MODES }).notNull().default("overall"),
  thirdPlace: integer("third_place", { mode: "boolean" }).notNull().default(false),
  /** Плей-офф: проигравшие в первом круге играют утешительную сетку. */
  consolation: integer("consolation", { mode: "boolean" }).notNull().default(false),
  /** Разрешить вносить счёт всем посетителям, пока турнир идёт. */
  openScoring: integer("open_scoring", { mode: "boolean" }).notNull().default(true),
  status: text("status", { enum: TOURNAMENT_STATUSES }).notNull().default("upcoming"),
  completedAt: text("completed_at"),
  createdAt: text("created_at")
    .notNull()
    .default(sql`(datetime('now'))`),
});

/** Категория (уровень) внутри турнира — со своим расписанием и своей таблицей. */
export const divisions = sqliteTable(
  "divisions",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    tournamentId: integer("tournament_id")
      .notNull()
      .references(() => tournaments.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    color: text("color", { enum: DIVISION_COLORS }).notNull().default("green"),
    ntrpMin: real("ntrp_min"),
    ntrpMax: real("ntrp_max"),
    /** Названия кортов, на которых играет категория. */
    courts: text("courts", { mode: "json" }).$type<string[]>().notNull().default([]),
    /** Запланированное число раундов (для американо). */
    rounds: integer("rounds"),
    /** Группы + плей-офф: на сколько групп разбита категория. */
    groupCount: integer("group_count"),
    /** Группы + плей-офф: сколько участников выходит из каждой группы. */
    advance: integer("advance"),
    sortOrder: integer("sort_order").notNull().default(0),
  },
  (t) => [index("divisions_tournament_idx").on(t.tournamentId)],
);

/** Участник категории: игрок (одиночка, американо) или постоянная пара. */
export const entries = sqliteTable(
  "entries",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    tournamentId: integer("tournament_id")
      .notNull()
      .references(() => tournaments.id, { onDelete: "cascade" }),
    divisionId: integer("division_id")
      .notNull()
      .references(() => divisions.id, { onDelete: "cascade" }),
    player1Id: integer("player1_id")
      .notNull()
      .references(() => players.id),
    player2Id: integer("player2_id").references(() => players.id),
    seed: integer("seed"),
    /** Номер группы с 0 (группы + плей-офф); до жеребьёвки — пусто. */
    groupNo: integer("group_no"),
    withdrawn: integer("withdrawn", { mode: "boolean" }).notNull().default(false),
    createdAt: text("created_at")
      .notNull()
      .default(sql`(datetime('now'))`),
  },
  (t) => [index("entries_division_idx").on(t.divisionId), index("entries_tournament_idx").on(t.tournamentId)],
);

export const matches = sqliteTable(
  "matches",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    tournamentId: integer("tournament_id")
      .notNull()
      .references(() => tournaments.id, { onDelete: "cascade" }),
    divisionId: integer("division_id")
      .notNull()
      .references(() => divisions.id, { onDelete: "cascade" }),
    /** Номер раунда с 1 (в плей-офф — круг сетки). */
    round: integer("round").notNull(),
    /** Порядок внутри раунда с 0 (в плей-офф — позиция в сетке). */
    position: integer("position").notNull(),
    court: text("court"),
    /** Матч сетки плей-офф; пусто — матч раунда, тура или группы. */
    bracket: text("bracket", { enum: BRACKETS }),
    /** Группа, в которой играется матч группового этапа (с 0). */
    groupNo: integer("group_no"),
    a1: integer("a1").references(() => players.id),
    a2: integer("a2").references(() => players.id),
    b1: integer("b1").references(() => players.id),
    b2: integer("b2").references(() => players.id),
    entryA: integer("entry_a").references(() => entries.id, { onDelete: "set null" }),
    entryB: integer("entry_b").references(() => entries.id, { onDelete: "set null" }),
    sets: text("sets", { mode: "json" }).$type<SetScore[]>(),
    gamesA: integer("games_a"),
    gamesB: integer("games_b"),
    winner: text("winner", { enum: ["A", "B"] }),
    status: text("status", { enum: MATCH_STATUSES }).notNull().default("scheduled"),
    updatedAt: text("updated_at"),
  },
  (t) => [index("matches_division_idx").on(t.divisionId, t.round), index("matches_tournament_idx").on(t.tournamentId)],
);

/** Кто пропускает раунд (американо). */
export const byes = sqliteTable(
  "byes",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    tournamentId: integer("tournament_id")
      .notNull()
      .references(() => tournaments.id, { onDelete: "cascade" }),
    divisionId: integer("division_id")
      .notNull()
      .references(() => divisions.id, { onDelete: "cascade" }),
    round: integer("round").notNull(),
    playerId: integer("player_id")
      .notNull()
      .references(() => players.id),
  },
  (t) => [index("byes_division_idx").on(t.divisionId, t.round)],
);

export type Player = typeof players.$inferSelect;
export type Tournament = typeof tournaments.$inferSelect;
export type Division = typeof divisions.$inferSelect;
export type Entry = typeof entries.$inferSelect;
export type Match = typeof matches.$inferSelect;
export type Bye = typeof byes.$inferSelect;

export type Gender = (typeof GENDERS)[number];
export type TournamentFormat = (typeof FORMATS)[number];
export type Discipline = (typeof DISCIPLINES)[number];
export type MatchFormatKey = (typeof MATCH_FORMAT_KEYS)[number];
export type AwardMode = (typeof AWARD_MODES)[number];
export type TournamentStatus = (typeof TOURNAMENT_STATUSES)[number];
export type Bracket = (typeof BRACKETS)[number];
export type DivisionColor = (typeof DIVISION_COLORS)[number];
