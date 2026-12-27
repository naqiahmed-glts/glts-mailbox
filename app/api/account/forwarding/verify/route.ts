import { NextResponse } from "next/server";
import { recordAudit } from "@/lib/db/audit";
import { confirmForwardingCode, ForwardingError } from "@/lib/email/forwarding";
import { getCurrentAccount, unauthorized } from "@/lib/session";

/** POST { code } — confirm the pending address; forwarding starts immediately. */
export async function POST(request: Request) {
  const account = await getCurrentAccount();
  if (!account) return unauthorized();

  const body = (await request.json().catch(() => ({}))) as { code?: unknown };
  try {
    const address = await confirmForwardingCode(account, typeof body.code === "string" ? body.code : "");
    // Recorded for the admin: company mail now also goes to this outside address.
    await recordAudit(request, "forwarding.enabled", `${account.email} → ${address}`);
    return NextResponse.json({ forwardTo: address });
  } catch (error) {
    if (error instanceof ForwardingError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    throw error;
  }
}
