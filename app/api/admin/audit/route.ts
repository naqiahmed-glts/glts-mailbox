import { NextResponse } from "next/server";
import { listAuditPage } from "@/lib/db/audit";
import { isAdminSession, unauthorized } from "@/lib/session";

const PAGE_SIZE = 10;

/** GET /api/admin/audit?page=N — newest first, 10 per page. */
export async function GET(request: Request) {
  if (!(await isAdminSession())) return unauthorized();

  const requested = Number(new URL(request.url).searchParams.get("page"));
  const page = Number.isInteger(requested) && requested > 0 ? requested : 1;

  const { entries, total } = await listAuditPage(page, PAGE_SIZE);
  return NextResponse.json({
    entries: entries.map((row) => ({
      id: row.id,
      createdAt: row.createdAt.toISOString(),
      action: row.action,
      target: row.target,
      ip: row.ip,
      userAgent: row.userAgent,
    })),
    page,
    pageSize: PAGE_SIZE,
    total,
  });
}
