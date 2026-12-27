import { NextResponse } from "next/server";
import { listDrafts, toPublicDraft } from "@/lib/db/drafts";
import { getCurrentAccount, unauthorized } from "@/lib/session";

export async function GET() {
  const account = await getCurrentAccount();
  if (!account) return unauthorized();

  const drafts = await listDrafts(account.id);
  return NextResponse.json({ drafts: drafts.map(toPublicDraft) });
}
