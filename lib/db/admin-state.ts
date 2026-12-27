import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { adminState } from "@/lib/db/schema";

const ROW_ID = "admin";

/** Starts a new admin session and makes it the only valid one. */
export async function startAdminSession(): Promise<string> {
  const sessionId = crypto.randomUUID();
  const now = new Date();
  await db
    .insert(adminState)
    .values({ id: ROW_ID, sessionId, updatedAt: now })
    .onConflictDoUpdate({ target: adminState.id, set: { sessionId, updatedAt: now } });
  return sessionId;
}

export async function getCurrentAdminSessionId(): Promise<string | null> {
  const row = await db.query.adminState.findFirst({ where: eq(adminState.id, ROW_ID) });
  return row?.sessionId ?? null;
}

/** Signing out clears the session only if it's still the current one. */
export async function endAdminSession(sessionId: string): Promise<void> {
  await db
    .update(adminState)
    .set({ sessionId: null, updatedAt: new Date() })
    .where(and(eq(adminState.id, ROW_ID), eq(adminState.sessionId, sessionId)));
}

// Admin login lockout: 5 wrong attempts → locked 5 minutes; after that, every
// 2 more wrong attempts → locked 15 minutes. A successful sign-in resets it, and
// so do 24 hours without a lock. Counted for the admin account, not per IP.
const FIRST_LOCK = { attempts: 5, minutes: 5 };
const REPEAT_LOCK = { attempts: 2, minutes: 15 };
const LOCK_LEVEL_RESET_MS = 24 * 60 * 60 * 1000;

export type AdminLoginGate =
  | { locked: false }
  | { locked: true; until: Date };

/** Checked before the password, so nothing is tested while locked. */
export async function getAdminLoginGate(now = new Date()): Promise<AdminLoginGate> {
  const row = await db.query.adminState.findFirst({ where: eq(adminState.id, ROW_ID) });
  if (row?.lockedUntil && row.lockedUntil > now) return { locked: true, until: row.lockedUntil };
  return { locked: false };
}

/** Records a wrong admin password. Returns either the new lock or the attempts left before one. */
export async function recordFailedAdminLogin(
  now = new Date(),
): Promise<{ locked: true; until: Date; minutes: number } | { locked: false; remaining: number; nextLockMinutes: number }> {
  const row = await db.query.adminState.findFirst({ where: eq(adminState.id, ROW_ID) });

  // Anything older than a day is forgotten: a long-ago lock no longer triggers
  // the stricter 15-minute rule, and old typos don't add up to a new lock.
  const recent = (date: Date | null | undefined) =>
    Boolean(date && now.getTime() - date.getTime() <= LOCK_LEVEL_RESET_MS);
  const level = row && recent(row.lockedUntil) ? row.lockLevel : 0;
  const levelChanged = level !== (row?.lockLevel ?? 0);
  const previous = row && !levelChanged && recent(row.updatedAt) ? row.failedAttempts : 0;
  const rule = level === 0 ? FIRST_LOCK : REPEAT_LOCK;
  const attempts = previous + 1;

  if (attempts >= rule.attempts) {
    const until = new Date(now.getTime() + rule.minutes * 60_000);
    await db
      .insert(adminState)
      .values({ id: ROW_ID, sessionId: null, updatedAt: now, failedAttempts: 0, lockedUntil: until, lockLevel: 1 })
      .onConflictDoUpdate({
        target: adminState.id,
        set: { failedAttempts: 0, lockedUntil: until, lockLevel: 1, updatedAt: now },
      });
    return { locked: true, until, minutes: rule.minutes };
  }

  await db
    .insert(adminState)
    .values({ id: ROW_ID, sessionId: null, updatedAt: now, failedAttempts: attempts, lockLevel: level })
    .onConflictDoUpdate({
      target: adminState.id,
      set: { failedAttempts: attempts, lockLevel: level, updatedAt: now },
    });
  return { locked: false, remaining: rule.attempts - attempts, nextLockMinutes: rule.minutes };
}

export async function resetAdminLoginFailures(): Promise<void> {
  await db
    .update(adminState)
    .set({ failedAttempts: 0, lockedUntil: null, lockLevel: 0 })
    .where(eq(adminState.id, ROW_ID));
}
