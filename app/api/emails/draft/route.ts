import { NextResponse } from "next/server";
import { draftCompose, draftReply } from "@/lib/ai/draft-reply";
import { getMailboxEmail, getThreadEmails } from "@/lib/email/queries";
import { getCurrentAccount, unauthorized } from "@/lib/session";

export async function POST(request: Request) {
  const account = await getCurrentAccount();
  if (!account) return unauthorized();

  try {
    if (!process.env.DEEPSEEK_API_KEY) {
      return NextResponse.json(
        { error: "AI drafting is not configured. Set DEEPSEEK_API_KEY." },
        { status: 503 },
      );
    }

    const body = (await request.json()) as {
      replyToEmailId?: string;
      mode?: "reply" | "reply-all";
      instructions?: string;
      to?: string[];
      subject?: string;
    };

    const settings = account;

    if (body.replyToEmailId?.trim()) {
      const replyToEmail = await getMailboxEmail(body.replyToEmailId, account.email);

      if (!replyToEmail) {
        return NextResponse.json({ error: "Email not found" }, { status: 404 });
      }

      const thread = await getThreadEmails(replyToEmail.threadId, account.email);

      const result = await draftReply({
        thread,
        replyToEmail,
        settings,
        mode: body.mode,
        instructions: body.instructions,
      });

      return NextResponse.json(result);
    }

    const to = body.to?.map((value) => value.trim()).filter(Boolean) ?? [];
    const subject = body.subject?.trim() ?? "";

    if (!subject) {
      return NextResponse.json(
        { error: "Subject is required to draft a new email" },
        { status: 400 },
      );
    }

    const result = await draftCompose({
      settings,
      to,
      subject,
      instructions: body.instructions,
    });

    return NextResponse.json(result);
  } catch (error) {
    console.error("Draft failed:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to draft email" },
      { status: 500 },
    );
  }
}
