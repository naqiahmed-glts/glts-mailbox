"use client";

import { useEffect, useRef, useState } from "react";
import { Tooltip, iconButtonClass } from "@/components/ui/tooltip";
import { attachmentLabel } from "@/lib/attachments";
import {
  cleanFilename,
  formatBytes,
  MAX_ATTACHMENT_BYTES,
  MAX_ATTACHMENT_COUNT,
  type OutgoingAttachment,
} from "@/lib/outgoing-attachments";

type PickedFile = {
  /** Local id; the upload gets its own once it starts. */
  id: string;
  uploadId: string | null;
  filename: string;
  contentType: string;
  size: number;
  /** 0–100 while uploading. */
  progress: number;
};

/** PUT with progress, which fetch can't report. */
function putFile(url: string, file: File, onProgress: (percent: number) => void, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open("PUT", url);
    request.setRequestHeader("Content-Type", "application/octet-stream");
    request.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) onProgress(Math.floor((event.loaded / event.total) * 100));
    };
    request.onload = () => (request.status < 300 ? resolve() : reject(new Error(`Upload failed (${request.status})`)));
    request.onerror = () => reject(new Error("Upload failed"));
    request.onabort = () => reject(new Error("Upload cancelled"));
    signal.addEventListener("abort", () => request.abort());
    if (signal.aborted) return reject(new Error("Upload cancelled"));
    request.send(file);
  });
}

async function uploadFile(file: File, onProgress: (percent: number) => void, signal: AbortSignal): Promise<string> {
  const response = await fetch("/api/uploads", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ size: file.size }),
    signal,
  });
  if (!response.ok) throw new Error("Upload failed");
  const { id, url } = (await response.json()) as { id: string; url: string };
  await putFile(url, file, onProgress, signal);
  return id;
}

/** Files picked for an outgoing email. They upload as soon as they are picked. */
export function useAttachments() {
  const [files, setFiles] = useState<PickedFile[]>([]);
  const [error, setError] = useState("");
  const uploads = useRef(new Map<string, AbortController>());
  const totalBytes = files.reduce((sum, file) => sum + file.size, 0);
  const uploading = files.some((file) => !file.uploadId);

  useEffect(() => {
    const running = uploads.current;
    return () => running.forEach((upload) => upload.abort());
  }, []);

  function update(id: string, change: Partial<PickedFile>) {
    setFiles((current) => current.map((file) => (file.id === id ? { ...file, ...change } : file)));
  }

  async function start(id: string, file: File) {
    const upload = new AbortController();
    uploads.current.set(id, upload);
    try {
      update(id, { uploadId: await uploadFile(file, (progress) => update(id, { progress }), upload.signal) });
    } catch {
      if (upload.signal.aborted) return;
      setFiles((current) => current.filter((item) => item.id !== id));
      setError(`Couldn't upload ${cleanFilename(file.name)}. Attach it again to retry.`);
    } finally {
      uploads.current.delete(id);
    }
  }

  function add(list: FileList | File[]) {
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

    const added = picked.map((file) => ({ id: crypto.randomUUID(), file }));
    setFiles((current) => [
      ...current,
      ...added.map(({ id, file }) => ({
        id,
        uploadId: null,
        filename: cleanFilename(file.name),
        contentType: file.type || "application/octet-stream",
        size: file.size,
        progress: 0,
      })),
    ]);
    for (const { id, file } of added) void start(id, file);
  }

  function remove(id: string) {
    uploads.current.get(id)?.abort();
    setFiles((current) => current.filter((file) => file.id !== id));
    setError("");
  }

  /** Payload for /api/emails/send; complete once `uploading` is false. */
  const payload: OutgoingAttachment[] = files.flatMap(({ uploadId, filename, contentType }) =>
    uploadId ? [{ id: uploadId, filename, contentType }] : [],
  );
  const chips = files.map(({ id, uploadId, filename, contentType, size, progress }) => ({
    id,
    filename,
    contentType,
    detail: uploadId ? formatBytes(size) : `Uploading ${progress}%`,
  }));
  const summary = files.length > 0 ? `${formatBytes(totalBytes)} of ${formatBytes(MAX_ATTACHMENT_BYTES)} · ` : "";

  return { files, chips, summary, uploading, error, add, remove, payload };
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
