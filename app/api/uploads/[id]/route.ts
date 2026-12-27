import { NextResponse } from "next/server";
import { receiveUpload } from "@/lib/email/uploads";
import { isUploadId, MAX_ATTACHMENT_BYTES } from "@/lib/outgoing-attachments";
import { getCurrentAccount, unauthorized } from "@/lib/session";
import { getStorageConfig } from "@/lib/storage-config";

type RouteContext = { params: Promise<{ id: string }> };

/** Local development without R2: online, browsers send files straight to the bucket. */
export async function PUT(request: Request, context: RouteContext) {
  const account = await getCurrentAccount();
  if (!account) return unauthorized();
  const { id } = await context.params;
  if (getStorageConfig() || !isUploadId(id)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (Number(request.headers.get("content-length") ?? Infinity) > MAX_ATTACHMENT_BYTES) {
    return NextResponse.json({ error: "File too large" }, { status: 413 });
  }

  await receiveUpload(account.id, id, new Uint8Array(await request.arrayBuffer()));
  return NextResponse.json({ ok: true });
}
