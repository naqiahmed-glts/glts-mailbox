import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { emails, emailStates, type EmailAttachment } from "@/lib/db/schema";
import { attachmentsFromJson } from "@/lib/attachments";
import { parseJsonArray } from "@/lib/utils";
import { inMailbox } from "./mailboxes";
import { stateOf, withState } from "./state";

type FileFields = { attachments: string; inlineImages: string | null };

/** Every file of an email that is kept in the attachment store. */
export function storedFiles(email: FileFields): EmailAttachment[] {
  return [...attachmentsFromJson(email.attachments), ...attachmentsFromJson(email.inlineImages ?? "[]")].filter(
    (item) => item.file,
  );
}

/** Point "cid:…" images at the stored files. */
export function resolveInlineImages(html: string | null, emailId: string, inlineImages: string | null): string | null {
  if (!html || !inlineImages) return html;
  const images = new Map(attachmentsFromJson(inlineImages).map((image) => [image.contentId?.toLowerCase(), image.id]));
  return html.replace(/(["'(])\s*cid:([^"')\s>]+)/gi, (match, before: string, raw: string) => {
    const id = images.get(cidKey(raw));
    return id ? `${before}/api/attachments/${emailId}/${id}` : match;
  });
}

/** Content ids of the images the HTML shows. */
export function shownImages(html: string | null): Set<string> {
  return new Set([...(html ?? "").matchAll(/["'(]\s*cid:([^"')\s>]+)/gi)].map((match) => cidKey(match[1])));
}

/** Normalize a content id from HTML or a MIME header for comparison. */
export function cidKey(value: string): string {
  const bare = value.replace(/&amp;/g, "&").replace(/^<|>$/g, "");
  try {
    return decodeURIComponent(bare).toLowerCase();
  } catch {
    return bare.toLowerCase();
  }
}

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
    html: resolveInlineImages(email.html, email.id, email.inlineImages),
    text: email.text,
    snippet: email.snippet,
    attachments: attachmentsFromJson(email.attachments).map(
      ({ file, ...item }): EmailAttachment =>
        file ? { ...item, downloadUrl: `/api/attachments/${email.id}/${item.id}` } : item,
    ),
    isRead: email.isRead,
    isStarred: email.isStarred,
    isArchived: email.isArchived,
    deletedAt: email.deletedAt ? email.deletedAt.toISOString() : null,
    createdAt: email.createdAt.toISOString(),
  };
}

/** Thread messages as one mailbox sees them; without a mailbox, all of them (the CLI). */
export async function getThreadEmails(threadId: string, mailbox?: string) {
  if (!mailbox) return db.select().from(emails).where(eq(emails.threadId, threadId)).orderBy(emails.createdAt);
  const rows = await db
    .select()
    .from(emails)
    .leftJoin(emailStates, stateOf(mailbox))
    .where(and(eq(emails.threadId, threadId), inMailbox(mailbox)))
    .orderBy(emails.createdAt);
  return rows.map((row) => withState(row.emails, row.email_states));
}

export async function getMailboxEmail(id: string, mailbox: string) {
  const [row] = await db
    .select()
    .from(emails)
    .leftJoin(emailStates, stateOf(mailbox))
    .where(and(eq(emails.id, id), inMailbox(mailbox)));
  return row && withState(row.emails, row.email_states);
}
