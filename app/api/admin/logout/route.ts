import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { ADMIN_COOKIE_NAME, sessionCookieOptions, verifyAdminSessionToken } from "@/lib/auth";
import { endAdminSession } from "@/lib/db/admin-state";
import { recordAudit } from "@/lib/db/audit";

export async function POST(request: Request) {
  const session = await verifyAdminSessionToken((await cookies()).get(ADMIN_COOKIE_NAME)?.value);
  if (session) {
    await endAdminSession(session.sessionId);
    await recordAudit(request, "admin.logout");
  }

  const response = NextResponse.json({ ok: true });
  response.cookies.set(ADMIN_COOKIE_NAME, "", sessionCookieOptions(0));
  return response;
}
