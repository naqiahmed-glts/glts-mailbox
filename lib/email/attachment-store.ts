import { createHash } from "node:crypto";
import { getFileStorage, type FileStorage } from "./file-storage";

// Files of emails, named by the SHA-256 of their content so a file sent to several
// people is kept once. See file-storage.ts for where they live.

export function fileKey(hash: string): string {
  if (!/^[0-9a-f]{64}$/.test(hash)) throw new Error("Invalid attachment reference");
  return `${hash.slice(0, 2)}/${hash}`;
}

export function hashOf(content: Uint8Array): string {
  return createHash("sha256").update(content).digest("hex");
}

export async function saveAttachmentFile(content: Uint8Array, storage: FileStorage = getFileStorage()): Promise<string> {
  const hash = hashOf(content);
  const key = fileKey(hash);
  if ((await storage.size(key)) !== content.byteLength) await storage.write(key, content);
  return hash;
}

/** The file's content, or null when it isn't in the storage. */
export function readAttachmentFile(hash: string): Promise<Buffer | null> {
  return getFileStorage().read(fileKey(hash));
}
