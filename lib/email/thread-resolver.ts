import { and, desc, eq, gte, inArray, lte, ne } from "drizzle-orm";
import { db } from "@/lib/db";
import { emails } from "@/lib/db/schema";
import { computeThreadId, normalizeSubject, parseMessageIds } from "@/lib/threading";
import { parseJsonArray } from "@/lib/utils";
import { bareAddress } from "./mailboxes";

const SUBJECT_MATCH_WINDOW_MS = 60 * 24 * 60 * 60 * 1000;

type InboundForThreading = {
  resendId: string;
  messageId: string;
  inReplyTo: string | null;
  references: string | null;
  from: string;
  to: string[];
  cc: string[];
  subject: string;
  createdAt: Date;
};

/**
 * Pick the thread for an inbound email.
 *
 * Resend sends through Amazon SES, which replaces the Message-ID we set with its
 * own "<…@<region>.amazonses.com>" and doesn't report it back. So a reply to the
 * first message we sent references an ID we never stored. In order:
 *   1. a referenced Message-ID we have stored → its thread
 *   2. another stored email that referenced the same IDs → its thread
 *   3. a reply to an unknown ID → our latest send from the receiving mailbox, to
 *      this sender, with the same subject (ignoring Re:/Fwd:), within 60 days
 *   4. otherwise the header-based thread ID
 */
export async function resolveInboundThreadId(email: InboundForThreading): Promise<string> {
  const referenced = [
    ...new Set([...parseMessageIds(email.references), ...parseMessageIds(email.inReplyTo)]),
  ];
  const fallback = computeThreadId(email.messageId, email.inReplyTo, email.references);
  if (referenced.length === 0) return fallback;

  const notSelf = ne(emails.resendId, email.resendId);

  const known = await db
    .select({ threadId: emails.threadId })
    .from(emails)
    .where(and(inArray(emails.messageId, referenced), notSelf))
    .orderBy(emails.createdAt)
    .limit(1);
  if (known[0]) return known[0].threadId;

  const sibling = await db
    .select({ threadId: emails.threadId })
    .from(emails)
    .where(and(inArray(emails.inReplyTo, referenced), notSelf))
    .orderBy(emails.createdAt)
    .limit(1);
  if (sibling[0]) return sibling[0].threadId;

  const subject = normalizeSubject(email.subject);
  const sender = bareAddress(email.from);
  const recipients = new Set([...email.to, ...email.cc].map(bareAddress));
  if (!subject || recipients.size === 0) return fallback;

  const candidates = await db
    .select({
      threadId: emails.threadId,
      from: emails.from,
      to: emails.to,
      cc: emails.cc,
      bcc: emails.bcc,
      subject: emails.subject,
    })
    .from(emails)
    .where(
      and(
        eq(emails.direction, "outbound"),
        lte(emails.createdAt, email.createdAt),
        gte(emails.createdAt, new Date(email.createdAt.getTime() - SUBJECT_MATCH_WINDOW_MS)),
      ),
    )
    .orderBy(desc(emails.createdAt))
    .limit(200);

  const match = candidates.find(
    (sent) =>
      recipients.has(bareAddress(sent.from)) &&
      normalizeSubject(sent.subject) === subject &&
      [...parseJsonArray(sent.to), ...parseJsonArray(sent.cc), ...parseJsonArray(sent.bcc)]
        .map(bareAddress)
        .includes(sender),
  );
  return match?.threadId ?? fallback;
}
