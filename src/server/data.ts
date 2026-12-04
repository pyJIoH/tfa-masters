import { cache } from "react";
import { io } from "next/cache";
import { getDb } from "@/db/client";
import { byes, divisions, entries, matches, players, tournaments } from "@/db/schema";
import { buildClub, type Club } from "@/lib/club";

/**
 * Загружает всю базу и строит модель клуба. Вызов кэшируется в пределах одного запроса,
 * поэтому разные части страницы могут спокойно звать getClub() по отдельности.
 */
export const getClub = cache(async (): Promise<Club> => {
  // Данные меняются в любой момент (счёт вносят прямо на корте),
  // поэтому страница всегда читает базу в момент запроса, а не при сборке.
  await io();
  const db = await getDb();
  const [playerRows, tournamentRows, divisionRows, entryRows, matchRows, byeRows] = await Promise.all([
    db.select().from(players),
    db.select().from(tournaments),
    db.select().from(divisions),
    db.select().from(entries),
    db.select().from(matches),
    db.select().from(byes),
  ]);
  return buildClub({
    players: playerRows.sort(
      (a, b) => a.lastName.localeCompare(b.lastName, "ru") || a.firstName.localeCompare(b.firstName, "ru"),
    ),
    tournaments: tournamentRows,
    divisions: divisionRows,
    entries: entryRows,
    matches: matchRows,
    byes: byeRows,
  });
});
