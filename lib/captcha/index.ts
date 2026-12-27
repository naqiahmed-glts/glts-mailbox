import { randomInt } from "node:crypto";
import { lt } from "drizzle-orm";
import { db } from "@/lib/db";
import { captchaUses } from "@/lib/db/schema";
import { renderShape, SHAPE_NAMES } from "./shapes";
import { CAPTCHA_OPTION_COUNT, checkToken, createToken, type CaptchaPurpose } from "./token";

export type { CaptchaPurpose } from "./token";

const random = () => randomInt(0, 1_000_000) / 1_000_000;

/** A fresh "tap the matching shape" puzzle. The answer only exists inside the signature. */
export function createChallenge(purpose: CaptchaPurpose) {
  const names = [...SHAPE_NAMES].sort(() => random() - 0.5).slice(0, CAPTCHA_OPTION_COUNT);
  const answer = randomInt(0, CAPTCHA_OPTION_COUNT);
  return {
    token: createToken(purpose, answer),
    target: renderShape(names[answer], random),
    // Re-rendered with its own rotation/colour, so it isn't a copy of the target.
    options: names.map((name) => renderShape(name, random)),
  };
}

export type CaptchaResult = "ok" | "missing" | "wrong" | "expired" | "used";

/** Checks an answer and uses the challenge up, whatever the outcome. */
export async function verifyCaptcha(
  input: { token?: unknown; choice?: unknown } | undefined,
  purpose: CaptchaPurpose,
): Promise<CaptchaResult> {
  if (!input || typeof input.token !== "string" || typeof input.choice !== "number") return "missing";

  const result = checkToken(input.token, input.choice, purpose);
  if (!result.ok && result.reason !== "wrong") {
    return result.reason === "expired" ? "expired" : "missing";
  }

  // Claim the nonce; if it's already there, this challenge was answered before.
  const claimed = await db
    .insert(captchaUses)
    .values({ nonce: result.nonce, expiresAt: new Date(result.expiresAt) })
    .onConflictDoNothing()
    .returning({ nonce: captchaUses.nonce });

  // Occasional clean-up of expired rows keeps the table tiny.
  if (randomInt(0, 20) === 0) {
    await db.delete(captchaUses).where(lt(captchaUses.expiresAt, new Date()));
  }

  if (claimed.length === 0) return "used";
  return result.ok ? "ok" : "wrong";
}

export function captchaErrorMessage(result: Exclude<CaptchaResult, "ok">): string {
  switch (result) {
    case "wrong":
      return "That wasn't the matching shape. Try the new puzzle.";
    case "expired":
      return "The puzzle expired. Please solve the new one.";
    default:
      return "Please complete the shape check.";
  }
}
