/**
 * Резервная копия базы: один файл в data/backups с датой и временем в имени.
 * Запуск: npm run db:backup        — локальная база (data/tfa.db)
 *         npm run db:backup:cloud  — облачная база сайта (адрес и токен из .env.cloud)
 */
import { mkdirSync, statSync } from "node:fs";
import path from "node:path";
import { createClient } from "@libsql/client";
import { databaseAuthToken, databaseUrl } from "@/db/client";
import { compareSummaries, copyDatabase, summarize } from "@/db/copy";

async function main() {
  const url = databaseUrl();
  const local = url.startsWith("file:");
  const dir = path.resolve("data/backups");
  mkdirSync(dir, { recursive: true });
  // Время в имени файла — местное, чтобы копию было легко найти.
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  const stamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}_${pad(now.getHours())}-${pad(now.getMinutes())}-${pad(now.getSeconds())}`;
  const target = path.join(dir, `tfa-${local ? "" : "cloud-"}${stamp}.db`);
  const client = createClient({ url, authToken: databaseAuthToken(), intMode: "bigint" });
  try {
    if (local) {
      // VACUUM INTO делает целостный снимок, даже если сайт в это время работает.
      await client.execute({ sql: "VACUUM INTO ?", args: [target] });
    } else {
      const copy = createClient({ url: `file:${target}`, intMode: "bigint" });
      try {
        await copyDatabase(client, copy);
        const diff = compareSummaries(await summarize(client), await summarize(copy));
        if (diff) throw new Error(`Копия не совпала с облачной базой: ${diff}`);
      } finally {
        copy.close();
      }
    }
  } finally {
    client.close();
  }
  console.log(`Копия сохранена: ${target} (${Math.round(statSync(target).size / 1024)} КБ)`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
