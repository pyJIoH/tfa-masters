import { mkdirSync } from "node:fs";
import path from "node:path";
import { createClient, type Client } from "@libsql/client";
import { drizzle, type LibSQLDatabase } from "drizzle-orm/libsql";
import { migrate } from "drizzle-orm/libsql/migrator";
import * as schema from "./schema";

export type Db = LibSQLDatabase<typeof schema>;

/**
 * База — один файл SQLite (по умолчанию data/tfa.db).
 * Чтобы переехать на хостинг, достаточно указать в DATABASE_URL адрес Turso/libSQL.
 */
export function databaseUrl(): string {
  return process.env.DATABASE_URL ?? "file:./data/tfa.db";
}

type Holder = { client: Client; db: Db; ready: Promise<void> };

const globalForDb = globalThis as unknown as { __tfaDb?: Holder };

function open(): Holder {
  const url = databaseUrl();
  if (url.startsWith("file:")) {
    const file = url.slice("file:".length);
    mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
  }
  const client = createClient({ url, authToken: process.env.DATABASE_AUTH_TOKEN });
  const db = drizzle(client, { schema });
  // Миграции применяются автоматически при первом обращении к базе.
  const ready = migrate(db, { migrationsFolder: path.resolve("drizzle") });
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
