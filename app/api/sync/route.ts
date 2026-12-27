import { NextResponse } from "next/server";
import { syncReceivedEmails } from "@/lib/email/ingest";
import { getCurrentAccount, unauthorized } from "@/lib/session";

export async function POST() {
  if (!(await getCurrentAccount())) return unauthorized();

  try {
    const result = await syncReceivedEmails();
    return NextResponse.json(result);
  } catch (error) {
    console.error("Sync failed:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Sync failed" },
      { status: 500 },
    );
  }
}
