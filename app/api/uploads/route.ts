import { NextResponse } from "next/server";
import { createUpload } from "@/lib/email/uploads";
import { formatBytes, MAX_ATTACHMENT_BYTES } from "@/lib/outgoing-attachments";
import { getCurrentAccount, unauthorized } from "@/lib/session";

/** Start an upload: returns an id for sending and the address to PUT the file to. */
export async function POST(request: Request) {
  const account = await getCurrentAccount();
  if (!account) return unauthorized();

  const { size } = ((await request.json().catch(() => null)) ?? {}) as { size?: unknown };
  if (typeof size !== "number" || !Number.isSafeInteger(size) || size < 0) {
    return NextResponse.json({ error: "Invalid file size" }, { status: 400 });
  }
  if (size > MAX_ATTACHMENT_BYTES) {
    return NextResponse.json({ error: `Attachments can't exceed ${formatBytes(MAX_ATTACHMENT_BYTES)} in total` }, { status: 413 });
  }

  try {
    return NextResponse.json(await createUpload(account.id, size));
  } catch (error) {
    console.error("Upload could not start:", error);
    return NextResponse.json({ error: "File storage isn't available" }, { status: 500 });
  }
}
