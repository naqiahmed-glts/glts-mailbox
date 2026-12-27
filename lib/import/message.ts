import PostalMime, { type Address, type Email as ParsedEmail } from "postal-mime";
import type { EmailAttachment } from "@/lib/db/schema";
import { saveAttachmentFile } from "@/lib/email/attachment-store";
import { cidKey } from "@/lib/email/queries";

function mailboxes(list: Address[] | undefined): { name: string; address: string }[] {
  return (list ?? [])
    .flatMap((entry) => ("group" in entry && entry.group ? entry.group : [entry]))
    .map((entry) => ({ name: entry.name ?? "", address: (entry as { address?: string }).address?.trim() ?? "" }))
    .filter((entry) => entry.address);
}

function format({ name, address }: { name: string; address: string }): string {
  const clean = name.replace(/[\\"<>\r\n]/g, "").trim();
  return clean && clean.toLowerCase() !== address.toLowerCase() ? `${clean} <${address}>` : address;
}

export type ParsedMessage = {
  messageId: string | null;
  inReplyTo: string | null;
  references: string | null;
  from: string;
  fromAddress: string;
  to: string[];
  cc: string[];
  bcc: string[];
  recipients: string[];
  subject: string;
  html: string | null;
  text: string | null;
  attachments: ParsedEmail["attachments"];
};

export async function parseMessage(raw: Uint8Array): Promise<ParsedMessage> {
  // Attached emails stay files the reader can open, not text pasted into this one.
  const mail = await PostalMime.parse(raw, { forceRfc822Attachments: true });
  const [from] = mailboxes(mail.from ? [mail.from] : []);
  const [to, cc, bcc] = [mail.to, mail.cc, mail.bcc].map(mailboxes);
  return {
    messageId: mail.messageId?.trim() || null,
    inReplyTo: mail.inReplyTo?.trim() || null,
    references: mail.references?.trim() || null,
    from: from ? format(from) : "(unknown sender)",
    fromAddress: from?.address.toLowerCase() ?? "",
    to: to.map(format),
    cc: cc.map(format),
    bcc: bcc.map(format),
    recipients: [...to, ...cc, ...bcc].map((entry) => entry.address.toLowerCase()),
    subject: mail.subject ?? "",
    html: mail.html || null,
    text: mail.text || null,
    attachments: mail.attachments,
  };
}

/** Store the files; images the HTML shows are kept apart from real attachments. */
export async function storeFiles(
  message: ParsedMessage,
  save: (content: Uint8Array) => Promise<string> = saveAttachmentFile,
): Promise<{ attachments: EmailAttachment[]; inlineImages: EmailAttachment[] }> {
  const shown = new Set([...(message.html ?? "").matchAll(/["'(]\s*cid:([^"')\s>]+)/gi)].map((match) => cidKey(match[1])));
  const attachments: EmailAttachment[] = [];
  const inlineImages: EmailAttachment[] = [];
  for (const [index, part] of message.attachments.entries()) {
    const content = typeof part.content === "string" ? new TextEncoder().encode(part.content) : new Uint8Array(part.content);
    const contentType = part.mimeType.toLowerCase();
    const contentId = part.contentId ? cidKey(part.contentId.trim()) : undefined;
    const item: EmailAttachment = {
      id: `f${index}`,
      filename: part.filename || (contentType === "message/rfc822" ? "message.eml" : null),
      contentType,
      file: await save(content),
    };
    if (contentId && shown.has(contentId)) inlineImages.push({ ...item, contentId });
    else attachments.push(item);
  }
  return { attachments, inlineImages };
}
