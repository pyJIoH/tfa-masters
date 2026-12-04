/**
 * Создаёт в базе первый турнир клуба — «Декабрьский Кубок» (если его ещё нет).
 * Запуск: npm run db:seed
 */
import { eq } from "drizzle-orm";
import { closeDb, databaseUrl, getDb } from "@/db/client";
import { divisions, tournaments } from "@/db/schema";

export const DECEMBER_CUP = {
  name: "Декабрьский Кубок",
  date: "2026-12-12",
  startTime: "10:00",
  gatherTime: "09:45",
  location: "NMAC Tennis Courts (бывший Тинг)",
  description: [
    "Играем около 3–4 часов. Бронируем 4 корта: одновременно идут по 2 матча на каждом уровне.",
    "Формат «Американо»: пары со сменой партнёров, личный зачёт. Играем все вместе, очки у каждого личные.",
    "В каждом уровне два кубка: мужской и женский — награждаем лучшего среди мужчин и лучшую среди женщин.",
  ].join("\n\n"),
  format: "americano",
  discipline: "doubles",
  matchFormat: "short4",
  noAd: true,
  awards: "by_gender",
  thirdPlace: false,
  openScoring: true,
} as const;

export const DECEMBER_CUP_DIVISIONS = [
  { name: "2.5–3.0", color: "green", ntrpMin: 2.5, ntrpMax: 3.0, courts: ["1", "2"], sortOrder: 0 },
  { name: "3.5–4.0", color: "yellow", ntrpMin: 3.5, ntrpMax: 4.0, courts: ["3", "4"], sortOrder: 1 },
] as const;

async function main() {
  const db = await getDb();
  const [existing] = await db.select().from(tournaments).where(eq(tournaments.name, DECEMBER_CUP.name));
  if (existing) {
    console.log(`«${DECEMBER_CUP.name}» уже есть в базе (${databaseUrl()}) — ничего не меняю.`);
    return;
  }
  const [created] = await db.insert(tournaments).values(DECEMBER_CUP).returning({ id: tournaments.id });
  await db.insert(divisions).values(
    DECEMBER_CUP_DIVISIONS.map((d) => ({ ...d, courts: [...d.courts], tournamentId: created.id })),
  );
  console.log(`Готово: турнир «${DECEMBER_CUP.name}» создан в ${databaseUrl()}.`);
}

// Запускаем только при прямом вызове (а не когда файл импортирует демо-скрипт).
if (process.argv[1]?.endsWith("seed.ts")) {
  main()
    .catch((error) => {
      console.error(error);
      process.exitCode = 1;
    })
    .finally(closeDb);
}
