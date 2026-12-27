import { NextResponse } from "next/server";
import type { EmailReceivedEvent } from "resend";
import { forwardNewEmail } from "@/lib/email/forwarding";
import { ingestReceivedEmail } from "@/lib/email/ingest";
import { getResend, getWebhookSecret } from "@/lib/resend";

// Copying large attachments takes a while.
export const maxDuration = 60;

export async function POST(request: Request) {
  const payload = await request.text();
  const secret = getWebhookSecret();

  if (!secret) {
    return NextResponse.json(
      { error: "RESEND_WEBHOOK_SECRET is not configured" },
      { status: 500 },
    );
  }

  let event: EmailReceivedEvent;

  try {
    event = getResend().webhooks.verify({
      payload,
      headers: {
        id: request.headers.get("svix-id") ?? "",
        timestamp: request.headers.get("svix-timestamp") ?? "",
        signature: request.headers.get("svix-signature") ?? "",
      },
      webhookSecret: secret,
    }) as EmailReceivedEvent;
  } catch {
    return NextResponse.json({ error: "Invalid webhook signature" }, { status: 401 });
  }

  if (event.type !== "email.received") {
    return NextResponse.json({ received: true });
  }

  try {
    const result = await ingestReceivedEmail(event.data.email_id);
    // A failed forward returns 500 so Resend retries; ingest and forward are both
    // safe to repeat (the email is stored once and forwarded at most once).
    if (result.id && !result.filtered) await forwardNewEmail(result.id);
    // The email is already in the inbox; the retry fetches the files that are missing.
    if (result.missingFiles > 0) throw new Error(`${result.missingFiles} attachment(s) not stored yet`);
    return NextResponse.json({ received: true });
  } catch (error) {
    console.error("Webhook ingest failed:", error);
    return NextResponse.json({ error: "Failed to ingest email" }, { status: 500 });
  }
}
