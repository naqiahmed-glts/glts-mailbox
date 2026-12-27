import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test, { after } from "node:test";
import { sql } from "drizzle-orm";

// A throwaway database, set before anything opens the real one.
const folder = mkdtempSync(path.join(tmpdir(), "glts-mail-test-"));
process.env.INBOX_DATABASE_URL = `file:${path.join(folder, "test.db")}`;
process.env.INBOX_DATABASE_AUTH_TOKEN = "";
after(() => rmSync(folder, { recursive: true, force: true }));

let ready: ReturnType<typeof prepare> | undefined;
const setup = () => (ready ??= prepare());

async function prepare() {
  const { generateSQLiteDrizzleJson, generateSQLiteMigration } = await import("drizzle-kit/api");
  const schema = await import("@/lib/db/schema");
  const { db } = await import("@/lib/db");
  const statements = await generateSQLiteMigration(await generateSQLiteDrizzleJson({}), await generateSQLiteDrizzleJson(schema));
  for (const statement of statements) await db.run(sql.raw(statement));
  const add = (id: string, threadId: string, mailboxes: string) =>
    db.insert(schema.emails).values({
      id, threadId, mailboxes, resendId: id, direction: "inbound", messageId: `<${id}>`, from: "c@y.co", to: "[]", subject: id, createdAt: new Date(),
    });
  // Both tests use this one database, so each has its own conversation.
  return { add, ...(await import("./state")), ...(await import("./queries")) };
}

test("each mailbox has its own status, and undo restores only the last deletion", async () => {
  const { add, updateThreadState, markEmailRead, getMailboxEmail, getThreadEmails } = await setup();
  await add("1", "T", " a@x.co b@x.co ");
  await add("2", "T", " a@x.co b@x.co ");
  await add("3", "T", " b@x.co ");

  await updateThreadState(["T"], "archive", "a@x.co");
  await updateThreadState(["T"], "star", "A@x.co");
  await markEmailRead("1", "a@x.co");
  const mine = await getMailboxEmail("1", "a@x.co");
  assert.deepEqual([mine.isRead, mine.isStarred, mine.isArchived], [true, true, true]);
  assert.equal((await getMailboxEmail("2", "a@x.co")).isRead, false);
  const theirs = await getMailboxEmail("1", "b@x.co");
  assert.deepEqual([theirs.isRead, theirs.isStarred, theirs.isArchived], [false, false, false]);

  // Someone who didn't receive an email can neither see nor change it.
  assert.equal(await getMailboxEmail("3", "a@x.co"), undefined);
  assert.equal((await getMailboxEmail("3", "b@x.co")).isStarred, false);

  const deleted = async () => (await getThreadEmails("T", "b@x.co")).filter((item) => item.deletedAt).map((item) => item.id);
  await updateThreadState(["T"], "trash", "b@x.co", new Date(1000));
  await updateThreadState(["T"], "restore", "b@x.co");
  assert.deepEqual(await deleted(), []);

  await updateThreadState(["T"], "trash", "b@x.co", new Date(1000));
  await add("4", "T", " b@x.co ");
  await updateThreadState(["T"], "trash", "b@x.co", new Date(2000));
  await updateThreadState(["T"], "restore", "b@x.co");
  assert.deepEqual((await deleted()).sort(), ["1", "2", "3"]);
  assert.equal((await getMailboxEmail("1", "a@x.co")).deletedAt, null);
});

test("Restore in Trash brings back every deleted message, and nothing else changes", async () => {
  const { add, updateThreadState, updateTrashedState, getThreadEmails } = await setup();
  const seen = async (mailbox: string) =>
    (await getThreadEmails("R", mailbox)).map((item) => [item.id, item.isRead, item.isArchived, Boolean(item.deletedAt)]);
  await add("r1", "R", " a@x.co b@x.co ");
  await updateThreadState(["R"], "trash", "a@x.co", new Date(1000));
  await add("r2", "R", " a@x.co b@x.co ");
  await updateThreadState(["R"], "trash", "a@x.co", new Date(2000));
  await add("r3", "R", " a@x.co b@x.co ");
  await updateThreadState(["R"], "archive", "a@x.co");
  const others = await seen("b@x.co");

  // Reading in Trash leaves the message that wasn't deleted unread.
  await updateTrashedState("R", "read", "a@x.co");
  assert.deepEqual(await seen("a@x.co"), [["r1", true, true, true], ["r2", true, true, true], ["r3", false, true, false]]);

  await updateThreadState(["R"], "untrash", "a@x.co");
  assert.deepEqual(await seen("a@x.co"), [["r1", true, false, false], ["r2", true, false, false], ["r3", false, true, false]]);
  assert.deepEqual(await seen("b@x.co"), others);
});
