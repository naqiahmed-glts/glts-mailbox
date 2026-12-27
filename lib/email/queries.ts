import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { emails, type EmailAttachment } from "@/lib/db/schema";
import { parseJsonArray } from "@/lib/utils";
import { inMailbox } from "./mailboxes";

export function serializeEmail(email: typeof emails.$inferSelect) {
  return {
    id: email.id,
    resendId: email.resendId,
    direction: email.direction,
    threadId: email.threadId,
    messageId: email.messageId,
    inReplyTo: email.inReplyTo,
    references: email.references,
    from: email.from,
    to: parseJsonArray(email.to),
    cc: parseJsonArray(email.cc),
    bcc: parseJsonArray(email.bcc),
    subject: email.subject,
    html: email.html,
    text: email.text,
    snippet: email.snippet,
    attachments: JSON.parse(email.attachments) as EmailAttachment[],
    isRead: email.isRead,
    isStarred: email.isStarred,
    isArchived: email.isArchived,
    deletedAt: email.deletedAt ? email.deletedAt.toISOString() : null,
    createdAt: email.createdAt.toISOString(),
  };
}

/** Thread messages, limited to one mailbox when given (the CLI reads across all). */
export async function getThreadEmails(threadId: string, mailbox?: string) {
  return db
    .select()
    .from(emails)
    .where(and(eq(emails.threadId, threadId), mailbox ? inMailbox(mailbox) : undefined))
    .orderBy(emails.createdAt);
}

export async function getMailboxEmail(id: string, mailbox: string) {
  return db.query.emails.findFirst({
    where: and(eq(emails.id, id), inMailbox(mailbox)),
  });
}

export async function markThreadRead(threadId: string, mailbox: string) {
  await db
    .update(emails)
    .set({ isRead: true })
    .where(and(eq(emails.threadId, threadId), inMailbox(mailbox)));
}

export async function markThreadUnread(threadId: string, mailbox: string) {
  await db
    .update(emails)
    .set({ isRead: false })
    .where(and(eq(emails.threadId, threadId), inMailbox(mailbox)));
}
