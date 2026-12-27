"use client";

import { useRef, useState } from "react";
import { Tooltip, iconButtonClass } from "@/components/ui/tooltip";
import { attachmentLabel } from "@/lib/attachments";
import {
  cleanFilename,
  formatBytes,
  MAX_ATTACHMENT_BYTES,
  MAX_ATTACHMENT_COUNT,
  type OutgoingAttachment,
} from "@/lib/outgoing-attachments";

type PickedFile = OutgoingAttachment & { id: string; size: number };

function readAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",", 2)[1] ?? "");
    reader.onerror = () => reject(reader.error ?? new Error("Couldn't read file"));
    reader.readAsDataURL(file);
  });
}

/** Files picked for an outgoing email, kept within the 3 MB total. */
export function useAttachments() {
  const [files, setFiles] = useState<PickedFile[]>([]);
  const [error, setError] = useState("");
  const totalBytes = files.reduce((sum, file) => sum + file.size, 0);

  async function add(list: FileList | File[]) {
    const picked = Array.from(list);
    if (picked.length === 0) return;
    setError("");

    if (files.length + picked.length > MAX_ATTACHMENT_COUNT) {
      setError(`You can attach up to ${MAX_ATTACHMENT_COUNT} files`);
      return;
    }
    const newBytes = picked.reduce((sum, file) => sum + file.size, 0);
    if (totalBytes + newBytes > MAX_ATTACHMENT_BYTES) {
      setError(
        `Attachments can't exceed ${formatBytes(MAX_ATTACHMENT_BYTES)} in total (this would be ${formatBytes(totalBytes + newBytes)})`,
      );
      return;
    }

    try {
      const read = await Promise.all(
        picked.map(async (file) => ({
          id: crypto.randomUUID(),
          filename: cleanFilename(file.name),
          contentType: file.type || "application/octet-stream",
          content: await readAsBase64(file),
          size: file.size,
        })),
      );
      setFiles((current) => [...current, ...read]);
    } catch {
      setError("Couldn't read one of the files");
    }
  }

  function remove(id: string) {
    setFiles((current) => current.filter((file) => file.id !== id));
    setError("");
  }

  function clear() {
    setFiles([]);
    setError("");
  }

  /** Payload for /api/emails/send. */
  const payload: OutgoingAttachment[] = files.map(({ filename, contentType, content }) => ({
    filename,
    contentType,
    content,
  }));

  return { files, totalBytes, error, add, remove, clear, payload };
}

const paperclip = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" className="h-[18px] w-[18px]" aria-hidden="true">
    <path d="m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l8.57-8.57A4 4 0 1 1 18 8.84l-8.59 8.57a2 2 0 0 1-2.83-2.83l8.49-8.48" />
  </svg>
);

/** Paperclip button that opens the file picker. */
export function AttachButton({
  onFiles,
  disabled,
}: {
  onFiles: (files: FileList) => void;
  disabled?: boolean;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  return (
    <Tooltip label={`Attach files (max ${formatBytes(MAX_ATTACHMENT_BYTES)})`}>
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        disabled={disabled}
        aria-label="Attach files"
        className={iconButtonClass}
      >
        {paperclip}
      </button>
      <input
        ref={inputRef}
        type="file"
        multiple
        hidden
        onChange={(event) => {
          if (event.target.files) onFiles(event.target.files);
          event.target.value = "";
        }}
      />
    </Tooltip>
  );
}

type Chip = { id: string; filename: string; contentType: string; detail?: string };

/** Removable chips for picked files (and, when forwarding, the original's attachments). */
export function AttachmentChips({
  chips,
  onRemove,
  disabled,
}: {
  chips: Chip[];
  onRemove: (id: string) => void;
  disabled?: boolean;
}) {
  if (chips.length === 0) return null;
  return (
    <ul className="flex flex-wrap gap-2">
      {chips.map((chip) => (
        <li
          key={chip.id}
          className="motion-chip-in flex max-w-full items-center gap-2 rounded-lg border border-zinc-200 bg-zinc-50 py-1 pl-1.5 pr-1 text-sm sm:max-w-[16rem] dark:border-zinc-800 dark:bg-zinc-900"
        >
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-blue-50 text-[10px] font-semibold text-blue-800 dark:bg-blue-700/20 dark:text-blue-400">
            {attachmentLabel(chip.contentType, chip.filename)}
          </span>
          <span className="min-w-0">
            <span className="block truncate font-medium" title={chip.filename}>
              {chip.filename}
            </span>
            {chip.detail ? <span className="block text-xs text-zinc-500">{chip.detail}</span> : null}
          </span>
          <button
            type="button"
            onClick={() => onRemove(chip.id)}
            disabled={disabled}
            aria-label={`Remove ${chip.filename}`}
            className="ml-1 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-zinc-500 transition hover:bg-zinc-200 hover:text-zinc-800 disabled:opacity-40 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
          >
            ×
          </button>
        </li>
      ))}
    </ul>
  );
}
