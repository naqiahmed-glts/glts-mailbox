// Limits and shape for files attached when sending. Shared by the browser and the API.

/** Total size of uploaded files per email. Vercel rejects request bodies over 4.5 MB,
 *  and base64 adds a third, so 3 MB of files leaves room for the message itself. */
export const MAX_ATTACHMENT_BYTES = 3 * 1024 * 1024;
export const MAX_ATTACHMENT_COUNT = 10;

export type OutgoingAttachment = {
  filename: string;
  contentType: string;
  /** File bytes, base64-encoded (no "data:" prefix). */
  content: string;
};

/** Decoded byte length of a base64 string, without decoding it. */
export function base64Bytes(base64: string): number {
  const padding = base64.endsWith("==") ? 2 : base64.endsWith("=") ? 1 : 0;
  return Math.floor((base64.length * 3) / 4) - padding;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** Strip path parts and control characters so a filename is safe to send. */
export function cleanFilename(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? "";
  const cleaned = base.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 200);
  return cleaned || "attachment";
}

/** Server-side validation. Returns an error message, or null if the list is acceptable. */
export function validateAttachments(value: unknown): { attachments: OutgoingAttachment[] } | { error: string } {
  if (value === undefined || value === null) return { attachments: [] };
  if (!Array.isArray(value)) return { error: "Invalid attachments" };
  if (value.length > MAX_ATTACHMENT_COUNT) {
    return { error: `You can attach up to ${MAX_ATTACHMENT_COUNT} files` };
  }

  const attachments: OutgoingAttachment[] = [];
  let total = 0;
  for (const item of value as Partial<OutgoingAttachment>[]) {
    if (typeof item?.content !== "string" || !/^[A-Za-z0-9+/]*={0,2}$/.test(item.content)) {
      return { error: "Invalid attachment content" };
    }
    total += base64Bytes(item.content);
    attachments.push({
      filename: cleanFilename(typeof item.filename === "string" ? item.filename : ""),
      contentType:
        typeof item.contentType === "string" && /^[\w.+-]+\/[\w.+-]+$/.test(item.contentType)
          ? item.contentType
          : "application/octet-stream",
      content: item.content,
    });
  }

  if (total > MAX_ATTACHMENT_BYTES) {
    return { error: `Attachments can't exceed ${formatBytes(MAX_ATTACHMENT_BYTES)} in total` };
  }
  return { attachments };
}
