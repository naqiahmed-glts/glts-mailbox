import { asc, eq, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { accounts, drafts, type Account } from "@/lib/db/schema";
import { hashPassword, MIN_PASSWORD_LENGTH } from "@/lib/password";

export type PublicAccount = {
  id: string;
  email: string;
  fromName: string;
  isActive: boolean;
  /** Confirmed forwarding address, shown to the admin. */
  forwardTo: string | null;
  createdAt: string;
  updatedAt: string;
};

export function toPublicAccount(account: Account): PublicAccount {
  return {
    id: account.id,
    email: account.email,
    fromName: account.fromName,
    isActive: account.isActive,
    forwardTo: account.forwardTo,
    createdAt: account.createdAt.toISOString(),
    updatedAt: account.updatedAt.toISOString(),
  };
}

/** Domain new mailboxes are created on (MAILBOX_DOMAIN, default geekbridge.co). */
export function getMailboxDomain(): string {
  return (process.env.MAILBOX_DOMAIN || "geekbridge.co").trim().toLowerCase();
}

export class AccountError extends Error {}

function validatePassword(password: string) {
  if (password.length < MIN_PASSWORD_LENGTH) {
    throw new AccountError(`Password must be at least ${MIN_PASSWORD_LENGTH} characters`);
  }
}

export async function listAccounts(): Promise<Account[]> {
  return db.select().from(accounts).orderBy(asc(accounts.email));
}

export async function getAccountById(id: string): Promise<Account | undefined> {
  return db.query.accounts.findFirst({ where: eq(accounts.id, id) });
}

export async function getAccountByEmail(email: string): Promise<Account | undefined> {
  return db.query.accounts.findFirst({ where: eq(accounts.email, email.trim().toLowerCase()) });
}

export async function createAccount(input: {
  localPart: string;
  fromName: string;
  password: string;
}): Promise<Account> {
  const localPart = input.localPart.trim().toLowerCase();
  if (!/^[a-z0-9](?:[a-z0-9._+-]{0,62}[a-z0-9])?$/.test(localPart) || localPart.includes("..")) {
    throw new AccountError("Use letters, numbers, dots, dashes or underscores for the address");
  }
  validatePassword(input.password);

  const email = `${localPart}@${getMailboxDomain()}`;
  if (await getAccountByEmail(email)) {
    throw new AccountError(`${email} already exists`);
  }

  const now = new Date();
  const account: Account = {
    id: crypto.randomUUID(),
    email,
    fromName: input.fromName.trim(),
    signatureHtml: "",
    passwordHash: await hashPassword(input.password),
    isActive: true,
    sessionVersion: 1,
    failedPasswordAttempts: 0,
    forwardTo: null,
    forwardPending: null,
    forwardCodeHash: null,
    forwardCodeExpiresAt: null,
    forwardCodeSentAt: null,
    forwardCodeAttempts: 0,
    createdAt: now,
    updatedAt: now,
  };
  await db.insert(accounts).values(account);
  return account;
}

export async function setAccountPassword(id: string, password: string): Promise<Account | undefined> {
  validatePassword(password);
  const [updated] = await db
    .update(accounts)
    .set({
      passwordHash: await hashPassword(password),
      sessionVersion: sql`${accounts.sessionVersion} + 1`,
      failedPasswordAttempts: 0,
      updatedAt: new Date(),
    })
    .where(eq(accounts.id, id))
    .returning();
  return updated;
}

export async function setAccountActive(id: string, isActive: boolean): Promise<Account | undefined> {
  const [updated] = await db
    .update(accounts)
    .set({
      isActive,
      // Deactivating signs the user out everywhere.
      ...(isActive ? {} : { sessionVersion: sql`${accounts.sessionVersion} + 1` }),
      updatedAt: new Date(),
    })
    .where(eq(accounts.id, id))
    .returning();
  return updated;
}

export const MAX_PASSWORD_ATTEMPTS = 5;

/**
 * Records a wrong current password. Returns how many attempts remain; at 0 the
 * account has been signed out everywhere and the counter reset.
 */
export async function recordFailedPasswordAttempt(id: string): Promise<number> {
  const [row] = await db
    .update(accounts)
    .set({ failedPasswordAttempts: sql`${accounts.failedPasswordAttempts} + 1` })
    .where(eq(accounts.id, id))
    .returning({ attempts: accounts.failedPasswordAttempts });
  const attempts = row?.attempts ?? MAX_PASSWORD_ATTEMPTS;
  if (attempts < MAX_PASSWORD_ATTEMPTS) return MAX_PASSWORD_ATTEMPTS - attempts;

  await db
    .update(accounts)
    .set({ failedPasswordAttempts: 0, sessionVersion: sql`${accounts.sessionVersion} + 1`, updatedAt: new Date() })
    .where(eq(accounts.id, id));
  return 0;
}

export async function resetFailedPasswordAttempts(id: string): Promise<void> {
  await db.update(accounts).set({ failedPasswordAttempts: 0 }).where(eq(accounts.id, id));
}

/**
 * Removes the login only; stored emails are kept and reappear if the address is
 * re-created. Returns the deleted address, or null if there was no such account.
 */
export async function deleteAccount(id: string): Promise<string | null> {
  // Sent and received mail is kept; unsent drafts go with the account.
  await db.delete(drafts).where(eq(drafts.accountId, id));
  const [deleted] = await db.delete(accounts).where(eq(accounts.id, id)).returning({ email: accounts.email });
  return deleted?.email ?? null;
}

export async function updateAccountProfile(
  id: string,
  input: { fromName: string; signatureHtml: string },
): Promise<Account | undefined> {
  const [updated] = await db
    .update(accounts)
    .set({ fromName: input.fromName.trim(), signatureHtml: input.signatureHtml, updatedAt: new Date() })
    .where(eq(accounts.id, id))
    .returning();
  return updated;
}
