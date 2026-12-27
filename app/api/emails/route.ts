import { and, desc, eq, isNotNull, isNull, not } from "drizzle-orm";
import { NextResponse } from "next/server";
import { hasAttachmentsJson } from "@/lib/attachments";
import { db } from "@/lib/db";
import { emails, emailStates } from "@/lib/db/schema";
import { inMailbox } from "@/lib/email/mailboxes";
import { mailboxStatus, stateOf, withState } from "@/lib/email/state";
import { getCurrentAccount, unauthorized } from "@/lib/session";
import { buildSearchFilterFromQuery } from "@/lib/search/build-filter";
import type { InboxView } from "@/lib/types";
import { parseJsonArray } from "@/lib/utils";

export async function GET(request: Request) {
  const account = await getCurrentAccount();
  if (!account) return unauthorized();

  const { searchParams } = new URL(request.url);
  const q = searchParams.get("q")?.trim();
  const view = (searchParams.get("view") ?? "inbox") as InboxView;

  const viewFilter =
    view === "sent"
      ? eq(emails.direction, "outbound")
      : view === "starred"
        ? mailboxStatus.isStarred
        : view === "archived"
          ? mailboxStatus.isArchived
          : view === "trash"
            ? undefined
            : and(eq(emails.direction, "inbound"), not(mailboxStatus.isArchived));

  const deletedFilter = view === "trash" ? isNotNull(mailboxStatus.deletedAt) : isNull(mailboxStatus.deletedAt);
  const searchFilter = q ? buildSearchFilterFromQuery(q, mailboxStatus) : undefined;

  // Everything the list shows, but not the bodies: they are large and unused here.
  const rows = await db
    .select({
      email: {
        id: emails.id,
        threadId: emails.threadId,
        direction: emails.direction,
        from: emails.from,
        to: emails.to,
        subject: emails.subject,
        snippet: emails.snippet,
        attachments: emails.attachments,
        isRead: emails.isRead,
        isStarred: emails.isStarred,
        isArchived: emails.isArchived,
        deletedAt: emails.deletedAt,
        createdAt: emails.createdAt,
      },
      state: emailStates,
    })
    .from(emails)
    .leftJoin(emailStates, stateOf(account.email))
    .where(and(inMailbox(account.email), deletedFilter, viewFilter, searchFilter))
    .orderBy(desc(emails.createdAt));
  const allEmails = rows.map((row) => withState(row.email, row.state));

  const threadMap = new Map<
    string,
    {
      threadId: string;
      latestEmail: (typeof allEmails)[number];
      unreadCount: number;
      messageCount: number;
      isStarred: boolean;
      isArchived: boolean;
      hasAttachments: boolean;
    }
  >();

  for (const email of allEmails) {
    const existing = threadMap.get(email.threadId);
    const attached = hasAttachmentsJson(email.attachments);

    if (!existing) {
      threadMap.set(email.threadId, {
        threadId: email.threadId,
        latestEmail: email,
        unreadCount: email.isRead ? 0 : 1,
        messageCount: 1,
        isStarred: email.isStarred,
        isArchived: email.isArchived,
        hasAttachments: attached,
      });
      continue;
    }

    existing.messageCount += 1;
    if (!email.isRead) existing.unreadCount += 1;
    if (email.isStarred) existing.isStarred = true;
    if (email.isArchived) existing.isArchived = true;
    if (attached) existing.hasAttachments = true;
  }

  const threads = Array.from(threadMap.values()).sort(
    (a, b) => b.latestEmail.createdAt.getTime() - a.latestEmail.createdAt.getTime(),
  );

  return NextResponse.json({
    threads: threads.map(
      ({
        threadId,
        latestEmail,
        unreadCount,
        messageCount,
        isStarred,
        isArchived,
        hasAttachments,
      }) => ({
        threadId,
        id: latestEmail.id,
        subject: latestEmail.subject,
        from: latestEmail.from,
        to: parseJsonArray(latestEmail.to),
        snippet: latestEmail.snippet,
        createdAt: latestEmail.createdAt.toISOString(),
        isRead: unreadCount === 0,
        isStarred,
        isArchived,
        hasAttachments,
        unreadCount,
        messageCount,
        direction: latestEmail.direction,
      }),
    ),
  });
}
