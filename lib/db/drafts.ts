import { and, count, desc, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { drafts, type Draft } from "@/lib/db/schema";

export const MAX_DRAFTS_PER_ACCOUNT = 200;

const LIMITS = { to: 2000, cc: 2000, bcc: 2000, subject: 998, body: 200_000 } as const;
const ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export type DraftInput = { to: string; cc: string; bcc: string; subject: string; body: string };

export function isDraftId(value: unknown): value is string {
  return typeof value === "string" && ID_PATTERN.test(value);
}

/** Checks the fields sent by the compose window; returns an error message if unusable. */
export function parseDraftInput(raw: unknown): DraftInput | { error: string } {
  const source = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const input = {} as DraftInput;
  for (const key of Object.keys(LIMITS) as (keyof DraftInput)[]) {
    const value = source[key] ?? "";
    if (typeof value !== "string") return { error: `Invalid ${key}` };
    if (value.length > LIMITS[key]) {
      return { error: key === "body" ? "This draft is too long to save" : `The ${key} field is too long` };
    }
    input[key] = value;
  }
  return input;
}

export function isEmptyDraft(input: DraftInput): boolean {
  return Object.values(input).every((value) => !value.trim());
}

export function toPublicDraft(draft: Draft) {
  return {
    id: draft.id,
    to: draft.to,
    cc: draft.cc,
    bcc: draft.bcc,
    subject: draft.subject,
    body: draft.body,
    updatedAt: draft.updatedAt.toISOString(),
  };
}

export async function listDrafts(accountId: string): Promise<Draft[]> {
  return db.select().from(drafts).where(eq(drafts.accountId, accountId)).orderBy(desc(drafts.updatedAt));
}

/**
 * Creates or updates a draft. The id is chosen by the browser so autosaves never
 * race to create two copies; an id that belongs to another account is refused.
 */
export async function saveDraft(
  accountId: string,
  id: string,
  input: DraftInput,
  now = new Date(),
): Promise<Draft | { error: string; status: number }> {
  const existing = await db.query.drafts.findFirst({ where: eq(drafts.id, id) });
  if (existing && existing.accountId !== accountId) return { error: "Draft not found", status: 404 };

  if (!existing) {
    const [{ total }] = await db.select({ total: count() }).from(drafts).where(eq(drafts.accountId, accountId));
    if (total >= MAX_DRAFTS_PER_ACCOUNT) {
      return { error: `You can keep up to ${MAX_DRAFTS_PER_ACCOUNT} drafts. Delete some to save new ones.`, status: 409 };
    }
  }

  const [saved] = await db
    .insert(drafts)
    .values({ id, accountId, ...input, createdAt: now, updatedAt: now })
    .onConflictDoUpdate({
      target: drafts.id,
      set: { ...input, updatedAt: now },
      where: eq(drafts.accountId, accountId),
    })
    .returning();
  return saved ?? { error: "Draft not found", status: 404 };
}

/** Deletes one of the account's drafts; quietly does nothing if it's already gone. */
export async function deleteDraft(accountId: string, id: string): Promise<void> {
  await db.delete(drafts).where(and(eq(drafts.id, id), eq(drafts.accountId, accountId)));
}
