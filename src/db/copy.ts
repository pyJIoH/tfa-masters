import { createHash } from "node:crypto";
import type { Client, InStatement, Row } from "@libsql/client";

/**
 * Перенос базы целиком: таблицы, индексы и все строки (вместе с фото и журналом миграций).
 * Нужен, чтобы залить локальную базу в Turso (scripts/upload.ts) и чтобы снять копию облачной базы (scripts/backup.ts).
 * Клиенты лучше открывать с intMode: "bigint", чтобы большие числа не теряли точность.
 */

/** Служебные таблицы SQLite и Turso — их не переносим. */
const isInternal = (name: string) => /^(sqlite_|libsql_|_litestream|_cf_)/.test(name);

type SchemaObject = { type: string; name: string; sql: string };

async function schemaObjects(db: Client): Promise<SchemaObject[]> {
  const rs = await db.execute("SELECT type, name, sql FROM sqlite_master WHERE sql IS NOT NULL ORDER BY rowid");
  return rs.rows
    .map((r) => ({ type: String(r.type), name: String(r.name), sql: String(r.sql) }))
    .filter((o) => !isInternal(o.name));
}

const quote = (name: string) => `"${name.replace(/"/g, '""')}"`;

/** Таблицы базы без служебных. Пустой список — база новая. */
export async function userTables(db: Client): Promise<string[]> {
  return (await schemaObjects(db)).filter((o) => o.type === "table").map((o) => o.name);
}

/** Копирует всё из `from` в пустую базу `to` одной транзакцией: либо переносится всё, либо ничего. */
export async function copyDatabase(from: Client, to: Client): Promise<void> {
  const existing = await userTables(to);
  if (existing.length > 0) {
    throw new Error(`В базе назначения уже есть таблицы (${existing.join(", ")}). Переносить можно только в пустую базу.`);
  }
  const objects = await schemaObjects(from);
  // Сначала таблицы, потом данные, потом индексы, триггеры и представления — так быстрее и триггеры не срабатывают на копировании.
  const statements: InStatement[] = ["PRAGMA defer_foreign_keys = ON"];
  for (const o of objects) if (o.type === "table") statements.push(o.sql);
  for (const o of objects) {
    if (o.type !== "table") continue;
    const rs = await from.execute(`SELECT * FROM ${quote(o.name)} ORDER BY rowid`);
    if (rs.rows.length === 0) continue;
    const columns = rs.columns.map(quote).join(", ");
    const placeholders = rs.columns.map(() => "?").join(", ");
    const sql = `INSERT INTO ${quote(o.name)} (${columns}) VALUES (${placeholders})`;
    for (const row of rs.rows) statements.push({ sql, args: rs.columns.map((_, i) => row[i]) });
  }
  for (const o of objects) if (o.type !== "table") statements.push(o.sql);
  await to.batch(statements, "write");
}

function rowDigest(row: Row, width: number): string {
  const cells: string[] = [];
  for (let i = 0; i < width; i++) {
    const v = row[i];
    if (v === null) cells.push("n");
    else if (v instanceof ArrayBuffer) cells.push(`b:${Buffer.from(v).toString("base64")}`);
    else cells.push(`${typeof v === "bigint" ? "number" : typeof v}:${String(v)}`);
  }
  return cells.join("|");
}

export type TableSummary = { table: string; rows: number; hash: string };

/** Сводка по каждой таблице: число строк и отпечаток содержимого — чтобы сверить копию с оригиналом. */
export async function summarize(db: Client): Promise<TableSummary[]> {
  const result: TableSummary[] = [];
  for (const table of (await userTables(db)).sort()) {
    const rs = await db.execute(`SELECT * FROM ${quote(table)} ORDER BY rowid`);
    const hash = createHash("sha256");
    for (const row of rs.rows) hash.update(rowDigest(row, rs.columns.length)).update("\n");
    result.push({ table, rows: rs.rows.length, hash: hash.digest("hex").slice(0, 16) });
  }
  return result;
}

/** Пустая строка — базы совпадают, иначе описание расхождений. */
export function compareSummaries(a: TableSummary[], b: TableSummary[]): string {
  const problems: string[] = [];
  const byName = new Map(b.map((s) => [s.table, s]));
  for (const s of a) {
    const other = byName.get(s.table);
    if (!other) problems.push(`нет таблицы ${s.table}`);
    else if (other.rows !== s.rows) problems.push(`${s.table}: ${s.rows} строк против ${other.rows}`);
    else if (other.hash !== s.hash) problems.push(`${s.table}: содержимое отличается`);
    byName.delete(s.table);
  }
  for (const name of byName.keys()) problems.push(`лишняя таблица ${name}`);
  return problems.join("; ");
}
