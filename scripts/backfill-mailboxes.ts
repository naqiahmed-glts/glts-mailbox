// Post-build data fixes, safe to repeat (only rows that need it are touched):
//  1. fill emails.mailboxes for rows stored before mailbox scoping existed
//  2. re-thread inbound replies with the current resolver (lib/email/thread-resolver.ts)
import { and, asc, eq, isNotNull, isNull, notLike } from "drizzle-orm";
import { db } from "../lib/db";
import { describeDatabase } from "../lib/db/config";
import { emails } from "../lib/db/schema";
import { computeMailboxes } from "../lib/email/mailboxes";
import { resolveInboundThreadId } from "../lib/email/thread-resolver";
import { parseJsonArray } from "../lib/utils";

async function main() {
  console.log(`Backfill database: ${describeDatabase()}`);

  let updated = 0;
  for (;;) {
    const rows = await db
      .select({
        id: emails.id,
        direction: emails.direction,
        from: emails.from,
        to: emails.to,
        cc: emails.cc,
        bcc: emails.bcc,
      })
      .from(emails)
      .where(isNull(emails.mailboxes))
      .limit(200);
    if (rows.length === 0) break;

    for (const row of rows) {
      await db.update(emails).set({ mailboxes: computeMailboxes(row) }).where(eq(emails.id, row.id));
    }
    updated += rows.length;
  }
  console.log(`Backfilled mailboxes for ${updated} email(s)`);

  // Oldest first, so a fixed reply can anchor later replies in the same conversation.
  const replies = await db
    .select({ id: emails.id })
    .from(emails)
    // Imported mail was already threaded as a whole by the importer.
    .where(and(eq(emails.direction, "inbound"), isNotNull(emails.inReplyTo), notLike(emails.resendId, "import:%")))
    .orderBy(asc(emails.createdAt));
  let rethreaded = 0;
  for (const reply of replies) {
    // Re-read: an earlier iteration may already have moved this row with its thread.
    const current = await db.query.emails.findFirst({ where: eq(emails.id, reply.id) });
    if (!current) continue;
    const threadId = await resolveInboundThreadId({
      ...current,
      to: parseJsonArray(current.to),
      cc: parseJsonArray(current.cc),
    });
    if (threadId !== current.threadId) {
      // Move the whole old thread (e.g. a reply sent from the portal), not just this row.
      await db.update(emails).set({ threadId }).where(eq(emails.threadId, current.threadId));
      rethreaded += 1;
    }
  }
  console.log(`Re-threaded ${rethreaded} of ${replies.length} inbound repl${replies.length === 1 ? "y" : "ies"}`);
}

main().catch((error) => {
  // Drizzle wraps the database error; the cause holds the actual reason (missing column, auth, ...).
  console.error(error instanceof Error ? error.message : error);
  if (error instanceof Error && error.cause) console.error("Cause:", error.cause);
  process.exitCode = 1;
});
