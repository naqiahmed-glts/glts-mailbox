import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { emails, emailStates } from "@/lib/db/schema";
import { getResend } from "@/lib/resend";
import { getHeader, makeSnippet, parseSender } from "@/lib/utils";
import { getInboundAuthenticationVerdict } from "./authentication";
import { bareAddress, computeMailboxes } from "./mailboxes";
import { storeReceivedFiles } from "./received-files";
import { resolveInboundThreadId } from "./thread-resolver";

/** Decode RFC 2047 encoded-words like "=?UTF-8?B?...?=" used for non-ASCII names. */
function decodeEncodedWords(value: string): string {
  return value.replace(/=\?([^?]+)\?([BbQq])\?([^?]*)\?=/g, (_match, charset: string, encoding: string, text: string) => {
    try {
      const bytes =
        encoding.toUpperCase() === "B"
          ? Buffer.from(text, "base64")
          : Buffer.from(
              text.replace(/_/g, " ").replace(/=([0-9A-Fa-f]{2})/g, (_m, hex: string) =>
                String.fromCharCode(parseInt(hex, 16)),
              ),
              "binary",
            );
      return new TextDecoder(charset).decode(bytes);
    } catch {
      return text;
    }
  });
}

/**
 * Resend's `from` is the bare address; the original From header carries the
 * sender's display name. Use "Name <address>" when the header matches.
 */
function senderWithName(from: string, headers: Record<string, string>): string {
  const header = getHeader(headers, "from");
  if (!header) return from;
  const { name, address } = parseSender(decodeEncodedWords(header));
  if (!name || bareAddress(address) !== bareAddress(from)) return from;
  return `${name.replace(/[\\"]/g, "")} <${bareAddress(from)}>`;
}

type IngestReceivedEmailResult = {
  id: string | null;
  created: boolean;
  filtered: boolean;
  /** Attachments that couldn't be copied to our storage yet; ingesting again retries them. */
  missingFiles: number;
};

export async function ingestReceivedEmail(
  emailId: string,
): Promise<IngestReceivedEmailResult> {
  const resend = getResend();
  const { data: email, error } = await resend.emails.receiving.get(emailId);

  if (error || !email) {
    throw new Error(error?.message ?? "Failed to fetch received email");
  }

  const existing = await db.query.emails.findFirst({
    where: eq(emails.resendId, emailId),
  });

  const headers = email.headers ?? {};
  const authentication = getInboundAuthenticationVerdict({
    from: email.from,
    headers,
  });

  if (authentication.filter) {
    if (existing && !existing.deletedAt) {
      // Hide it from everyone, including mailboxes that already have their own status.
      const deletedAt = new Date();
      await db.update(emails).set({ deletedAt }).where(eq(emails.id, existing.id));
      await db.update(emailStates).set({ deletedAt }).where(eq(emailStates.emailId, existing.id));
    }

    console.warn("Filtered unauthenticated own-domain email", {
      emailId,
      domain: authentication.domain,
      dmarc: authentication.dmarc,
    });

    return { id: existing?.id ?? null, created: false, filtered: true, missingFiles: 0 };
  }

  const inReplyTo = getHeader(headers, "in-reply-to") ?? null;
  const references = getHeader(headers, "references") ?? null;
  const messageId = email.message_id;

  const files = await storeReceivedFiles(emailId, email.attachments ?? [], email.html, existing);

  const from = senderWithName(email.from, headers);
  const threadId = await resolveInboundThreadId({
    resendId: emailId,
    messageId,
    inReplyTo,
    references,
    from,
    to: email.to,
    cc: email.cc ?? [],
    subject: email.subject,
    createdAt: new Date(email.created_at),
  });

  const record = {
    resendId: emailId,
    direction: "inbound" as const,
    threadId,
    messageId,
    inReplyTo,
    references,
    from,
    to: JSON.stringify(email.to),
    cc: JSON.stringify(email.cc ?? []),
    bcc: JSON.stringify(email.bcc ?? []),
    mailboxes: computeMailboxes({
      direction: "inbound",
      from,
      to: JSON.stringify(email.to),
      cc: JSON.stringify(email.cc ?? []),
      bcc: JSON.stringify(email.bcc ?? []),
    }),
    subject: email.subject,
    html: email.html,
    text: email.text,
    snippet: makeSnippet(email.html, email.text),
    attachments: JSON.stringify(files.attachments),
    inlineImages: files.inlineImages.length > 0 ? JSON.stringify(files.inlineImages) : null,
    createdAt: new Date(email.created_at),
  };

  if (existing) {
    // isRead is left alone so re-syncing doesn't mark read mail as unread again.
    await db.update(emails).set(record).where(eq(emails.id, existing.id));
    if (existing.threadId !== threadId) {
      // Re-threaded on re-sync: bring the rest of its old thread along.
      await db.update(emails).set({ threadId }).where(eq(emails.threadId, existing.threadId));
    }
    return { id: existing.id, created: false, filtered: false, missingFiles: files.missing };
  }

  const id = crypto.randomUUID();
  await db.insert(emails).values({ id, ...record, isRead: false });
  return { id, created: true, filtered: false, missingFiles: files.missing };
}

export async function syncReceivedEmails(): Promise<{
  synced: number;
  filtered: number;
  total: number;
  missingFiles: number;
}> {
  const resend = getResend();
  let synced = 0;
  let filtered = 0;
  let missingFiles = 0;
  let after: string | undefined;
  let total = 0;

  do {
    const { data, error } = await resend.emails.receiving.list({
      limit: 100,
      after,
    });

    if (error || !data) {
      throw new Error(error?.message ?? "Failed to list received emails");
    }

    for (const item of data.data) {
      total += 1;
      const result = await ingestReceivedEmail(item.id);
      if (result.created) synced += 1;
      if (result.filtered) filtered += 1;
      missingFiles += result.missingFiles;
    }

    after = data.has_more ? data.data.at(-1)?.id : undefined;
  } while (after);

  return { synced, filtered, total, missingFiles };
}
