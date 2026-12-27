import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { emails, type EmailAttachment } from "@/lib/db/schema";
import type { OutgoingAttachment } from "@/lib/outgoing-attachments";
import { getResend } from "@/lib/resend";
import {
  buildReferences,
  computeThreadId,
  generateMessageId,
} from "@/lib/threading";
import { bodyToEmailHtml } from "@/lib/markdown";
import {
  ensureRePrefix,
  makeSnippet,
  normalizeBodyHtml,
  parseJsonArray,
} from "@/lib/utils";
import { attachmentsFromJson } from "@/lib/attachments";
import { readAttachmentFile } from "./attachment-store";
import { bareAddress, computeMailboxes, inMailbox } from "./mailboxes";
import { markEmailRead } from "./state";

/** The mailbox an email is sent from. The From address is always the account's own. */
export type Sender = {
  email: string;
  fromName: string;
  signatureHtml: string;
};

type SendEmailInput = {
  sender: Sender;
  to: string[];
  cc?: string[];
  bcc?: string[];
  subject: string;
  bodyHtml: string;
  replyToEmailId?: string;
  mode?: "reply" | "reply-all" | "compose" | "forward";
  idempotencyKey?: string;
  messageId?: string;
  includeSignature?: boolean;
  /** Files uploaded by the user (already validated). */
  attachments?: OutgoingAttachment[];
  /** Forward only: ids of the original email's attachments to include (default: all). */
  forwardAttachmentIds?: string[];
};

export type ResendAttachment = { filename: string; contentType: string; content?: string; path?: string };

/**
 * Attachments of a received email, with fresh download links from Resend (stored
 * links expire). Files of emails sent from the app aren't kept, so they can't be forwarded.
 */
export async function originalAttachments(
  original: typeof emails.$inferSelect,
  ids: string[] | undefined,
): Promise<ResendAttachment[]> {
  // Imported mail (received or sent): the files are in our own store.
  const stored = attachmentsFromJson(original.attachments).filter((item) => item.file);
  if (stored.length > 0) {
    return Promise.all(
      stored
        .filter((item) => !ids || ids.includes(item.id))
        .map(async (item) => {
          const content = await readAttachmentFile(item.file as string);
          if (!content) throw new Error("Couldn't load the original attachments");
          return {
            filename: item.filename ?? "attachment",
            contentType: item.contentType,
            content: content.toString("base64"),
          };
        }),
    );
  }

  if (original.direction !== "inbound" || original.attachments === "[]") return [];
  const { data, error } = await getResend().emails.receiving.attachments.list({ emailId: original.resendId });
  if (error || !data) throw new Error(error?.message ?? "Couldn't load the original attachments");
  return data.data
    .filter((attachment) => !ids || ids.includes(attachment.id))
    .map((attachment) => ({
      filename: attachment.filename ?? "attachment",
      contentType: attachment.content_type,
      path: attachment.download_url,
    }));
}

export async function sendEmail(input: SendEmailInput) {
  const resend = getResend();
  const config = input.sender;

  const signature = input.includeSignature === false ? "" : normalizeBodyHtml(config.signatureHtml);
  const body = bodyToEmailHtml(input.bodyHtml);
  const bodyHtml = signature ? `${body}<br/>${signature}` : body;

  let to = input.to;
  let cc = input.cc ?? [];
  let subject = input.subject;
  let threadId: string | undefined;
  let inReplyTo: string | undefined;
  let references: string | undefined;
  let originalEmailId: string | undefined;
  const attachments: ResendAttachment[] = (input.attachments ?? []).map((file) => ({
    filename: file.filename,
    contentType: file.contentType,
    content: file.content,
  }));

  if (input.replyToEmailId) {
    const original = await db.query.emails.findFirst({
      where: and(eq(emails.id, input.replyToEmailId), inMailbox(config.email)),
    });

    if (!original) {
      throw new Error("Original email not found");
    }

    originalEmailId = original.id;
    threadId = original.threadId;
    inReplyTo = original.messageId;
    references = buildReferences(original.references, original.messageId);
    subject = ensureRePrefix(original.subject);

    const mode = input.mode ?? "reply";
    const originalTo = parseJsonArray(original.to);
    const originalCc = parseJsonArray(original.cc);
    const fromAddress = config.email.toLowerCase();

    if (mode === "forward") {
      to = input.to;
      cc = input.cc ?? [];
      subject = input.subject || `Fwd: ${original.subject}`;
      inReplyTo = undefined;
      references = undefined;
      attachments.push(...(await originalAttachments(original, input.forwardAttachmentIds)));
    } else if (mode === "reply") {
      to = [original.from];
      cc = [];
    } else if (mode === "reply-all") {
      to = [original.from];
      cc = [...originalTo, ...originalCc].filter(
        (address) => bareAddress(address) !== fromAddress,
      );
    }
  }

  const messageId = input.messageId ?? generateMessageId(config.email);
  const from = config.fromName
    ? `${config.fromName} <${config.email}>`
    : config.email;

  const headers: Record<string, string> = {
    "Message-ID": messageId,
  };

  if (inReplyTo) {
    headers["In-Reply-To"] = inReplyTo;
    headers.References = references ?? inReplyTo;
  }

  const { data, error } = await resend.emails.send({
    from,
    to,
    cc: cc.length > 0 ? cc : undefined,
    bcc: input.bcc,
    subject,
    html: bodyHtml,
    headers,
    attachments: attachments.length > 0 ? attachments : undefined,
  }, input.idempotencyKey ? { idempotencyKey: input.idempotencyKey } : undefined);

  if (error || !data) {
    throw new Error(error?.message ?? "Failed to send email");
  }

  const resolvedThreadId =
    threadId ?? computeThreadId(messageId, inReplyTo, references);

  const id = crypto.randomUUID();
  await db.insert(emails).values({
    id,
    resendId: data.id,
    direction: "outbound",
    threadId: resolvedThreadId,
    messageId,
    inReplyTo: inReplyTo ?? null,
    references: references ?? null,
    from,
    to: JSON.stringify(to),
    cc: JSON.stringify(cc),
    bcc: JSON.stringify(input.bcc ?? []),
    mailboxes: computeMailboxes({ direction: "outbound", from, to: "[]", cc: "[]", bcc: "[]" }),
    subject,
    html: bodyHtml,
    text: null,
    snippet: makeSnippet(bodyHtml, null),
    // Names only: file contents aren't stored, so sent attachments show without a download link.
    attachments: JSON.stringify(
      attachments.map((file): EmailAttachment => ({
        id: crypto.randomUUID(),
        filename: file.filename,
        contentType: file.contentType,
      })),
    ),
    isRead: true,
    createdAt: new Date(),
  }).onConflictDoNothing({ target: emails.resendId });

  const saved = await db.query.emails.findFirst({
    where: eq(emails.resendId, data.id),
  });
  if (!saved) throw new Error("Sent email was not saved in the inbox");

  if (originalEmailId) {
    await markEmailRead(originalEmailId, config.email);
  }

  return { id: saved.id, resendId: data.id };
}
