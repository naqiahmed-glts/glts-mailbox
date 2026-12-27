import { NextResponse } from "next/server";
import { applyEmailStar } from "@/lib/email/actions";
import {
  getMailboxEmail,
  getThreadEmails,
  markThreadRead,
  markThreadUnread,
  serializeEmail,
} from "@/lib/email/queries";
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
    thread: threadEmails.map(serializeEmail),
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

  if (body.isRead === true) {
    await markThreadRead(email.threadId, account.email);
  } else if (body.isRead === false) {
    await markThreadUnread(email.threadId, account.email);
  }

  if (typeof body.isStarred === "boolean") {
    await applyEmailStar(id, body.isStarred, account.email);
  }

  const updated = await getMailboxEmail(id, account.email);

  return NextResponse.json({ email: updated ? serializeEmail(updated) : null });
}
