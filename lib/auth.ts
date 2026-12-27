import { SignJWT, jwtVerify } from "jose";

// Staff (mailbox) and admin sessions use separate cookies so one can't stand in for the other.
export const COOKIE_NAME = "inbox_session";
export const ADMIN_COOKIE_NAME = "admin_session";

const SESSION_MAX_AGE = 60 * 60 * 24 * 30;
const ADMIN_SESSION_MAX_AGE = 60 * 60 * 12;
const DEFAULT_ADMIN_EMAIL = "admin@geekbridge.co";

export type StaffSession = { kind: "staff"; accountId: string; version: number };
export type AdminSession = { kind: "admin"; sessionId: string };

function getSessionSecret(): Uint8Array {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 16) {
    throw new Error("SESSION_SECRET must be at least 16 characters");
  }
  return new TextEncoder().encode(secret);
}

async function sign(payload: Record<string, unknown>, maxAge: number): Promise<string> {
  return new SignJWT(payload)
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${maxAge}s`)
    .sign(getSessionSecret());
}

async function verify(token: string | undefined): Promise<Record<string, unknown> | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, getSessionSecret());
    return payload;
  } catch {
    return null;
  }
}

export function createStaffSessionToken(accountId: string, version: number): Promise<string> {
  return sign({ kind: "staff", sub: accountId, ver: version }, SESSION_MAX_AGE);
}

export function createAdminSessionToken(sessionId: string): Promise<string> {
  return sign({ kind: "admin", sid: sessionId }, ADMIN_SESSION_MAX_AGE);
}

/** Signature/expiry check only; lib/session.ts also checks the account is still active. */
export async function verifyStaffSessionToken(token: string | undefined): Promise<StaffSession | null> {
  const payload = await verify(token);
  if (payload?.kind !== "staff" || typeof payload.sub !== "string" || typeof payload.ver !== "number") {
    return null;
  }
  return { kind: "staff", accountId: payload.sub, version: payload.ver };
}

/** Signature/expiry check only; lib/session.ts also checks it's the current admin session. */
export async function verifyAdminSessionToken(token: string | undefined): Promise<AdminSession | null> {
  const payload = await verify(token);
  return payload?.kind === "admin" && typeof payload.sid === "string"
    ? { kind: "admin", sessionId: payload.sid }
    : null;
}

function constantTimeEqual(a: string, b: string): boolean {
  const left = new TextEncoder().encode(a);
  const right = new TextEncoder().encode(b);
  let diff = left.length ^ right.length;
  for (let i = 0; i < left.length; i++) {
    diff |= left[i] ^ (right[i % right.length] ?? 0);
  }
  return diff === 0;
}

export function verifyAdminCredentials(email: string, password: string): boolean {
  const expectedPassword = process.env.ADMIN_PASSWORD;
  if (!expectedPassword) {
    throw new Error("ADMIN_PASSWORD is not set");
  }
  const expectedEmail = (process.env.ADMIN_EMAIL || DEFAULT_ADMIN_EMAIL).trim().toLowerCase();

  const emailMatches = constantTimeEqual(email.trim().toLowerCase(), expectedEmail);
  const passwordMatches = constantTimeEqual(password, expectedPassword);
  return emailMatches && passwordMatches;
}

export function getSessionMaxAge(): number {
  return SESSION_MAX_AGE;
}

export function getAdminSessionMaxAge(): number {
  return ADMIN_SESSION_MAX_AGE;
}

export function sessionCookieOptions(maxAge: number) {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    maxAge,
  };
}
