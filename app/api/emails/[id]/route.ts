import { NextResponse } from "next/server";
import { applyThreadAction } from "@/lib/email/actions";
import {
  getMailboxEmail,
  getThreadEmails,
  serializeEmail,
} from "@/lib/email/queries";
import { updateTrashedState } from "@/lib/email/state";
import { getCurrentAccount, unauthorized } from "@/lib/session";

type RouteContext = {
  params: Promise<{ id: string }>;
};

export async function GET(_request: Request, context: RouteContext) {
  const account = await getCurrentAccount();
  if (!account) return unauthorized();
  const { id } = await context.params;

  const email = await getMailboxEmail(id, account.email);

  if (!email) {
    return NextResponse.json({ error: "Email not found" }, { status: 404 });
  }

  const threadEmails = await getThreadEmails(email.threadId, account.email);

  return NextResponse.json({
    email: serializeEmail(email),
    // From the inbox: the messages this person kept. From Trash: the ones they deleted.
    thread: threadEmails.filter((item) => Boolean(item.deletedAt) === Boolean(email.deletedAt)).map(serializeEmail),
  });
}

export async function PATCH(request: Request, context: RouteContext) {
  const account = await getCurrentAccount();
  if (!account) return unauthorized();
  const { id } = await context.params;
  const body = (await request.json()) as {
    isRead?: boolean;
    isStarred?: boolean;
  };

  const email = await getMailboxEmail(id, account.email);

  if (!email) {
    return NextResponse.json({ error: "Email not found" }, { status: 404 });
  }

  if (typeof body.isRead === "boolean") {
    const action = body.isRead ? "read" : "unread";
    // Reading something in Trash must not mark the rest of the conversation in the inbox.
    if (email.deletedAt) await updateTrashedState(email.threadId, action, account.email);
    else await applyThreadAction([email.threadId], action, account.email);
  }

  if (typeof body.isStarred === "boolean") {
    await applyThreadAction([email.threadId], body.isStarred ? "star" : "unstar", account.email);
  }

  const updated = await getMailboxEmail(id, account.email);

  return NextResponse.json({ email: updated ? serializeEmail(updated) : null });
}
