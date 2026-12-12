import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createClient, type Client } from "@libsql/client";
import { afterEach, describe, expect, it } from "vitest";
import { compareSummaries, copyDatabase, summarize, userTables } from "./copy";

const dirs: string[] = [];
const clients: Client[] = [];

function open(name: string): Client {
  const dir = mkdtempSync(path.join(tmpdir(), "tfa-copy-"));
  dirs.push(dir);
  const client = createClient({ url: `file:${path.join(dir, name)}`, intMode: "bigint" });
  clients.push(client);
  return client;
}

afterEach(() => {
  for (const c of clients.splice(0)) c.close();
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

async function fillSource(db: Client) {
  await db.batch(
    [
      "PRAGMA foreign_keys = ON",
      "CREATE TABLE players (id integer PRIMARY KEY AUTOINCREMENT NOT NULL, name text NOT NULL, big integer)",
      "CREATE TABLE photos (player_id integer PRIMARY KEY NOT NULL, data blob NOT NULL, FOREIGN KEY (player_id) REFERENCES players(id) ON DELETE cascade)",
      "CREATE INDEX players_name ON players (name)",
      "CREATE TABLE __drizzle_migrations (id integer PRIMARY KEY, hash text NOT NULL, created_at numeric)",
      { sql: "INSERT INTO players (id, name, big) VALUES (?, ?, ?)", args: [1, "Анна", 9007199254740993n] },
      { sql: "INSERT INTO players (id, name, big) VALUES (?, ?, ?)", args: [5, 'Кавычки "и" \'апострофы\'', null] },
      { sql: "INSERT INTO photos (player_id, data) VALUES (?, ?)", args: [5, new Uint8Array([0, 1, 2, 255, 0])] },
      { sql: "INSERT INTO __drizzle_migrations (hash, created_at) VALUES (?, ?)", args: ["abc", 1764800000000] },
    ],
    "write",
  );
}

describe("copyDatabase", () => {
  it("переносит таблицы, индексы, большие числа и фото без изменений", async () => {
    const from = open("from.db");
    const to = open("to.db");
    await fillSource(from);

    await copyDatabase(from, to);

    expect(compareSummaries(await summarize(from), await summarize(to))).toBe("");
    expect(await userTables(to)).toEqual(["players", "photos", "__drizzle_migrations"]);
    const index = await to.execute("SELECT name FROM sqlite_master WHERE type = 'index' AND name = 'players_name'");
    expect(index.rows).toHaveLength(1);
    const big = await to.execute("SELECT big FROM players WHERE id = 1");
    expect(big.rows[0].big).toBe(9007199254740993n);
    // Новые записи продолжают нумерацию после перенесённых.
    await to.execute("INSERT INTO players (name) VALUES ('Новый')");
    const next = await to.execute("SELECT max(id) AS id FROM players");
    expect(next.rows[0].id).toBe(6n);
  });

  it("отказывается писать в непустую базу", async () => {
    const from = open("from.db");
    const to = open("to.db");
    await fillSource(from);
    await to.execute("CREATE TABLE something (id integer)");

    await expect(copyDatabase(from, to)).rejects.toThrow(/уже есть таблицы/);
  });

  it("замечает расхождения", async () => {
    const from = open("from.db");
    const to = open("to.db");
    await fillSource(from);
    await copyDatabase(from, to);
    await to.execute("UPDATE players SET name = 'Другое' WHERE id = 1");

    expect(compareSummaries(await summarize(from), await summarize(to))).toBe("players: содержимое отличается");
  });
});
