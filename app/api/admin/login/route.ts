import { NextResponse } from "next/server";
import {
  ADMIN_COOKIE_NAME,
  createAdminSessionToken,
  getAdminSessionMaxAge,
  sessionCookieOptions,
  verifyAdminCredentials,
} from "@/lib/auth";
import {
  getAdminLoginGate,
  recordFailedAdminLogin,
  resetAdminLoginFailures,
  startAdminSession,
} from "@/lib/db/admin-state";
import { recordAudit } from "@/lib/db/audit";
import { captchaErrorMessage, verifyCaptcha } from "@/lib/captcha";

function minutesUntil(until: Date): number {
  return Math.max(1, Math.ceil((until.getTime() - Date.now()) / 60_000));
}

function lockedResponse(until: Date) {
  const minutes = minutesUntil(until);
  return NextResponse.json(
    {
      error: `Admin login is locked after too many incorrect attempts. Try again in ${minutes} ${minutes === 1 ? "minute" : "minutes"}.`,
    },
    { status: 429, headers: { "Retry-After": String(minutes * 60) } },
  );
}

export async function POST(request: Request) {
  try {
    // Attempts during a lock aren't checked or logged, so hammering a locked
    // login can't fill the audit log.
    const gate = await getAdminLoginGate();
    if (gate.locked) return lockedResponse(gate.until);

    const body = (await request.json()) as {
      email?: string;
      password?: string;
      captcha?: { token?: unknown; choice?: unknown };
    };

    // Bots that can't solve the shape check never get to try a password.
    const captcha = await verifyCaptcha(body.captcha, "admin");
    if (captcha !== "ok") {
      return NextResponse.json({ error: captchaErrorMessage(captcha), captchaFailed: true }, { status: 400 });
    }

    if (!body.email || !body.password || !verifyAdminCredentials(body.email, body.password)) {
      const result = await recordFailedAdminLogin();
      const attempted = typeof body.email === "string" ? body.email.trim().slice(0, 200) : null;
      await recordAudit(request, "admin.login_failed", attempted);
      if (result.locked) {
        await recordAudit(request, "admin.locked");
        return lockedResponse(result.until);
      }
      return NextResponse.json(
        {
          error: `Invalid email or password. ${result.remaining} ${result.remaining === 1 ? "attempt" : "attempts"} left before admin login is locked for ${result.nextLockMinutes} minutes.`,
        },
        { status: 401 },
      );
    }

    await resetAdminLoginFailures();
    await recordAudit(request, "admin.login");
    // Replaces any previous admin session, signing out other browsers.
    const token = await createAdminSessionToken(await startAdminSession());
    const response = NextResponse.json({ ok: true });
    response.cookies.set(ADMIN_COOKIE_NAME, token, sessionCookieOptions(getAdminSessionMaxAge()));
    return response;
  } catch (error) {
    // Details go to the server log only; the response must not leak queries or config.
    console.error("Admin login failed:", error);
    return NextResponse.json(
      { error: "Sign-in is temporarily unavailable. Please try again shortly." },
      { status: 500 },
    );
  }
}
