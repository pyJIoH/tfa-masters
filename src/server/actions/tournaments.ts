"use server";

import { and, eq, inArray, notInArray, or } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db/client";
import {
  AWARD_MODES,
  DIVISION_COLORS,
  divisions,
  entries,
  MATCH_FORMAT_KEYS,
  matches,
  players,
  tournaments,
  TOURNAMENT_STATUSES,
  type Match,
  type TournamentStatus,
} from "@/db/schema";
import { hasBracket, isIndividual, supportsGenderAwards, TOURNAMENT_KINDS } from "@/lib/labels";
import { mulberry32, randomSeed, shuffle } from "@/lib/rng";
import { MATCH_FORMATS } from "@/lib/scoring";
import { getClub } from "../data";
import { adminAction, UserError } from "../result";
import { buildBracket, buildGroups, buildRoundRobin, clearSchedule, rebuildAmericano, syncBracket } from "../schedule";

const isPlayed = (m: Pick<Match, "status">) => m.status === "completed" || m.status === "walkover";

const time = z
  .string()
  .regex(/^\d{2}:\d{2}$/, "Время укажите в формате ЧЧ:ММ")
  .nullable();

const divisionSchema = z.object({
  id: z.number().int().optional(),
  name: z.string().trim().min(1, "У каждой категории должно быть название").max(40),
  color: z.enum(DIVISION_COLORS),
  ntrpMin: z.number().min(1).max(7).nullable(),
  ntrpMax: z.number().min(1).max(7).nullable(),
  courts: z.array(z.string().trim().min(1).max(12)).min(1, "Укажите хотя бы один корт для каждой категории").max(12),
});

const tournamentSchema = z.object({
  id: z.number().int().optional(),
  name: z.string().trim().min(1, "Укажите название турнира").max(80),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Укажите дату турнира"),
  startTime: time,
  gatherTime: time,
  location: z.string().trim().max(120),
  description: z.string().trim().max(4000),
  kind: z.enum(TOURNAMENT_KINDS.map((k) => k.key) as [string, ...string[]]),
  matchFormat: z.enum(MATCH_FORMAT_KEYS),
  noAd: z.boolean(),
  awards: z.enum(AWARD_MODES),
  thirdPlace: z.boolean(),
  consolation: z.boolean(),
  openScoring: z.boolean(),
  divisions: z.array(divisionSchema).min(1, "Добавьте хотя бы одну категорию").max(8),
});

export type TournamentInput = z.input<typeof tournamentSchema>;

export async function saveTournament(input: TournamentInput) {
  return adminAction(async () => {
    const parsed = tournamentSchema.safeParse(input);
    if (!parsed.success) throw new UserError(parsed.error.issues[0]?.message ?? "Проверьте данные турнира");
    const data = parsed.data;
    const kind = TOURNAMENT_KINDS.find((k) => k.key === data.kind)!;
    if (kind.format === "americano" && MATCH_FORMATS[data.matchFormat].bestOf !== 1) {
      throw new UserError("В американо матч состоит из одного сета — выберите формат из одного сета.");
    }
    const values = {
      name: data.name,
      date: data.date,
      startTime: data.startTime,
      gatherTime: data.gatherTime,
      location: data.location,
      description: data.description,
      format: kind.format,
      discipline: kind.discipline,
      matchFormat: data.matchFormat,
      noAd: data.noAd,
      awards: supportsGenderAwards(kind) ? data.awards : ("overall" as const),
      thirdPlace: hasBracket(kind.format) && data.thirdPlace,
      consolation: kind.format === "single_elimination" && data.consolation,
      openScoring: data.openScoring,
    };

    const db = await getDb();
    return db.transaction(async (tx) => {
      let tournamentId = data.id;
      if (tournamentId) {
        const [current] = await tx.select().from(tournaments).where(eq(tournaments.id, tournamentId));
        if (!current) throw new UserError("Турнир не найден");
        const existing = await tx.select().from(matches).where(eq(matches.tournamentId, tournamentId));
        if (existing.length > 0 && (current.format !== values.format || current.discipline !== values.discipline)) {
          throw new UserError("Тип турнира нельзя менять после жеребьёвки. Сначала сбросьте расписание.");
        }
        if (existing.some(isPlayed) && current.matchFormat !== values.matchFormat) {
          throw new UserError("Формат матча нельзя менять, когда уже есть результаты.");
        }
        if (isIndividual(current) !== isIndividual(values)) {
          const [anyEntry] = await tx.select().from(entries).where(eq(entries.tournamentId, tournamentId)).limit(1);
          if (anyEntry) throw new UserError("Чтобы сменить тип турнира, сначала уберите участников.");
        }
        await tx.update(tournaments).set(values).where(eq(tournaments.id, tournamentId));
      } else {
        const [created] = await tx.insert(tournaments).values(values).returning({ id: tournaments.id });
        tournamentId = created.id;
      }

      const keep = data.divisions.map((d) => d.id).filter((id): id is number => id !== undefined);
      await tx
        .delete(divisions)
        .where(
          keep.length > 0
            ? and(eq(divisions.tournamentId, tournamentId), notInArray(divisions.id, keep))
            : eq(divisions.tournamentId, tournamentId),
        );
      for (const [index, d] of data.divisions.entries()) {
        const row = {
          name: d.name,
          color: d.color,
          ntrpMin: d.ntrpMin,
          ntrpMax: d.ntrpMax,
          courts: d.courts,
          sortOrder: index,
        };
        if (d.id) {
          await tx
            .update(divisions)
            .set(row)
            .where(and(eq(divisions.id, d.id), eq(divisions.tournamentId, tournamentId)));
        } else {
          await tx.insert(divisions).values({ ...row, tournamentId });
        }
      }
      return tournamentId;
    });
  });
}

export async function deleteTournament(tournamentId: number) {
  return adminAction(async () => {
    const db = await getDb();
    await db.delete(tournaments).where(eq(tournaments.id, tournamentId));
    return undefined;
  });
}

export async function setTournamentStatus(tournamentId: number, status: TournamentStatus) {
  return adminAction(async () => {
    if (!TOURNAMENT_STATUSES.includes(status)) throw new UserError("Неизвестный статус");
    const db = await getDb();
    const [tournament] = await db.select().from(tournaments).where(eq(tournaments.id, tournamentId));
    if (!tournament) throw new UserError("Турнир не найден");
    if (status === "live") {
      const [anyMatch] = await db.select().from(matches).where(eq(matches.tournamentId, tournamentId)).limit(1);
      if (!anyMatch) throw new UserError("Сначала проведите жеребьёвку хотя бы в одной категории.");
    }
    await db
      .update(tournaments)
      .set({ status, completedAt: status === "completed" ? new Date().toISOString() : null })
      .where(eq(tournaments.id, tournamentId));
    return undefined;
  });
}

// ---------- Участники ----------

type Loaded = Awaited<ReturnType<typeof loadDivision>>;

async function loadDivision(divisionId: number) {
  const db = await getDb();
  const [division] = await db.select().from(divisions).where(eq(divisions.id, divisionId));
  if (!division) throw new UserError("Категория не найдена");
  const [tournament] = await db.select().from(tournaments).where(eq(tournaments.id, division.tournamentId));
  if (!tournament) throw new UserError("Турнир не найден");
  if (tournament.status === "completed") {
    throw new UserError("Турнир завершён. Чтобы что-то изменить, верните его в работу.");
  }
  const divisionMatches = await db.select().from(matches).where(eq(matches.divisionId, divisionId));
  return { db, division, tournament, divisionMatches };
}

/** После изменения состава: американо досоставляется само, остальные форматы требуют новой жеребьёвки. */
async function afterRosterChange(ctx: Loaded, tx: Parameters<Parameters<Loaded["db"]["transaction"]>[0]>[0]) {
  if (ctx.divisionMatches.length === 0) return;
  if (ctx.tournament.format === "americano") {
    const total = ctx.division.rounds ?? ctx.divisionMatches.reduce((max, m) => Math.max(max, m.round), 0);
    await rebuildAmericano(tx, ctx.division, total);
    return;
  }
  throw new UserError("Расписание уже составлено. Чтобы изменить состав, сначала сбросьте расписание категории.");
}

async function assertFree(ctx: Loaded, playerIds: number[]) {
  if (new Set(playerIds).size !== playerIds.length) throw new UserError("Один и тот же игрок выбран дважды");
  const found = await ctx.db.select({ id: players.id }).from(players).where(inArray(players.id, playerIds));
  if (found.length !== playerIds.length) throw new UserError("Игрок не найден");
  const taken = await ctx.db
    .select()
    .from(entries)
    .where(
      and(
        eq(entries.tournamentId, ctx.tournament.id),
        or(inArray(entries.player1Id, playerIds), inArray(entries.player2Id, playerIds)),
      ),
    );
  if (taken.length > 0) throw new UserError("Кто-то из выбранных игроков уже участвует в этом турнире");
}

export async function addPlayersToDivision(divisionId: number, playerIds: number[]) {
  return adminAction(async () => {
    const ctx = await loadDivision(divisionId);
    if (!isIndividual(ctx.tournament)) throw new UserError("В этом турнире участвуют пары — добавьте пару.");
    if (playerIds.length === 0) return undefined;
    await assertFree(ctx, playerIds);
    await ctx.db.transaction(async (tx) => {
      await tx.insert(entries).values(
        playerIds.map((player1Id) => ({ tournamentId: ctx.tournament.id, divisionId, player1Id })),
      );
      await afterRosterChange(ctx, tx);
    });
    return undefined;
  });
}

export async function addPairToDivision(divisionId: number, player1Id: number, player2Id: number) {
  return adminAction(async () => {
    const ctx = await loadDivision(divisionId);
    if (isIndividual(ctx.tournament)) throw new UserError("В этом турнире участвуют отдельные игроки.");
    await assertFree(ctx, [player1Id, player2Id]);
    await ctx.db.transaction(async (tx) => {
      await tx.insert(entries).values({ tournamentId: ctx.tournament.id, divisionId, player1Id, player2Id });
      await afterRosterChange(ctx, tx);
    });
    return undefined;
  });
}

export async function removeEntry(entryId: number) {
  return adminAction(async () => {
    const db = await getDb();
    const [entry] = await db.select().from(entries).where(eq(entries.id, entryId));
    if (!entry) throw new UserError("Участник не найден");
    const ctx = await loadDivision(entry.divisionId);
    const ids = [entry.player1Id, entry.player2Id].filter((id): id is number => id !== null);
    const hasResults = ctx.divisionMatches.some(
      (m) => isPlayed(m) && [m.a1, m.a2, m.b1, m.b2].some((id) => id !== null && ids.includes(id)),
    );
    if (hasResults) {
      throw new UserError("У участника уже есть сыгранные матчи. Вместо удаления отметьте, что он снялся с турнира.");
    }
    await db.transaction(async (tx) => {
      if (ctx.tournament.format !== "americano" && ctx.divisionMatches.length > 0) {
        throw new UserError("Расписание уже составлено. Чтобы изменить состав, сначала сбросьте расписание категории.");
      }
      await tx.delete(entries).where(eq(entries.id, entryId));
      await afterRosterChange(ctx, tx);
    });
    return undefined;
  });
}

export async function setEntryWithdrawn(entryId: number, withdrawn: boolean) {
  return adminAction(async () => {
    const db = await getDb();
    const [entry] = await db.select().from(entries).where(eq(entries.id, entryId));
    if (!entry) throw new UserError("Участник не найден");
    const ctx = await loadDivision(entry.divisionId);
    await db.transaction(async (tx) => {
      await tx.update(entries).set({ withdrawn }).where(eq(entries.id, entryId));
      if (ctx.tournament.format === "americano") await afterRosterChange(ctx, tx);
      // Снявшийся не выходит из группы — его место в плей-офф занимает следующий.
      else if (ctx.tournament.format === "groups_playoff") await syncBracket(tx, entry.divisionId);
    });
    return undefined;
  });
}

// ---------- Жеребьёвка и расписание ----------

export type ScheduleOptions = {
  /** Американо: сколько всего раундов. */
  rounds?: number;
  /** Плей-офф и группы: посев по рейтингу или случайный. */
  seeding?: "rating" | "random";
  /** Группы + плей-офф: число групп. */
  groups?: number;
  /** Группы + плей-офф: сколько участников выходит из каждой группы. */
  advance?: number;
  /** Удалить уже внесённые результаты и составить всё заново. */
  reset?: boolean;
};

export async function generateSchedule(divisionId: number, options: ScheduleOptions) {
  return adminAction(async () => {
    const ctx = await loadDivision(divisionId);
    const { tournament, division } = ctx;
    const played = ctx.divisionMatches.filter(isPlayed).length;

    if (tournament.format === "americano") {
      const rounds = Math.round(Number(options.rounds));
      if (!Number.isFinite(rounds) || rounds < 1 || rounds > 30) {
        throw new UserError("Число раундов — от 1 до 30");
      }
      await ctx.db.transaction(async (tx) => {
        if (options.reset) await clearSchedule(tx, divisionId);
        await rebuildAmericano(tx, division, rounds);
      });
      return undefined;
    }

    if (played > 0 && !options.reset) {
      throw new UserError("В категории уже есть результаты. Новая жеребьёвка их удалит — подтвердите сброс.");
    }

    if (tournament.format === "round_robin") {
      await ctx.db.transaction(async (tx) => buildRoundRobin(tx, division));
      return undefined;
    }

    const divisionEntries = (await ctx.db.select().from(entries).where(eq(entries.divisionId, divisionId))).filter(
      (e) => !e.withdrawn,
    );
    const byRating = options.seeding !== "random";
    let seeded = shuffle(divisionEntries, mulberry32(randomSeed()));
    if (byRating) {
      const club = await getClub();
      const strength = (e: (typeof divisionEntries)[number]) => {
        const ids = [e.player1Id, e.player2Id].filter((id): id is number => id !== null);
        return ids.reduce((sum, id) => sum + (club.stats.get(id)?.rating ?? 0), 0) / ids.length;
      };
      seeded = seeded.sort((a, b) => strength(b) - strength(a));
    }
    if (tournament.format === "groups_playoff") {
      const groups = Math.round(Number(options.groups));
      const advance = Math.round(Number(options.advance));
      await ctx.db.transaction(async (tx) => buildGroups(tx, tournament, division, seeded, byRating, { groups, advance }));
      return undefined;
    }
    await ctx.db.transaction(async (tx) => buildBracket(tx, tournament, division, seeded, byRating));
    return undefined;
  });
}

export async function resetSchedule(divisionId: number) {
  return adminAction(async () => {
    const ctx = await loadDivision(divisionId);
    await ctx.db.transaction(async (tx) => {
      await clearSchedule(tx, divisionId);
      await tx.update(divisions).set({ rounds: null, groupCount: null, advance: null }).where(eq(divisions.id, divisionId));
    });
    return undefined;
  });
}
