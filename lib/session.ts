import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import {
  ADMIN_COOKIE_NAME,
  COOKIE_NAME,
  verifyAdminSessionToken,
  verifyStaffSessionToken,
} from "@/lib/auth";
import { getAccountById } from "@/lib/db/accounts";
import { getCurrentAdminSessionId } from "@/lib/db/admin-state";
import type { Account } from "@/lib/db/schema";

/** The signed-in staff account, or null if the session is missing, stale, or the account is inactive. */
export async function getCurrentAccount(): Promise<Account | null> {
  const store = await cookies();
  const session = await verifyStaffSessionToken(store.get(COOKIE_NAME)?.value);
  if (!session) return null;

  const account = await getAccountById(session.accountId);
  if (!account || !account.isActive || account.sessionVersion !== session.version) return null;
  return account;
}

/**
 * "superseded" means a valid admin cookie whose session was replaced by a newer
 * sign-in on another browser (only one admin session is allowed at a time).
 */
export async function getAdminSessionStatus(): Promise<"active" | "none" | "superseded"> {
  const store = await cookies();
  const session = await verifyAdminSessionToken(store.get(ADMIN_COOKIE_NAME)?.value);
  if (!session) return "none";
  return (await getCurrentAdminSessionId()) === session.sessionId ? "active" : "superseded";
}

export async function isAdminSession(): Promise<boolean> {
  return (await getAdminSessionStatus()) === "active";
}

export function unauthorized() {
  return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
}
