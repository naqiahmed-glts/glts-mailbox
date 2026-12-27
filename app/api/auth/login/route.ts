import { NextResponse } from "next/server";
import {
  COOKIE_NAME,
  createStaffSessionToken,
  getSessionMaxAge,
  sessionCookieOptions,
} from "@/lib/auth";
import { getAccountByEmail, resetFailedPasswordAttempts } from "@/lib/db/accounts";
import { verifyPasswordHash } from "@/lib/password";
import { captchaErrorMessage, verifyCaptcha } from "@/lib/captcha";

// Hash of a random password, compared against when the account doesn't exist so
// response time doesn't reveal which addresses have accounts.
const DUMMY_HASH =
  "scrypt$00000000000000000000000000000000$" + "0".repeat(128);

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      email?: string;
      password?: string;
      captcha?: { token?: unknown; choice?: unknown };
    };

    // Bots that can't solve the shape check never get to try a password.
    const captcha = await verifyCaptcha(body.captcha, "staff");
    if (captcha !== "ok") {
      return NextResponse.json({ error: captchaErrorMessage(captcha), captchaFailed: true }, { status: 400 });
    }
    if (!body.email || !body.password) {
      return NextResponse.json({ error: "Invalid email or password" }, { status: 401 });
    }

    const account = await getAccountByEmail(body.email);
    const passwordOk = await verifyPasswordHash(body.password, account?.passwordHash ?? DUMMY_HASH);

    if (!account || !passwordOk) {
      return NextResponse.json({ error: "Invalid email or password" }, { status: 401 });
    }
    if (!account.isActive) {
      return NextResponse.json(
        { error: "This account has been deactivated. Contact your administrator." },
        { status: 403 },
      );
    }

    // A fresh sign-in proves the password, so start the change-password counter over.
    if (account.failedPasswordAttempts > 0) await resetFailedPasswordAttempts(account.id);

    const token = await createStaffSessionToken(account.id, account.sessionVersion);
    const response = NextResponse.json({ ok: true });
    response.cookies.set(COOKIE_NAME, token, sessionCookieOptions(getSessionMaxAge()));
    return response;
  } catch (error) {
    // Details go to the server log only; the response must not leak queries or config.
    console.error("Login failed:", error);
    return NextResponse.json(
      { error: "Sign-in is temporarily unavailable. Please try again shortly." },
      { status: 500 },
    );
  }
}
