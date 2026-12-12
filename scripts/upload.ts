/**
 * Переносит локальную базу в облачную (Turso) — один раз, при переезде на хостинг.
 * Запуск: npm run db:upload [-- путь/к/файлу.db]   (по умолчанию data/tfa.db)
 *
 * Адрес и токен облачной базы берутся из .env.cloud (DATABASE_URL / DATABASE_AUTH_TOKEN
 * или TURSO_DATABASE_URL / TURSO_AUTH_TOKEN). Облачная база должна быть пустой.
 */
import { existsSync } from "node:fs";
import path from "node:path";
import { createClient } from "@libsql/client";
import { databaseAuthToken, databaseUrl } from "@/db/client";
import { compareSummaries, copyDatabase, summarize } from "@/db/copy";

async function main() {
  const target = databaseUrl();
  if (target.startsWith("file:")) {
    console.error("Не задан адрес облачной базы: добавьте TURSO_DATABASE_URL и TURSO_AUTH_TOKEN в .env.cloud.");
    process.exitCode = 1;
    return;
  }
  const file = path.resolve(process.argv[2] ?? "data/tfa.db");
  if (!existsSync(file)) {
    console.error(`Нет файла ${file}`);
    process.exitCode = 1;
    return;
  }
  const from = createClient({ url: `file:${file}`, intMode: "bigint" });
  const to = createClient({ url: target, authToken: databaseAuthToken(), intMode: "bigint" });
  try {
    console.log(`Переношу ${file} → ${new URL(target).host}`);
    await copyDatabase(from, to);
    const [local, cloud] = [await summarize(from), await summarize(to)];
    const diff = compareSummaries(local, cloud);
    if (diff) throw new Error(`После переноса базы отличаются: ${diff}`);
    for (const s of cloud) console.log(`  ${s.table}: ${s.rows}`);
    console.log("Готово: облачная база совпадает с локальной.");
  } finally {
    from.close();
    to.close();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
