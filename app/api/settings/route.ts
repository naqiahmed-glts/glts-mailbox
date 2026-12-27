import { NextResponse } from "next/server";
import { updateAccountProfile } from "@/lib/db/accounts";
import type { Account } from "@/lib/db/schema";
import { getCurrentAccount, unauthorized } from "@/lib/session";

function toSettings(account: Account) {
  return {
    id: account.id,
    fromName: account.fromName,
    // Read-only: the From address is the account's own and is managed by the admin.
    fromEmail: account.email,
    signatureHtml: account.signatureHtml,
    forwardTo: account.forwardTo,
    forwardPending: account.forwardPending,
  };
}

export async function GET() {
  const account = await getCurrentAccount();
  if (!account) return unauthorized();
  return NextResponse.json({ settings: toSettings(account) });
}

export async function PUT(request: Request) {
  const account = await getCurrentAccount();
  if (!account) return unauthorized();

  const body = (await request.json()) as {
    fromName?: string;
    signatureHtml?: string;
  };

  const updated = await updateAccountProfile(account.id, {
    fromName: body.fromName ?? "",
    signatureHtml: body.signatureHtml ?? "",
  });
  if (!updated) return unauthorized();

  return NextResponse.json({ settings: toSettings(updated) });
}
