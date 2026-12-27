// Email files in the R2 bucket.
//
//   npm run files -- check    try the bucket and its key with a small test file
//   npm run files -- upload   copy the files on this computer to the bucket
//   npm run files -- backup   copy files from the bucket to this computer
//
// Safe to repeat: files already copied are skipped, and nothing is deleted
// (except check's own test file).
import { randomBytes } from "node:crypto";
import { readdir } from "node:fs/promises";
import path from "node:path";
import { db } from "../lib/db";
import { describeDatabase } from "../lib/db/config";
import { emails } from "../lib/db/schema";
import { fileKey, hashOf } from "../lib/email/attachment-store";
import { folderStorage, r2Storage, type FileStorage } from "../lib/email/file-storage";
import { storedFiles } from "../lib/email/queries";
import { getStorageConfig } from "../lib/storage-config";

const AT_ONCE = 6;
const TRIES = 5;

/** A long copy meets the odd dropped connection. Every step is safe to repeat. */
async function retry<T>(run: () => Promise<T>): Promise<T> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await run();
    } catch (error) {
      if (attempt === TRIES) throw error;
      await new Promise((resolve) => setTimeout(resolve, 1000 * 2 ** (attempt - 1)));
    }
  }
}

async function copy(hashes: string[], from: FileStorage, to: FileStorage) {
  const waiting = [...hashes];
  const problems: string[] = [];
  let copied = 0;
  let present = 0;
  let bytes = 0;
  async function worker() {
    for (let hash = waiting.pop(); hash; hash = waiting.pop()) {
      const key = fileKey(hash);
      try {
        if ((await retry(() => to.size(key))) !== null) {
          present += 1;
          continue;
        }
        const content = await retry(() => from.read(key));
        if (!content) throw new Error("not found");
        if (hashOf(content) !== hash) throw new Error("content is damaged");
        await retry(() => to.write(key, content));
        if ((await retry(() => to.size(key))) !== content.byteLength) throw new Error("not stored completely");
        copied += 1;
        bytes += content.byteLength;
      } catch (error) {
        problems.push(`${hash.slice(0, 12)}…: ${error instanceof Error ? error.message : error}`);
      }
    }
  }
  await Promise.all(Array.from({ length: AT_ONCE }, worker));
  console.log(`${hashes.length} files: ${copied} copied (${(bytes / 1e6).toFixed(1)} MB), ${present} already there, ${problems.length} failed`);
  if (problems.length > 0) throw new Error(problems.slice(0, 20).join("\n"));
}

async function check(bucket: FileStorage) {
  const key = `uploads/check/${crypto.randomUUID()}`;
  const content = randomBytes(64);
  const { links } = bucket;
  if (!links) throw new Error("No links");
  const step = async (name: string, run: () => Promise<boolean>) => {
    if (!(await run())) throw new Error(`Failed: ${name}`);
    console.log(`OK  ${name}`);
  };
  try {
    await step("save and read a file", async () => {
      await bucket.write(key, content);
      return (await bucket.size(key)) === 64 && content.equals((await bucket.read(key)) ?? Buffer.alloc(0));
    });
    await step("download link, with the file name", async () => {
      const disposition = "attachment; filename*=UTF-8''test%20file.pdf";
      const response = await fetch(await links.download(key, { contentType: "application/octet-stream", disposition }));
      return response.headers.get("content-disposition") === disposition && content.equals(Buffer.from(await response.arrayBuffer()));
    });
    await step("upload link", async () => (await fetch(await links.upload(key, 5), { method: "PUT", body: "hello" })).ok);
    await step("upload link refuses a bigger file", async () => !(await fetch(await links.upload(key, 5), { method: "PUT", body: "too long" })).ok);
    await step("no access without a link", async () => !(await fetch((await links.upload(key, 5)).split("?")[0])).ok);
    const origin = process.argv[3];
    if (origin) {
      await step(`browser uploads from ${origin}`, async () => {
        const headers = { Origin: origin, "Access-Control-Request-Method": "PUT", "Access-Control-Request-Headers": "content-type" };
        const response = await fetch(await links.upload(key, 5), { method: "OPTIONS", headers });
        return response.ok && ["*", origin].includes(response.headers.get("access-control-allow-origin") ?? "");
      });
    }
  } finally {
    await bucket.remove(key);
  }
}

async function main() {
  const command = process.argv[2];
  if (!["check", "upload", "backup"].includes(command)) throw new Error("Usage: npm run files -- <check [app address] | upload | backup>");
  const config = getStorageConfig();
  if (!config) throw new Error("Set the R2_* values in .env first (see .env.example)");
  process.umask(0o077);
  const bucket = r2Storage(config);
  const folder = folderStorage();
  console.log(`Bucket: ${config.bucket}`);

  if (command === "check") return check(bucket);
  if (command === "upload") {
    const root = path.resolve(process.env.ATTACHMENTS_DIR || ".attachments");
    const names = (await readdir(root, { recursive: true })).map((name) => path.basename(name));
    return copy(names.filter((name) => /^[0-9a-f]{64}$/.test(name)), folder, bucket);
  }
  // The database says which files belong to emails, so a file that is gone is noticed.
  console.log(`Database: ${describeDatabase()}`);
  const rows = await db.select({ attachments: emails.attachments, inlineImages: emails.inlineImages }).from(emails);
  return copy([...new Set(rows.flatMap((row) => storedFiles(row).map((item) => item.file as string)))], bucket, folder);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
