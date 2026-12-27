import { NextResponse } from "next/server";
import { recordAudit } from "@/lib/db/audit";
import { disableForwarding, ForwardingError, requestForwardingCode } from "@/lib/email/forwarding";
import { getCurrentAccount, unauthorized } from "@/lib/session";

/** POST { address } — email a 6-digit code to the address to confirm it. */
export async function POST(request: Request) {
  const account = await getCurrentAccount();
  if (!account) return unauthorized();

  const body = (await request.json().catch(() => ({}))) as { address?: unknown };
  try {
    const address = await requestForwardingCode(account, typeof body.address === "string" ? body.address : "");
    return NextResponse.json({ pending: address });
  } catch (error) {
    if (error instanceof ForwardingError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    throw error;
  }
}

/** DELETE — turn forwarding off (and cancel any pending confirmation). */
export async function DELETE(request: Request) {
  const account = await getCurrentAccount();
  if (!account) return unauthorized();

  const previous = await disableForwarding(account);
  if (previous) await recordAudit(request, "forwarding.disabled", `${account.email} → ${previous}`);
  return NextResponse.json({ ok: true });
}
