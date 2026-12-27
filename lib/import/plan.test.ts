import assert from "node:assert/strict";
import test from "node:test";
import { assignThreads, directionOf, emailKey, folderKind, mergeStatus, statusOf } from "./plan";

const at = (day: number) => new Date(Date.UTC(2026, 0, day));

test("folders map to a kind, whatever they are called", () => {
  assert.equal(folderKind("INBOX", []), "inbox");
  assert.equal(folderKind("Gesendet", ["\\HasNoChildren", "\\Sent"]), "sent");
  assert.equal(folderKind("Spam", ["\\Junk"]), "spam");
  assert.equal(folderKind("Drafts", ["\\Drafts"]), "skip");
  assert.equal(folderKind("Customers", []), "archive");
});

test("mail to yourself in the inbox is received mail; your mail to others in Trash is sent mail", () => {
  assert.equal(directionOf("inbox", "a@x.co", "a@x.co", ["a@x.co"]), "inbound");
  assert.equal(directionOf("trash", "a@x.co", "a@x.co", ["b@x.co"]), "outbound");
  assert.equal(directionOf("trash", "a@x.co", "a@x.co", ["a@x.co"]), "inbound");
  assert.equal(directionOf("archive", "a@x.co", "b@x.co", ["a@x.co"]), "inbound");
});

test("status follows the folder and flags", () => {
  const now = at(1);
  assert.deepEqual(statusOf("inbox", ["\\Seen", "\\Flagged"], "inbound", now), {
    isRead: true, isStarred: true, isArchived: false, deletedAt: null,
  });
  assert.equal(statusOf("sent", [], "outbound", now).isRead, true);
  assert.equal(statusOf("archive", [], "inbound", now).isArchived, true);
  assert.equal(statusOf("spam", [], "inbound", now).deletedAt, now);
});

test("two copies in one mailbox: the visible one wins", () => {
  const inbox = statusOf("inbox", [], "inbound", at(1));
  const trash = statusOf("trash", ["\\Seen"], "inbound", at(1));
  assert.deepEqual(mergeStatus(trash, inbox), { isRead: true, isStarred: false, isArchived: false, deletedAt: null });
  assert.equal(mergeStatus(trash, trash).deletedAt?.getTime(), at(1).getTime());
});

test("a reused Message-ID with another subject is another email", () => {
  assert.equal(emailKey("inbound", "<1>", "Re: Hello"), emailKey("inbound", "<1>", "hello"));
  assert.notEqual(emailKey("inbound", "<1>", "Hello"), emailKey("inbound", "<1>", "Invoice"));
  assert.notEqual(emailKey("inbound", "<1>", "Hello"), emailKey("outbound", "<1>", "Hello"));
});

test("conversations are joined through missing messages and in any order", () => {
  const item = (messageId: string, day: number, references: string | null, threadId?: string) => ({
    messageId, inReplyTo: null, references, createdAt: at(day), threadId,
  });
  // 3 and 2 both mention <gone>, which was never stored; 4 is unrelated.
  const [three, two, four] = assignThreads([item("<3>", 3, "<gone> <2>"), item("<2>", 2, "<gone>"), item("<4>", 4, null)]);
  assert.equal(three, two);
  assert.notEqual(four, two);
  // A stored thread keeps its id when an older message joins it.
  assert.deepEqual(assignThreads([item("<b>", 5, "<a>", "T1"), item("<a>", 1, null)]), ["T1", "T1"]);
});
