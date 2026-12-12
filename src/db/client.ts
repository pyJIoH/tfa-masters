import { mkdirSync } from "node:fs";
import path from "node:path";
import { createClient, type Client } from "@libsql/client";
import { drizzle, type LibSQLDatabase } from "drizzle-orm/libsql";
import { migrate } from "drizzle-orm/libsql/migrator";
import * as schema from "./schema";

export type Db = LibSQLDatabase<typeof schema>;

/**
 * База — один файл SQLite (по умолчанию data/tfa.db).
 * На хостинге — Turso: адрес в DATABASE_URL и токен в DATABASE_AUTH_TOKEN.
 * Подходят и имена TURSO_DATABASE_URL / TURSO_AUTH_TOKEN, которые задаёт интеграция Turso в Vercel.
 */
export function databaseUrl(): string {
  return process.env.DATABASE_URL || process.env.TURSO_DATABASE_URL || "file:./data/tfa.db";
}

export function databaseAuthToken(): string | undefined {
  return process.env.DATABASE_AUTH_TOKEN || process.env.TURSO_AUTH_TOKEN || undefined;
}

type Holder = { client: Client; db: Db; ready: Promise<void> };

const globalForDb = globalThis as unknown as { __tfaDb?: Holder };

function open(): Holder {
  const url = databaseUrl();
  if (url.startsWith("file:")) {
    const file = url.slice("file:".length);
    mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
  }
  const client = createClient({ url, authToken: databaseAuthToken() });
  const db = drizzle(client, { schema });
  // Миграции применяются автоматически при первом обращении к базе.
  // Папка drizzle попадает в сборку для хостинга через outputFileTracingIncludes в next.config.ts.
  const ready = migrate(db, { migrationsFolder: path.join(process.cwd(), "drizzle") });
  return { client, db, ready };
}

export async function getDb(): Promise<Db> {
  const holder = (globalForDb.__tfaDb ??= open());
  await holder.ready;
  return holder.db;
}

export function closeDb() {
  globalForDb.__tfaDb?.client.close();
  globalForDb.__tfaDb = undefined;
}
