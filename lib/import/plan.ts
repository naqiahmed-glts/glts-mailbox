import { createHash } from "node:crypto";
import { normalizeSubject, computeThreadId, parseMessageIds } from "@/lib/threading";
import type { EmailDirection } from "@/lib/db/schema";

/** What an IMAP folder says about its messages. */
export type FolderKind = "inbox" | "sent" | "archive" | "trash" | "spam" | "skip";

export type Status = { isRead: boolean; isStarred: boolean; isArchived: boolean; deletedAt: Date | null };

export function folderKind(name: string, flags: string[]): FolderKind {
  const special = flags.map((flag) => flag.toLowerCase());
  if (name.toUpperCase() === "INBOX") return "inbox";
  if (special.includes("\\sent")) return "sent";
  if (special.includes("\\trash")) return "trash";
  if (special.includes("\\junk")) return "spam";
  if (special.includes("\\drafts") || name === "Scheduled") return "skip"; // never sent
  // Archive and folders people made themselves: kept, but out of the inbox.
  return "archive";
}

/** Archive and Trash hold both kinds; there, mail from the owner to others is sent mail. */
export function directionOf(kind: FolderKind, owner: string, from: string, recipients: string[]): EmailDirection {
  if (kind === "sent") return "outbound";
  if (kind === "inbox" || kind === "spam") return "inbound";
  return from === owner && !recipients.includes(owner) ? "outbound" : "inbound";
}

/** Spam and Trash become "deleted": kept in the database, hidden in the app. */
export function statusOf(kind: FolderKind, flags: string[], direction: EmailDirection, received: Date): Status {
  const has = (flag: string) => flags.some((item) => item.toLowerCase() === flag);
  return {
    isRead: direction === "outbound" || has("\\seen"),
    isStarred: has("\\flagged"),
    isArchived: kind === "archive",
    deletedAt: kind === "trash" || kind === "spam" ? received : null,
  };
}

/** One mailbox holding two copies of an email: the most visible one wins. */
export function mergeStatus(a: Status, b: Status): Status {
  const live = [a, b].filter((status) => !status.deletedAt);
  return {
    isRead: a.isRead || b.isRead,
    isStarred: a.isStarred || b.isStarred,
    isArchived: live.length > 0 ? live.every((status) => status.isArchived) : a.isArchived && b.isArchived,
    deletedAt: live.length > 0 ? null : a.deletedAt,
  };
}

/**
 * Identifies the same email across mailboxes. The subject is included because
 * some senders reuse a Message-ID for different emails. The sender's copy and the
 * recipients' copy stay separate rows, as they are for mail sent from the app.
 */
export function emailKey(direction: EmailDirection, messageId: string, subject: string): string {
  return `${direction}\n${messageId}\n${normalizeSubject(subject)}`;
}

/** Stable id, so importing again finds what is already there. */
export function importId(key: string): string {
  return `import:${createHash("sha256").update(key).digest("hex").slice(0, 40)}`;
}

export type ThreadItem = {
  messageId: string;
  inReplyTo: string | null;
  references: string | null;
  createdAt: Date;
  /** Set for emails already stored. */
  threadId?: string;
};

/**
 * Group emails that mention each other's Message-IDs. Looks at all of them at
 * once, so the order of arrival and gaps in a conversation don't matter. Returns
 * the thread id for each item; a stored email's thread id is kept where possible.
 */
export function assignThreads(items: ThreadItem[]): string[] {
  const parent = new Map<string, string>();
  const find = (id: string): string => {
    let root = id;
    while (parent.has(root) && parent.get(root) !== root) root = parent.get(root) as string;
    parent.set(id, root);
    return root;
  };
  for (const item of items) {
    for (const id of [...parseMessageIds(item.references), ...parseMessageIds(item.inReplyTo)]) {
      parent.set(find(id), find(item.messageId));
    }
    if (item.threadId) parent.set(find(`thread:${item.threadId}`), find(item.messageId));
  }

  const oldestFirst = [...items].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
  const chosen = new Map<string, string>();
  for (const item of oldestFirst) {
    const root = find(item.messageId);
    if (item.threadId && !chosen.has(root)) chosen.set(root, item.threadId);
  }
  for (const item of oldestFirst) {
    const root = find(item.messageId);
    if (!chosen.has(root)) chosen.set(root, computeThreadId(item.messageId, item.inReplyTo, item.references));
  }
  return items.map((item) => chosen.get(find(item.messageId)) as string);
}
