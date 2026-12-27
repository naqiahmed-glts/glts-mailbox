import { NextResponse } from "next/server";
import { readAttachmentFile } from "@/lib/email/attachment-store";
import { getMailboxEmail, storedFiles } from "@/lib/email/queries";
import { getCurrentAccount, unauthorized } from "@/lib/session";

// Only plain images may open in the browser. Anything else (HTML and SVG can run
// scripts) is always downloaded.
const INLINE_TYPES = new Set(["image/png", "image/jpeg", "image/gif", "image/webp", "image/bmp"]);

type RouteContext = { params: Promise<{ emailId: string; fileId: string }> };

export async function GET(_request: Request, context: RouteContext) {
  const account = await getCurrentAccount();
  if (!account) return unauthorized();
  const { emailId, fileId } = await context.params;

  const email = await getMailboxEmail(emailId, account.email);
  const file = email && storedFiles(email).find((item) => item.id === fileId);
  const content = file?.file ? await readAttachmentFile(file.file) : null;
  if (!file || !content) return NextResponse.json({ error: "Attachment not found" }, { status: 404 });

  const inline = INLINE_TYPES.has(file.contentType);
  const name = encodeURIComponent(file.filename ?? "attachment").replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16)}`);
  return new Response(new Uint8Array(content), {
    headers: {
      "Content-Type": inline ? file.contentType : "application/octet-stream",
      "Content-Disposition": `${inline ? "inline" : "attachment"}; filename*=UTF-8''${name}`,
      "Content-Length": String(content.byteLength),
      "Content-Security-Policy": "default-src 'none'; sandbox",
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, max-age=3600",
    },
  });
}
