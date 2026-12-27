import { NextResponse } from "next/server";
import {
  AccountError,
  deleteAccount,
  setAccountActive,
  setAccountPassword,
  toPublicAccount,
} from "@/lib/db/accounts";
import { recordAudit } from "@/lib/db/audit";
import { isAdminSession, unauthorized } from "@/lib/session";

type RouteContext = {
  params: Promise<{ id: string }>;
};

export async function PATCH(request: Request, context: RouteContext) {
  if (!(await isAdminSession())) return unauthorized();
  const { id } = await context.params;
  const body = (await request.json()) as { password?: string; isActive?: boolean };

  try {
    let account;
    if (typeof body.password === "string") {
      account = await setAccountPassword(id, body.password);
    } else if (typeof body.isActive === "boolean") {
      account = await setAccountActive(id, body.isActive);
    } else {
      return NextResponse.json({ error: "Nothing to update" }, { status: 400 });
    }

    if (!account) {
      return NextResponse.json({ error: "Account not found" }, { status: 404 });
    }
    await recordAudit(
      request,
      typeof body.password === "string"
        ? "account.password_reset"
        : account.isActive
          ? "account.activated"
          : "account.deactivated",
      account.email,
    );
    return NextResponse.json({ account: toPublicAccount(account) });
  } catch (error) {
    if (error instanceof AccountError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    throw error;
  }
}

export async function DELETE(request: Request, context: RouteContext) {
  if (!(await isAdminSession())) return unauthorized();
  const { id } = await context.params;

  const email = await deleteAccount(id);
  if (!email) {
    return NextResponse.json({ error: "Account not found" }, { status: 404 });
  }
  await recordAudit(request, "account.deleted", email);
  return NextResponse.json({ ok: true });
}
