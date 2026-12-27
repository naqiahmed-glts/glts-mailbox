// Limits and shape for files attached when sending. Shared by the browser and the API.

/** Total size of uploaded files per email. Resend allows 40 MB per email after
 *  encoding, which adds a third, so 25 MB leaves room for the message itself. */
export const MAX_ATTACHMENT_BYTES = 25 * 1024 * 1024;
export const MAX_ATTACHMENT_COUNT = 10;

/** A file the browser has already uploaded (see lib/email/uploads.ts). */
export type OutgoingAttachment = {
  id: string;
  filename: string;
  contentType: string;
};

export function isUploadId(value: unknown): value is string {
  return typeof value === "string" && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(value);
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1).replace(/\.0$/, "")} MB`;
}

/** Strip path parts and control characters so a filename is safe to send. */
export function cleanFilename(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? "";
  const cleaned = base.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 200);
  return cleaned || "attachment";
}

/** Server-side validation. Sizes are checked when the files are loaded. */
export function validateAttachments(value: unknown): { attachments: OutgoingAttachment[] } | { error: string } {
  if (value === undefined || value === null) return { attachments: [] };
  if (!Array.isArray(value)) return { error: "Invalid attachments" };
  if (value.length > MAX_ATTACHMENT_COUNT) {
    return { error: `You can attach up to ${MAX_ATTACHMENT_COUNT} files` };
  }

  const attachments: OutgoingAttachment[] = [];
  for (const item of value as Partial<OutgoingAttachment>[]) {
    if (!isUploadId(item?.id)) return { error: "Invalid attachment" };
    attachments.push({
      id: item.id,
      filename: cleanFilename(typeof item.filename === "string" ? item.filename : ""),
      contentType:
        typeof item.contentType === "string" && /^[\w.+-]+\/[\w.+-]+$/.test(item.contentType)
          ? item.contentType
          : "application/octet-stream",
    });
  }
  return { attachments };
}
