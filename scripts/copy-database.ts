// Copies a local database file into the database in .env, for example Turso.
//
//   npm run db:copy -- <local file> [--check]     e.g. npm run db:copy -- local.db
//
// Creates missing tables, adds missing rows, then reads every row back and
// compares it. Safe to repeat: existing rows are never changed or deleted.
// --check only compares. Email files are separate: npm run files -- upload
import { existsSync, realpathSync } from "node:fs";
import { createClient, type Client, type InStatement, type Row } from "@libsql/client";
import { describeDatabase, getDatabaseConfig } from "../lib/db/config";

const AT_ONCE = 4;
const TRIES = 5;
const MAX_ROWS = 100;
const MAX_BYTES = 1_000_000;
// Sign-in state of one installation; it means nothing in another.
const SKIP = new Set(["admin_state", "captcha_uses"]);

const quote = (name: string) => `"${name.replace(/"/g, '""')}"`;

/** Every step is safe to repeat, so a dropped connection is simply tried again. */
async function retry<T>(run: () => Promise<T>): Promise<T> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await run();
    } catch (error) {
      if (attempt === TRIES) throw error;
      await new Promise((resolve) => setTimeout(resolve, 1000 * 2 ** (attempt - 1)));
    }
  }
}

function chunks(rows: Row[], columns: string[]): Row[][] {
  const result: Row[][] = [];
  let bytes = Infinity;
  for (const row of rows) {
    const size = columns.reduce((sum, name) => sum + Buffer.byteLength(String(row[name] ?? "")), 0);
    if (bytes + size > MAX_BYTES || result[result.length - 1].length >= MAX_ROWS) {
      result.push([]);
      bytes = 0;
    }
    result[result.length - 1].push(row);
    bytes += size;
  }
  return result;
}

async function inParallel<T>(items: T[], run: (item: T) => Promise<void>) {
  const waiting = [...items];
  await Promise.all(
    Array.from({ length: AT_ONCE }, async () => {
      for (let item = waiting.shift(); item !== undefined; item = waiting.shift()) await run(item);
    }),
  );
}

async function columnsOf(client: Client, table: string) {
  const { rows } = await retry(() => client.execute(`PRAGMA table_info(${quote(table)})`));
  return {
    all: rows.map((row) => String(row.name)),
    key: rows.filter((row) => Number(row.pk) > 0).map((row) => String(row.name)),
  };
}

async function main() {
  const args = process.argv.slice(2);
  const checkOnly = args.includes("--check");
  const file = args.find((arg) => !arg.startsWith("--"));
  if (!file || !existsSync(file)) throw new Error("Usage: npm run db:copy -- <local file> [--check]");
  const { url, authToken } = getDatabaseConfig();
  const targetFile = url.startsWith("file:") ? url.slice("file:".length) : null;
  if (targetFile && existsSync(targetFile) && realpathSync(targetFile) === realpathSync(file)) {
    throw new Error("The database in .env is this same file. Set INBOX_DATABASE_URL to the new database first.");
  }
  console.log(`From: ${file}\nTo:   ${describeDatabase()}${checkOnly ? " (check only)" : ""}`);

  const source = createClient({ url: `file:${file}` });
  const target = createClient({ url, authToken });
  const items = (await source.execute("SELECT type, name, sql FROM sqlite_master WHERE sql IS NOT NULL AND name NOT LIKE 'sqlite_%'")).rows;
  if (!checkOnly) {
    const existing = new Set((await retry(() => target.execute("SELECT name FROM sqlite_master"))).rows.map((row) => row.name));
    const missing = items.filter((item) => !existing.has(item.name));
    const create = [...missing.filter((item) => item.type === "table"), ...missing.filter((item) => item.type === "index")];
    // Not retried: a second try after a lost reply would fail on "already exists". Run the command again instead.
    if (create.length > 0) await target.batch(create.map((item) => String(item.sql)), "write");
  }

  let problems = 0;
  for (const table of items.filter((item) => item.type === "table").map((item) => String(item.name))) {
    if (SKIP.has(table)) continue;
    const { all, key } = await columnsOf(source, table);
    const there = await columnsOf(target, table);
    const lacking = all.filter((name) => !there.all.includes(name));
    if (lacking.length > 0) throw new Error(`${table}: the new database lacks ${lacking.join(", ")}. Run npm run db:push first.`);

    const names = all.map(quote).join(", ");
    const { rows } = await source.execute(`SELECT ${names} FROM ${quote(table)}`);
    const parts = chunks(rows, all);
    let added = 0;
    if (!checkOnly) {
      const sql = `INSERT INTO ${quote(table)} (${names}) VALUES (${all.map(() => "?").join(", ")}) ON CONFLICT DO NOTHING`;
      await inParallel(parts, async (part) => {
        const statements: InStatement[] = part.map((row) => ({ sql, args: all.map((name) => row[name]) }));
        const results = await retry(() => target.batch(statements, "write"));
        added += results.reduce((sum, result) => sum + result.rowsAffected, 0);
      });
    }

    const content = (row: Row) => JSON.stringify(all.map((name) => row[name]));
    const keyOf = (row: Row) => JSON.stringify(key.map((name) => row[name]));
    // Not a long chain of ORs: Turso allows an expression to be only 100 deep.
    const keyValues = `(${key.map(() => "?").join(", ")})`;
    let same = 0;
    let different = 0;
    await inParallel(parts, async (part) => {
      const sql = `SELECT ${names} FROM ${quote(table)} WHERE (${key.map(quote).join(", ")}) IN (VALUES ${part.map(() => keyValues).join(", ")})`;
      const found = await retry(() => target.execute({ sql, args: part.flatMap((row) => key.map((name) => row[name])) }));
      const stored = new Map(found.rows.map((row) => [keyOf(row), content(row)]));
      for (const row of part) {
        const copy = stored.get(keyOf(row));
        if (copy === content(row)) same += 1;
        else if (copy !== undefined) different += 1;
      }
    });
    const missing = rows.length - same - different;
    problems += missing + different;
    console.log(`${table}: ${rows.length} rows, ${added} added, ${same} identical, ${different} different, ${missing} missing`);
  }
  if (problems > 0) throw new Error(`${problems} rows are missing or different in the new database.`);
  console.log("Every row matches.");
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
