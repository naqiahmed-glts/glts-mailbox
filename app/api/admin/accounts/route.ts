import { NextResponse } from "next/server";
import {
  AccountError,
  createAccount,
  getMailboxDomain,
  listAccounts,
  toPublicAccount,
} from "@/lib/db/accounts";
import { recordAudit } from "@/lib/db/audit";
import { isAdminSession, unauthorized } from "@/lib/session";

export async function GET() {
  if (!(await isAdminSession())) return unauthorized();
  const accounts = await listAccounts();
  return NextResponse.json({
    accounts: accounts.map(toPublicAccount),
    domain: getMailboxDomain(),
  });
}

export async function POST(request: Request) {
  if (!(await isAdminSession())) return unauthorized();

  const body = (await request.json()) as { localPart?: string; fromName?: string; password?: string };
  try {
    const account = await createAccount({
      localPart: body.localPart ?? "",
      fromName: body.fromName ?? "",
      password: body.password ?? "",
    });
    await recordAudit(request, "account.created", account.email);
    return NextResponse.json({ account: toPublicAccount(account) }, { status: 201 });
  } catch (error) {
    if (error instanceof AccountError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    throw error;
  }
}
