import { NextResponse } from "next/server";
import { deleteDraft, isDraftId, isEmptyDraft, parseDraftInput, saveDraft, toPublicDraft } from "@/lib/db/drafts";
import { getCurrentAccount, unauthorized } from "@/lib/session";

type RouteContext = {
  params: Promise<{ id: string }>;
};

/** Autosave from the compose window. Saving an empty draft deletes it. */
export async function PUT(request: Request, context: RouteContext) {
  const account = await getCurrentAccount();
  if (!account) return unauthorized();
  const { id } = await context.params;
  if (!isDraftId(id)) return NextResponse.json({ error: "Draft not found" }, { status: 404 });

  const input = parseDraftInput(await request.json().catch(() => null));
  if ("error" in input) return NextResponse.json({ error: input.error }, { status: 400 });

  if (isEmptyDraft(input)) {
    await deleteDraft(account.id, id);
    return NextResponse.json({ draft: null });
  }

  const saved = await saveDraft(account.id, id, input);
  if ("error" in saved) return NextResponse.json({ error: saved.error }, { status: saved.status });
  return NextResponse.json({ draft: toPublicDraft(saved) });
}

export async function DELETE(_request: Request, context: RouteContext) {
  const account = await getCurrentAccount();
  if (!account) return unauthorized();
  const { id } = await context.params;
  if (!isDraftId(id)) return NextResponse.json({ error: "Draft not found" }, { status: 404 });

  await deleteDraft(account.id, id);
  return NextResponse.json({ ok: true });
}
