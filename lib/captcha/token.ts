import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

// Stateless, signed challenge tokens. The answer is never in the token: the
// signature covers it, so checking a guess means re-signing with that guess.

export type CaptchaPurpose = "admin" | "staff";
export const CAPTCHA_TTL_MS = 2 * 60 * 1000;
export const CAPTCHA_OPTION_COUNT = 6;

type Payload = { n: string; e: number; p: CaptchaPurpose };

function secret(): Buffer {
  const base = process.env.SESSION_SECRET;
  if (!base || base.length < 16) throw new Error("SESSION_SECRET must be at least 16 characters");
  // Derived key, so captcha signatures can't be confused with session tokens.
  return createHmac("sha256", base).update("captcha-v1").digest();
}

function sign(payload: string, answer: number): Buffer {
  return createHmac("sha256", secret()).update(`${payload}.${answer}`).digest();
}

export function createToken(purpose: CaptchaPurpose, answer: number, now = Date.now()): string {
  const payload: Payload = { n: randomBytes(12).toString("base64url"), e: now + CAPTCHA_TTL_MS, p: purpose };
  const encoded = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${encoded}.${sign(encoded, answer).toString("base64url")}`;
}

export type TokenCheck =
  | { ok: true; nonce: string; expiresAt: number }
  | { ok: false; reason: "invalid" | "expired" }
  /** A genuine token answered wrongly: its nonce must still be used up. */
  | { ok: false; reason: "wrong"; nonce: string; expiresAt: number };

/** Pure signature/expiry/purpose check. Single use is enforced separately (lib/captcha/index.ts). */
export function checkToken(token: string, choice: number, purpose: CaptchaPurpose, now = Date.now()): TokenCheck {
  const [encoded, signature] = token.split(".");
  if (!encoded || !signature || !Number.isInteger(choice)) return { ok: false, reason: "invalid" };

  let payload: Payload;
  try {
    payload = JSON.parse(Buffer.from(encoded, "base64url").toString()) as Payload;
  } catch {
    return { ok: false, reason: "invalid" };
  }
  if (typeof payload.n !== "string" || typeof payload.e !== "number" || payload.p !== purpose) {
    return { ok: false, reason: "invalid" };
  }

  const given = Buffer.from(signature, "base64url");
  const signedWith = (answer: number) => {
    const expected = sign(encoded, answer);
    return given.length === expected.length && timingSafeEqual(given, expected);
  };

  if (signedWith(choice)) {
    return payload.e < now ? { ok: false, reason: "expired" } : { ok: true, nonce: payload.n, expiresAt: payload.e };
  }
  // Wrong answer on a token we really issued, or a forgery? Only genuine tokens
  // get their nonce stored, so forged tokens can't fill the database.
  const genuine = Array.from({ length: CAPTCHA_OPTION_COUNT }, (_, answer) => answer).some(signedWith);
  if (!genuine) return { ok: false, reason: "invalid" };
  if (payload.e < now) return { ok: false, reason: "expired" };
  return { ok: false, reason: "wrong", nonce: payload.n, expiresAt: payload.e };
}
