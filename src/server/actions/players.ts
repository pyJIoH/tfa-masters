"use server";

import { eq, or } from "drizzle-orm";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getDb } from "@/db/client";
import { byes, entries, GENDERS, matches, playerPhotos, players } from "@/db/schema";
import { isAdmin } from "../auth";
import { adminAction, refreshEverything, UserError } from "../result";

export type PlayerFormState = { error?: string };

const playerSchema = z.object({
  firstName: z.string().trim().min(1, "Укажите имя").max(40, "Слишком длинное имя"),
  lastName: z.string().trim().max(40, "Слишком длинная фамилия"),
  gender: z.enum(GENDERS, "Укажите пол"),
  ntrp: z.coerce.number("Укажите уровень").min(1, "Укажите уровень").max(7, "Укажите уровень"),
  hand: z.enum(["R", "L"]).nullable(),
  backhand: z.enum(["one", "two"]).nullable(),
  telegram: z.string().trim().max(60).nullable(),
  joinedYear: z.coerce.number().int().min(1950, "Проверьте год").max(2100, "Проверьте год").nullable(),
  bio: z.string().trim().max(600, "Слишком длинный текст").nullable(),
});

const text = (form: FormData, key: string): string | null => {
  const value = form.get(key);
  return typeof value === "string" && value.trim() !== "" ? value.trim() : null;
};

const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"];
const PHOTO_MAX_BYTES = 900_000;

export async function savePlayer(_prev: PlayerFormState, form: FormData): Promise<PlayerFormState> {
  if (!(await isAdmin())) return { error: "Редактировать игроков может только организатор." };

  const parsed = playerSchema.safeParse({
    firstName: text(form, "firstName") ?? "",
    lastName: text(form, "lastName") ?? "",
    gender: text(form, "gender"),
    ntrp: text(form, "ntrp"),
    hand: text(form, "hand"),
    backhand: text(form, "backhand"),
    telegram: text(form, "telegram")?.replace(/^@/, "") ?? null,
    joinedYear: text(form, "joinedYear"),
    bio: text(form, "bio"),
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Проверьте данные" };

  const photo = form.get("photo");
  const hasPhoto = photo instanceof File && photo.size > 0;
  if (hasPhoto) {
    if (!PHOTO_TYPES.includes(photo.type)) return { error: "Фото должно быть в формате JPEG, PNG или WebP." };
    if (photo.size > PHOTO_MAX_BYTES) return { error: "Фото слишком большое — попробуйте другое." };
  }
  const removePhoto = form.get("removePhoto") === "1";

  const db = await getDb();
  const idRaw = text(form, "id");
  let id = idRaw ? Number(idRaw) : null;

  if (id) {
    const [existing] = await db.select({ id: players.id }).from(players).where(eq(players.id, id));
    if (!existing) return { error: "Игрок не найден." };
    await db.update(players).set(parsed.data).where(eq(players.id, id));
  } else {
    const [created] = await db.insert(players).values(parsed.data).returning({ id: players.id });
    id = created.id;
  }

  if (hasPhoto) {
    const data = Buffer.from(await photo.arrayBuffer());
    await db
      .insert(playerPhotos)
      .values({ playerId: id, mime: photo.type, data })
      .onConflictDoUpdate({ target: playerPhotos.playerId, set: { mime: photo.type, data } });
    await db
      .update(players)
      .set({ photoVersion: Math.floor(Date.now() / 1000) })
      .where(eq(players.id, id));
  } else if (removePhoto) {
    await db.delete(playerPhotos).where(eq(playerPhotos.playerId, id));
    await db.update(players).set({ photoVersion: 0 }).where(eq(players.id, id));
  }

  refreshEverything();
  redirect(`/players/${id}`);
}

/** Быстрое добавление игрока прямо из списка участников турнира. */
export async function quickCreatePlayer(input: { firstName: string; lastName: string; gender: string; ntrp: number }) {
  return adminAction(async () => {
    const parsed = playerSchema
      .pick({ firstName: true, lastName: true, gender: true, ntrp: true })
      .safeParse(input);
    if (!parsed.success) throw new UserError(parsed.error.issues[0]?.message ?? "Проверьте данные");
    const db = await getDb();
    const [created] = await db.insert(players).values(parsed.data).returning({ id: players.id });
    return created.id;
  });
}

export async function setPlayerArchived(playerId: number, archived: boolean) {
  return adminAction(async () => {
    const db = await getDb();
    await db.update(players).set({ archived }).where(eq(players.id, playerId));
    return undefined;
  });
}

export async function deletePlayer(playerId: number) {
  return adminAction(async () => {
    const db = await getDb();
    const [entry] = await db
      .select({ id: entries.id })
      .from(entries)
      .where(or(eq(entries.player1Id, playerId), eq(entries.player2Id, playerId)))
      .limit(1);
    const [match] = await db
      .select({ id: matches.id })
      .from(matches)
      .where(
        or(eq(matches.a1, playerId), eq(matches.a2, playerId), eq(matches.b1, playerId), eq(matches.b2, playerId)),
      )
      .limit(1);
    const [bye] = await db.select({ id: byes.id }).from(byes).where(eq(byes.playerId, playerId)).limit(1);
    if (entry || match || bye) {
      throw new UserError(
        "Игрок участвовал в турнирах, поэтому удалить его нельзя — иначе пропадут результаты. Отправьте его в архив.",
      );
    }
    await db.delete(players).where(eq(players.id, playerId));
    return undefined;
  });
}
