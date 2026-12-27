import { count, desc } from "drizzle-orm";
import { db } from "@/lib/db";
import { auditLog, type AuditAction, type AuditEntry } from "@/lib/db/schema";

/** Client IP and browser, as seen by Vercel's proxy. */
function clientInfo(request: Request): { ip: string | null; userAgent: string | null } {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return {
    ip: forwarded || request.headers.get("x-real-ip") || null,
    userAgent: request.headers.get("user-agent")?.slice(0, 300) ?? null,
  };
}

/**
 * Appends an entry. A failure to write the log is reported but never undoes or
 * blocks the action itself, which has already happened.
 */
export async function recordAudit(request: Request, action: AuditAction, target?: string | null): Promise<void> {
  try {
    await db.insert(auditLog).values({
      id: crypto.randomUUID(),
      createdAt: new Date(),
      action,
      target: target ?? null,
      ...clientInfo(request),
    });
  } catch (error) {
    console.error("Audit log write failed:", action, target, error);
  }
}

/** One page, newest first (id breaks ties between entries in the same millisecond). */
export async function listAuditPage(page: number, pageSize: number): Promise<{ entries: AuditEntry[]; total: number }> {
  const [entries, [{ total }]] = await Promise.all([
    db
      .select()
      .from(auditLog)
      .orderBy(desc(auditLog.createdAt), desc(auditLog.id))
      .limit(pageSize)
      .offset((page - 1) * pageSize),
    db.select({ total: count() }).from(auditLog),
  ]);
  return { entries, total };
}
