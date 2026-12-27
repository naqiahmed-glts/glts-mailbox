import { NextResponse } from "next/server";
import { COOKIE_NAME, createStaffSessionToken, getSessionMaxAge, sessionCookieOptions } from "@/lib/auth";
import { AccountError, recordFailedPasswordAttempt, setAccountPassword } from "@/lib/db/accounts";
import { verifyPasswordHash } from "@/lib/password";
import { getCurrentAccount, unauthorized } from "@/lib/session";

/** Signed-in user changes their own password; requires the current one. */
export async function POST(request: Request) {
  const account = await getCurrentAccount();
  if (!account) return unauthorized();

  const body = (await request.json()) as { currentPassword?: unknown; newPassword?: unknown };
  const currentPassword = typeof body.currentPassword === "string" ? body.currentPassword : "";
  const newPassword = typeof body.newPassword === "string" ? body.newPassword : "";

  if (!(await verifyPasswordHash(currentPassword, account.passwordHash))) {
    const remaining = await recordFailedPasswordAttempt(account.id);
    if (remaining === 0) {
      // Too many wrong guesses: every session (including this one) was invalidated.
      const response = NextResponse.json(
        { error: "Too many incorrect attempts. You've been signed out.", signedOut: true },
        { status: 401 },
      );
      response.cookies.set(COOKIE_NAME, "", sessionCookieOptions(0));
      return response;
    }
    return NextResponse.json(
      {
        error: `Current password is incorrect. ${remaining} ${remaining === 1 ? "attempt" : "attempts"} left before you're signed out.`,
      },
      { status: 400 },
    );
  }
  if (newPassword === currentPassword) {
    return NextResponse.json({ error: "Choose a password different from your current one" }, { status: 400 });
  }

  try {
    // Bumps the session version, which signs out every other device.
    const updated = await setAccountPassword(account.id, newPassword);
    if (!updated) return unauthorized();

    // Keep this browser signed in with a session for the new version.
    const response = NextResponse.json({ ok: true });
    response.cookies.set(
      COOKIE_NAME,
      await createStaffSessionToken(updated.id, updated.sessionVersion),
      sessionCookieOptions(getSessionMaxAge()),
    );
    return response;
  } catch (error) {
    if (error instanceof AccountError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    throw error;
  }
}
