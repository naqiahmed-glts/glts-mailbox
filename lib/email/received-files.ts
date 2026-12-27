import type { EmailAttachment } from "@/lib/db/schema";
import { attachmentsFromJson } from "@/lib/attachments";
import { getResend } from "@/lib/resend";
import { saveAttachmentFile } from "./attachment-store";
import { cidKey, shownImages } from "./queries";

type ReceivedFile = {
  id: string;
  filename: string | null;
  content_type: string;
  content_id: string | null;
};

type Stored = { attachments: string; inlineImages: string | null };

/** Download links for one email. They work for an hour, so they are always fetched fresh. */
async function downloadLinks(emailId: string): Promise<Map<string, string>> {
  const links = new Map<string, string>();
  let after: string | undefined;
  do {
    const { data, error } = await getResend().emails.receiving.attachments.list({ emailId, limit: 100, after });
    if (error || !data) throw new Error(error?.message ?? "Failed to list attachments");
    for (const item of data.data) links.set(item.id, item.download_url);
    after = data.has_more ? data.data.at(-1)?.id : undefined;
  } while (after);
  return links;
}

async function download(url: string | undefined): Promise<Uint8Array> {
  if (!url) throw new Error("no download link");
  const response = await fetch(url, { signal: AbortSignal.timeout(60_000) });
  if (!response.ok) throw new Error(`download failed (${response.status})`);
  return new Uint8Array(await response.arrayBuffer());
}

/**
 * Copy a received email's files into our own storage, because Resend deletes them
 * after 30 days. A file that can't be copied is kept without a `file` reference and
 * counted in `missing`; running this again fetches only those.
 */
export async function storeReceivedFiles(
  emailId: string,
  files: ReceivedFile[],
  html: string | null,
  existing?: Stored,
): Promise<{ attachments: EmailAttachment[]; inlineImages: EmailAttachment[]; missing: number }> {
  const known = new Map(
    [...attachmentsFromJson(existing?.attachments ?? "[]"), ...attachmentsFromJson(existing?.inlineImages ?? "[]")]
      .filter((item) => item.file)
      .map((item) => [item.id, item.file]),
  );
  const report = (what: string, error: unknown) =>
    console.error(`Received files of ${emailId}: ${what}:`, error instanceof Error ? error.message : error);

  let links = new Map<string, string>();
  if (files.some((item) => !known.has(item.id))) {
    links = await downloadLinks(emailId).catch((error) => {
      report("list", error);
      return links;
    });
  }

  const shown = shownImages(html);
  const attachments: EmailAttachment[] = [];
  const inlineImages: EmailAttachment[] = [];
  let missing = 0;
  for (const item of files) {
    let file = known.get(item.id);
    if (!file) {
      try {
        file = await saveAttachmentFile(await download(links.get(item.id)));
      } catch (error) {
        report(item.id, error);
        missing += 1;
      }
    }
    const stored: EmailAttachment = { id: item.id, filename: item.filename, contentType: item.content_type.toLowerCase(), file };
    const contentId = item.content_id ? cidKey(item.content_id.trim()) : undefined;
    if (contentId && shown.has(contentId)) inlineImages.push({ ...stored, contentId });
    else attachments.push(stored);
  }
  return { attachments, inlineImages, missing };
}
