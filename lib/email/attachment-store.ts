import { createHash } from "node:crypto";
import { mkdir, readFile, rename, stat, writeFile } from "node:fs/promises";
import path from "node:path";

/**
 * Files of imported emails, named by the SHA-256 of their content so a file sent
 * to several people is kept once. They live in a private folder on this computer
 * (ATTACHMENTS_DIR, default .attachments); a hosted deployment needs object
 * storage here instead. Mail received through Resend keeps its files there.
 */
function filePath(hash: string): string {
  if (!/^[0-9a-f]{64}$/.test(hash)) throw new Error("Invalid attachment reference");
  const root = path.resolve(/*turbopackIgnore: true*/ process.env.ATTACHMENTS_DIR || ".attachments");
  return path.join(root, hash.slice(0, 2), hash);
}

export async function saveAttachmentFile(content: Uint8Array): Promise<string> {
  const hash = createHash("sha256").update(content).digest("hex");
  const target = filePath(hash);
  if ((await stat(target).catch(() => null))?.size === content.byteLength) return hash;
  await mkdir(path.dirname(target), { recursive: true, mode: 0o700 });
  await writeFile(`${target}.part`, content, { mode: 0o600 });
  await rename(`${target}.part`, target);
  return hash;
}

/** The file's content, or null when it isn't on this server. */
export async function readAttachmentFile(hash: string): Promise<Buffer | null> {
  try {
    return await readFile(filePath(hash));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}
