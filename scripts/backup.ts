/**
 * Резервная копия базы: один файл в data/backups с датой и временем в имени.
 * Запуск: npm run db:backup
 */
import { mkdirSync, statSync } from "node:fs";
import path from "node:path";
import { createClient } from "@libsql/client";
import { databaseUrl } from "@/db/client";

async function main() {
  const url = databaseUrl();
  if (!url.startsWith("file:")) {
    console.error("Резервная копия этим способом делается только для локального файла базы.");
    process.exitCode = 1;
    return;
  }
  const dir = path.resolve("data/backups");
  mkdirSync(dir, { recursive: true });
  // Время в имени файла — местное, чтобы копию было легко найти.
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  const stamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}_${pad(now.getHours())}-${pad(now.getMinutes())}-${pad(now.getSeconds())}`;
  const target = path.join(dir, `tfa-${stamp}.db`);
  const client = createClient({ url });
  // VACUUM INTO делает целостный снимок, даже если сайт в это время работает.
  await client.execute({ sql: "VACUUM INTO ?", args: [target] });
  client.close();
  console.log(`Копия сохранена: ${target} (${Math.round(statSync(target).size / 1024)} КБ)`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
