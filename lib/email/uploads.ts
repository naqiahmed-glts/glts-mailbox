import { MAX_ATTACHMENT_BYTES, formatBytes, isUploadId, type OutgoingAttachment } from "@/lib/outgoing-attachments";
import { saveAttachmentFile } from "./attachment-store";
import { getFileStorage } from "./file-storage";

// Files picked for an outgoing email. The browser sends them straight to the
// storage under uploads/<account>/<id>, because Vercel rejects requests over
// 4.5 MB. The key always holds the signed-in account's id, so nobody can attach
// someone else's upload. Unsent ones are cleaned up by a rule on the bucket.

export class UploadError extends Error {}

function uploadKey(accountId: string, id: string): string {
  if (!isUploadId(id)) throw new UploadError("Invalid attachment");
  return `uploads/${accountId}/${id}`;
}

export async function createUpload(accountId: string, size: number): Promise<{ id: string; url: string }> {
  const id = crypto.randomUUID();
  const { links } = getFileStorage();
  return { id, url: links ? await links.upload(uploadKey(accountId, id), size) : `/api/uploads/${id}` };
}

/** Local development only: the app itself receives the file. */
export async function receiveUpload(accountId: string, id: string, content: Uint8Array): Promise<void> {
  await getFileStorage().write(uploadKey(accountId, id), content);
}

export type LoadedAttachment = { filename: string; contentType: string; content: Buffer; file: string };

/** Load the files for sending and keep them with the sent email. */
export async function loadUploads(accountId: string, items: OutgoingAttachment[]): Promise<LoadedAttachment[]> {
  const storage = getFileStorage();
  const loaded: LoadedAttachment[] = [];
  let total = 0;
  for (const { id, filename, contentType } of items) {
    const content = await storage.read(uploadKey(accountId, id));
    if (!content) throw new UploadError(`${filename} is no longer available. Remove it and attach it again.`);
    total += content.byteLength;
    if (total > MAX_ATTACHMENT_BYTES) {
      throw new UploadError(`Attachments can't exceed ${formatBytes(MAX_ATTACHMENT_BYTES)} in total`);
    }
    loaded.push({ filename, contentType, content, file: await saveAttachmentFile(content, storage) });
  }
  return loaded;
}

export async function removeUploads(accountId: string, items: OutgoingAttachment[]): Promise<void> {
  const storage = getFileStorage();
  await Promise.all(items.map(({ id }) => storage.remove(uploadKey(accountId, id))));
}
