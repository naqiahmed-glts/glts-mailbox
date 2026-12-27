// Imports mailbox backups made by titan-backup/backup.py into the database in .env.
//
//   npm run import:mail -- <backup data folder> [--dry-run]
//
// Safe to repeat: emails already stored are not added again, and what people did
// in the app (read, archive, delete) is never overwritten.
import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { eq } from "drizzle-orm";
import { db } from "../lib/db";
import { describeDatabase } from "../lib/db/config";
import { emails, emailStates, type NewEmail } from "../lib/db/schema";
import { parseMessage, storeFiles } from "../lib/import/message";
import {
  assignThreads,
  directionOf,
  emailKey,
  folderKind,
  importId,
  mergeStatus,
  statusOf,
  type Status,
  type ThreadItem,
} from "../lib/import/plan";
import { getStorageConfig } from "../lib/storage-config";
import { makeSnippet } from "../lib/utils";

type Manifest = {
  account: string;
  complete: boolean;
  folders: {
    name: string;
    flags: string[];
    messages: { file: string; sha256: string; flags: string[]; received: string | null }[];
  }[];
};

type Imported = {
  email: Omit<NewEmail, "threadId"> & ThreadItem & { id: string };
  owners: Map<string, Status>;
};

const BATCH = 25;

async function readManifests(root: string): Promise<Manifest[]> {
  const entries = await readdir(root, { withFileTypes: true });
  const manifests: Manifest[] = [];
  for (const entry of entries.filter((item) => item.isDirectory()).sort((a, b) => a.name.localeCompare(b.name))) {
    const manifest = JSON.parse(await readFile(path.join(root, entry.name, "manifest.json"), "utf8")) as Manifest;
    if (manifest.account !== entry.name) throw new Error(`${entry.name}: the manifest is for ${manifest.account}`);
    if (!manifest.complete) throw new Error(`${entry.name}: the backup is not complete. Run backup.py again first.`);
    manifests.push(manifest);
  }
  if (manifests.length === 0) throw new Error(`No mailbox backups in ${root}`);
  return manifests;
}

async function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes("--dry-run");
  const root = args.find((arg) => !arg.startsWith("--"));
  if (!root) throw new Error("Usage: npm run import:mail -- <backup data folder> [--dry-run]");
  // Without R2 the files stay on this computer, where a hosted app can't reach them.
  const storage = getStorageConfig();
  if (!describeDatabase().startsWith("file:") && !storage) {
    throw new Error(`Set the R2_* values before importing into a hosted database (${describeDatabase()})`);
  }
  process.umask(0o077);
  console.log(`Files: ${storage ? `R2 bucket ${storage.bucket}` : "folder on this computer"}`);
  console.log(`Database: ${describeDatabase()}${dryRun ? " (dry run, nothing is saved)" : ""}`);

  const found = new Map<string, Imported>();
  for (const { account: owner, folders } of await readManifests(path.resolve(root))) {
    let copies = 0;
    let skipped = 0;
    for (const folder of folders) {
      const kind = folderKind(folder.name, folder.flags);
      if (kind === "skip") {
        skipped += folder.messages.length;
        continue;
      }
      for (const entry of folder.messages) {
        const raw = await readFile(path.join(root, owner, entry.file));
        const sha = createHash("sha256").update(raw).digest("hex");
        if (sha !== entry.sha256) throw new Error(`${owner}: ${entry.file} differs from the backup's checksum`);
        const received = new Date(entry.received ?? "");
        if (Number.isNaN(received.getTime())) throw new Error(`${owner}: ${entry.file} has no usable date`);

        const mail = await parseMessage(raw).catch((error) => {
          throw new Error(`${owner}: ${entry.file} could not be read: ${error instanceof Error ? error.message : error}`);
        });
        const direction = directionOf(kind, owner, mail.fromAddress, mail.recipients);
        const status = statusOf(kind, entry.flags, direction, received);
        const messageId = mail.messageId ?? `<import-${sha.slice(0, 32)}@${owner.split("@")[1]}>`;
        const key = emailKey(direction, messageId, mail.subject);
        copies += 1;

        const seen = found.get(key);
        if (seen) {
          const mine = seen.owners.get(owner);
          seen.owners.set(owner, mine ? mergeStatus(mine, status) : status);
          if (received < seen.email.createdAt) seen.email.createdAt = received;
          continue;
        }

        const files = await storeFiles(mail, dryRun ? async () => "" : undefined);
        found.set(key, {
          owners: new Map([[owner, status]]),
          email: {
            id: crypto.randomUUID(),
            resendId: importId(key),
            direction,
            messageId,
            inReplyTo: mail.inReplyTo,
            references: mail.references,
            from: mail.from,
            to: JSON.stringify(mail.to),
            cc: JSON.stringify(mail.cc),
            bcc: JSON.stringify(mail.bcc),
            subject: mail.subject,
            html: mail.html,
            text: mail.text,
            snippet: makeSnippet(mail.html, mail.text),
            attachments: JSON.stringify(files.attachments),
            inlineImages: files.inlineImages.length > 0 ? JSON.stringify(files.inlineImages) : null,
            createdAt: received,
          },
        });
      }
    }
    console.log(`${owner}: ${copies} emails read${skipped ? `, ${skipped} drafts skipped` : ""}`);
  }

  const stored = await db
    .select({
      id: emails.id,
      direction: emails.direction,
      messageId: emails.messageId,
      inReplyTo: emails.inReplyTo,
      references: emails.references,
      subject: emails.subject,
      threadId: emails.threadId,
      mailboxes: emails.mailboxes,
      createdAt: emails.createdAt,
    })
    .from(emails);
  // Also matches mail that arrived through Resend, so nothing is stored twice.
  const storedByKey = new Map(stored.map((row) => [emailKey(row.direction, row.messageId, row.subject), row]));
  const fresh = [...found].filter(([key]) => !storedByKey.has(key)).map(([, item]) => item);
  const threads = assignThreads([...stored, ...fresh.map((item) => item.email)]);

  const conversations = new Set(threads).size;
  console.log(`${fresh.length} emails to add, ${found.size - fresh.length} already stored, ${conversations} conversations`);
  if (dryRun) return;

  const writes = [];
  for (const [index, row] of stored.entries()) {
    if (threads[index] !== row.threadId) {
      writes.push(db.update(emails).set({ threadId: threads[index] }).where(eq(emails.id, row.id)));
    }
  }
  for (const [index, { owners, email }] of fresh.entries()) {
    writes.push(
      db.insert(emails).values({
        ...email,
        threadId: threads[stored.length + index],
        mailboxes: ` ${[...owners.keys()].join(" ")} `,
      }),
    );
  }
  for (const [key, item] of found) {
    const existing = storedByKey.get(key);
    const emailId = existing?.id ?? item.email.id;
    if (existing) {
      const current = (existing.mailboxes ?? "").trim().split(/\s+/).filter(Boolean);
      const all = [...new Set([...current, ...item.owners.keys()])];
      if (all.length > current.length) {
        writes.push(db.update(emails).set({ mailboxes: ` ${all.join(" ")} ` }).where(eq(emails.id, emailId)));
      }
    }
    for (const [mailbox, status] of item.owners) {
      writes.push(db.insert(emailStates).values({ emailId, mailbox, ...status }).onConflictDoNothing());
    }
  }
  for (let start = 0; start < writes.length; start += BATCH) {
    const [first, ...rest] = writes.slice(start, start + BATCH);
    await db.batch([first, ...rest]);
  }
  console.log("Done");
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  if (error instanceof Error && error.cause) console.error("Cause:", error.cause);
  process.exitCode = 1;
});
