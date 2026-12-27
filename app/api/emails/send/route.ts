import { NextResponse } from "next/server";
import { deleteDraft, isDraftId } from "@/lib/db/drafts";
import { loadUploads, removeUploads, UploadError } from "@/lib/email/uploads";
import { sendEmail } from "@/lib/email/send";
import { validateAttachments } from "@/lib/outgoing-attachments";
import { getCurrentAccount, unauthorized } from "@/lib/session";

export const maxDuration = 60;

export async function POST(request: Request) {
  const account = await getCurrentAccount();
  if (!account) return unauthorized();

  try {
    const body = (await request.json()) as {
      to?: string[];
      cc?: string[];
      bcc?: string[];
      subject?: string;
      bodyHtml: string;
      replyToEmailId?: string;
      mode?: "reply" | "reply-all" | "compose" | "forward";
      attachments?: unknown;
      forwardAttachmentIds?: unknown;
      /** Draft this message was written in; removed once it's sent. */
      draftId?: unknown;
    };

    const checked = validateAttachments(body.attachments);
    if ("error" in checked) {
      const tooLarge = /exceed|up to/.test(checked.error);
      return NextResponse.json({ error: checked.error }, { status: tooLarge ? 413 : 400 });
    }
    const forwardAttachmentIds = Array.isArray(body.forwardAttachmentIds)
      ? body.forwardAttachmentIds.filter((id): id is string => typeof id === "string")
      : undefined;

    if (!body.bodyHtml?.trim()) {
      return NextResponse.json({ error: "Message body is required" }, { status: 400 });
    }

    const needsRecipients =
      !body.replyToEmailId ||
      body.mode === "compose" ||
      body.mode === "forward";

    if (needsRecipients && (!body.to?.length || !body.subject?.trim())) {
      return NextResponse.json(
        { error: "To and subject are required for new emails" },
        { status: 400 },
      );
    }

    const result = await sendEmail({
      sender: account,
      to: body.to ?? [],
      cc: body.cc,
      bcc: body.bcc,
      subject: body.subject ?? "",
      bodyHtml: body.bodyHtml,
      replyToEmailId: body.replyToEmailId,
      mode: body.mode,
      attachments: await loadUploads(account.id, checked.attachments),
      forwardAttachmentIds,
    });

    // The files are kept with the sent email now.
    await removeUploads(account.id, checked.attachments).catch((error) => console.error("Upload cleanup failed:", error));

    if (isDraftId(body.draftId)) {
      // The email is already sent, so a leftover draft is only a nuisance.
      await deleteDraft(account.id, body.draftId).catch((error) => console.error("Draft cleanup failed:", error));
    }

    return NextResponse.json(result);
  } catch (error) {
    console.error("Send failed:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to send email" },
      { status: error instanceof UploadError ? 400 : 500 },
    );
  }
}
