"use client";

import { FormEvent, useCallback, useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { AttachButton, AttachmentChips, useAttachments } from "@/components/inbox/attachment-picker";
import { MarkdownEditor } from "@/components/inbox/markdown-editor";
import { icons } from "@/components/ui/icons";
import { iconButtonClass } from "@/components/ui/tooltip";
import { formatBytes } from "@/lib/outgoing-attachments";
import type { Draft } from "@/lib/types";

type ComposeModalProps = {
  /** Draft to continue; null starts a new message. Remount (key) to switch. */
  draft: Draft | null;
  /** Id the message is saved under (the draft's own id when continuing one). */
  draftId: string;
  signatureHtml: string;
  onClose: () => void;
  onSent: () => void;
  /** Called after a draft is saved or deleted, so the Drafts list can refresh. */
  onDraftsChange: () => void;
};

type ComposeSize = "default" | "expanded" | "minimized";
type DraftFields = { to: string; cc: string; bcc: string; subject: string; body: string };

/** Typing pauses this long before the draft is saved. */
const AUTOSAVE_DELAY_MS = 1500;
/** Browsers cap keepalive requests (used while the tab closes) at 64 KB. */
const KEEPALIVE_LIMIT = 60_000;

function draftFields(draft: Draft | null): DraftFields {
  return {
    to: draft?.to ?? "",
    cc: draft?.cc ?? "",
    bcc: draft?.bcc ?? "",
    subject: draft?.subject ?? "",
    body: draft?.body ?? "",
  };
}

export function ComposeModal({
  draft,
  draftId,
  signatureHtml,
  onClose,
  onSent,
  onDraftsChange,
}: ComposeModalProps) {
  const [to, setTo] = useState(draft?.to ?? "");
  const [cc, setCc] = useState(draft?.cc ?? "");
  const [bcc, setBcc] = useState(draft?.bcc ?? "");
  const [showCc, setShowCc] = useState(Boolean(draft?.cc));
  const [showBcc, setShowBcc] = useState(Boolean(draft?.bcc));
  const [subject, setSubject] = useState(draft?.subject ?? "");
  const [body, setBody] = useState(draft?.body ?? "");
  const [instructions, setInstructions] = useState("");
  const [showAi, setShowAi] = useState(false);
  const [sending, setSending] = useState(false);
  const [drafting, setDrafting] = useState(false);
  const [error, setError] = useState("");
  const [size, setSize] = useState<ComposeSize>("default");
  const [dragging, setDragging] = useState(false);
  const files = useAttachments();
  const toRef = useRef<HTMLInputElement>(null);
  const bodyRef = useRef<HTMLTextAreaElement>(null);

  // Autosave. The browser picks the draft id so repeated saves update one row.
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved" | "error">(draft ? "saved" : "idle");
  const [saveError, setSaveError] = useState("");
  const fieldsRef = useRef(draftFields(draft));
  const savedRef = useRef(JSON.stringify(draftFields(draft)));
  const onServerRef = useRef(Boolean(draft));
  const chainRef = useRef<Promise<void>>(Promise.resolve());
  // Set once the message is sent or discarded, so nothing saves it again.
  const doneRef = useRef(false);

  const saveNow = useCallback(
    (keepalive = false) => {
      async function run() {
        if (doneRef.current) return;
        const fields = fieldsRef.current;
        const snapshot = JSON.stringify(fields);
        if (snapshot === savedRef.current) return;
        const empty = Object.values(fields).every((value) => !value.trim());
        if (empty && !onServerRef.current) {
          savedRef.current = snapshot;
          return;
        }
        setSaveState("saving");
        try {
          const response = await fetch(`/api/drafts/${draftId}`, {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: snapshot,
            keepalive: keepalive && snapshot.length < KEEPALIVE_LIMIT,
          });
          if (!response.ok) {
            const data = (await response.json().catch(() => ({}))) as { error?: string };
            throw new Error(data.error ?? "Couldn't save draft");
          }
          savedRef.current = snapshot;
          onServerRef.current = !empty;
          setSaveState(empty ? "idle" : "saved");
          setSaveError("");
          onDraftsChange();
        } catch (error) {
          setSaveState("error");
          setSaveError(error instanceof Error ? error.message : "Couldn't save draft");
        }
      }
      // One save at a time, in order, so an older save never lands last.
      const next = chainRef.current.then(run);
      chainRef.current = next.catch(() => {});
      return next;
    },
    [draftId, onDraftsChange],
  );

  useEffect(() => {
    fieldsRef.current = { to, cc, bcc, subject, body };
    const timer = setTimeout(() => void saveNow(), AUTOSAVE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [to, cc, bcc, subject, body, saveNow]);

  // Closing the window (or the tab) saves straight away, like Gmail.
  useEffect(() => {
    function onPageHide() {
      void saveNow(true);
    }
    window.addEventListener("pagehide", onPageHide);
    return () => {
      window.removeEventListener("pagehide", onPageHide);
      void saveNow();
    };
  }, [saveNow]);

  useEffect(() => {
    requestAnimationFrame(() => {
      const textarea = bodyRef.current;
      if (!draft?.to || !textarea) {
        toRef.current?.focus();
        return;
      }
      // Continue a draft where it ends.
      textarea.focus();
      textarea.setSelectionRange(textarea.value.length, textarea.value.length);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- focus once, when the window opens
  }, []);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        if (size === "expanded") setSize("default");
        else setSize("minimized");
      }
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [size]);

  const busy = sending || drafting;
  const hasContent = Boolean(to.trim() || cc.trim() || bcc.trim() || subject.trim() || body.trim());
  const title = subject.trim() || (draft ? "Draft" : "New Message");

  // Closing keeps the draft: unmounting saves anything not yet saved.
  function handleClose() {
    onClose();
  }

  async function handleDiscard() {
    if ((hasContent || files.files.length > 0) && !window.confirm("Discard this draft?")) return;
    doneRef.current = true;
    await chainRef.current;
    if (onServerRef.current) {
      await fetch(`/api/drafts/${draftId}`, { method: "DELETE" }).catch(() => undefined);
      onDraftsChange();
    }
    onClose();
  }

  async function handleDraft() {
    if (!subject.trim()) {
      setError("Add a subject before drafting");
      return;
    }

    if (body.trim()) {
      const confirmed = window.confirm(
        "Replace your current message with an AI draft?",
      );
      if (!confirmed) return;
    }

    setDrafting(true);
    setError("");

    const response = await fetch("/api/emails/draft", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        to: to.split(",").map((value) => value.trim()).filter(Boolean),
        subject,
        instructions: instructions.trim() || undefined,
      }),
    });

    if (!response.ok) {
      const data = (await response.json()) as { error?: string };
      setError(data.error ?? "Failed to draft email");
      setDrafting(false);
      return;
    }

    const data = (await response.json()) as { bodyText: string };
    setBody(data.bodyText);
    setDrafting(false);
    requestAnimationFrame(() => bodyRef.current?.focus());
  }

  async function handleSubmit(event?: FormEvent) {
    event?.preventDefault();
    if (!to.trim() || !subject.trim() || !body.trim()) {
      setError("To, subject, and message are required");
      return;
    }

    setSending(true);
    setError("");
    // Stop autosaving and let any save in progress finish, so it can't bring the
    // draft back after the server deletes it on send.
    doneRef.current = true;
    await chainRef.current;

    const response = await fetch("/api/emails/send", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        to: to.split(",").map((value) => value.trim()).filter(Boolean),
        cc: cc.split(",").map((value) => value.trim()).filter(Boolean),
        bcc: bcc.split(",").map((value) => value.trim()).filter(Boolean),
        subject,
        bodyHtml: body,
        mode: "compose",
        attachments: files.payload,
        draftId,
      }),
    });

    if (!response.ok) {
      const data = (await response.json().catch(() => ({}))) as { error?: string };
      setError(data.error ?? "Failed to send email");
      setSending(false);
      doneRef.current = false;
      void saveNow();
      return;
    }

    if (onServerRef.current) onDraftsChange();
    onSent();
    onClose();
  }

  if (size === "minimized") {
    return (
      <div className="motion-minimized-in fixed bottom-0 right-4 z-50 w-[min(18rem,calc(100vw-2rem))] overflow-hidden rounded-t-xl border border-zinc-200 bg-white pb-[env(safe-area-inset-bottom)] shadow-2xl shadow-black/10 dark:border-zinc-800 dark:bg-zinc-950">
        <button
          type="button"
          onClick={() => setSize("default")}
          className="flex min-h-12 w-full items-center justify-between px-4 py-3 text-left text-sm"
        >
          <span className="truncate font-medium text-zinc-800 dark:text-zinc-200">{title}</span>
          <span className="flex items-center gap-1">
            <span
              role="button"
              tabIndex={0}
              onClick={(event) => {
                event.stopPropagation();
                handleClose();
              }}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.stopPropagation();
                  handleClose();
                }
              }}
              className="rounded px-1.5 py-0.5 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
              aria-label="Save and close"
              title="Save and close"
            >
              ×
            </span>
          </span>
        </button>
      </div>
    );
  }

  const expanded = size === "expanded";

  return (
    <div
      className={`motion-modal-in fixed z-50 flex flex-col overflow-hidden border border-zinc-200 bg-white shadow-2xl shadow-black/10 dark:border-zinc-700 dark:bg-zinc-900 dark:shadow-black/50 ${
        expanded
          ? "inset-0 rounded-none sm:inset-6 sm:rounded-xl"
          : "inset-x-0 bottom-0 w-full rounded-t-xl pb-[env(safe-area-inset-bottom)] sm:inset-x-auto sm:right-4 sm:w-[560px]"
      }`}
      style={
        expanded
          ? undefined
          : { maxHeight: "min(640px, calc(100dvh - 1rem - env(safe-area-inset-bottom, 0px)))" }
      }
    >
      <div className="flex shrink-0 items-center gap-2 border-b border-zinc-200 bg-zinc-50 px-3 py-2 dark:border-zinc-800 dark:bg-zinc-950">
        <h2 className="min-w-0 flex-1 truncate text-sm font-medium">{title}</h2>
        <button
          type="button"
          onClick={() => setSize("minimized")}
          disabled={busy}
          className="rounded px-2 py-1 text-xs text-zinc-500 hover:bg-zinc-200 hover:text-zinc-800 disabled:opacity-40 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
          aria-label="Minimize"
        >
          —
        </button>
        <button
          type="button"
          onClick={() => setSize(expanded ? "default" : "expanded")}
          disabled={busy}
          className="rounded px-2 py-1 text-xs text-zinc-500 hover:bg-zinc-200 hover:text-zinc-800 disabled:opacity-40 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
          aria-label={expanded ? "Restore" : "Expand"}
        >
          {expanded ? "⌟⌜" : "⌜⌟"}
        </button>
        <button
          type="button"
          onClick={handleClose}
          disabled={busy}
          className="rounded px-2 py-1 text-xs text-zinc-500 hover:bg-zinc-200 hover:text-zinc-800 disabled:opacity-40 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
          aria-label="Save and close"
          title="Save and close"
        >
          ×
        </button>
      </div>

      <form
        onSubmit={(event) => void handleSubmit(event)}
        onDragOver={(event) => {
          if (!event.dataTransfer.types.includes("Files")) return;
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node)) setDragging(false);
        }}
        onDrop={(event) => {
          if (!event.dataTransfer.files.length) return;
          event.preventDefault();
          setDragging(false);
          void files.add(event.dataTransfer.files);
        }}
        className={`relative flex min-h-0 flex-1 flex-col ${dragging ? "ring-2 ring-inset ring-blue-500" : ""}`}
      >
        <div className="shrink-0 divide-y divide-zinc-100 dark:divide-zinc-900">
          <RecipientRow
            label="To"
            value={to}
            onChange={setTo}
            inputRef={toRef}
            disabled={busy}
            required
            trailing={
              <div className="flex gap-2 text-xs text-zinc-500">
                {!showCc ? (
                  <button type="button" onClick={() => setShowCc(true)} className="rounded px-1.5 py-0.5 transition hover:bg-zinc-100 hover:text-zinc-800 dark:hover:bg-zinc-800 dark:hover:text-zinc-200">
                    Cc
                  </button>
                ) : null}
                {!showBcc ? (
                  <button type="button" onClick={() => setShowBcc(true)} className="rounded px-1.5 py-0.5 transition hover:bg-zinc-100 hover:text-zinc-800 dark:hover:bg-zinc-800 dark:hover:text-zinc-200">
                    Bcc
                  </button>
                ) : null}
              </div>
            }
          />
          {showCc ? (
            <div className="motion-fade-in"><RecipientRow label="Cc" value={cc} onChange={setCc} disabled={busy} /></div>
          ) : null}
          {showBcc ? (
            <div className="motion-fade-in"><RecipientRow label="Bcc" value={bcc} onChange={setBcc} disabled={busy} /></div>
          ) : null}
          <RecipientRow
            label="Subject"
            value={subject}
            onChange={setSubject}
            disabled={busy}
            required
          />
        </div>

        <div className="flex min-h-0 flex-1 flex-col gap-2 p-3">
          <MarkdownEditor
            value={body}
            onChange={setBody}
            disabled={busy}
            rows={expanded ? 18 : 10}
            textareaRef={bodyRef}
            onSubmit={() => void handleSubmit()}
            className="min-h-0 flex-1"
            placeholder="Write your message in Markdown… Paste Markdown to auto-format."
          />

          {showAi ? (
            <div className="motion-fade-in flex gap-2">
              <input
                type="text"
                value={instructions}
                onChange={(event) => setInstructions(event.target.value)}
                placeholder="Notes for AI draft (tone, points to cover…)"
                disabled={busy}
                className="min-w-0 flex-1 rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm max-sm:text-base focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:outline-none dark:border-zinc-700 dark:bg-zinc-900"
              />
              <button
                type="button"
                onClick={() => void handleDraft()}
                disabled={busy || !subject.trim()}
                className="motion-press rounded-lg border border-zinc-300 px-3 py-2 text-sm transition hover:bg-zinc-50 disabled:opacity-40 dark:border-zinc-700 dark:hover:bg-zinc-800"
              >
                {drafting ? "Drafting…" : "Draft"}
              </button>
            </div>
          ) : null}

          {signatureHtml ? (
            <div className="max-h-24 overflow-hidden rounded-lg border border-dashed border-zinc-200 bg-white px-3 py-2 opacity-90 dark:border-zinc-700">
              <div
                className="prose prose-sm max-w-none text-xs text-zinc-900"
                dangerouslySetInnerHTML={{ __html: signatureHtml }}
              />
            </div>
          ) : null}

          <AttachmentChips
            chips={files.files.map((file) => ({ ...file, detail: formatBytes(file.size) }))}
            onRemove={files.remove}
            disabled={busy}
          />
          {files.error ? <p className="motion-fade-in text-sm text-red-600">{files.error}</p> : null}
          {files.files.length > 0 ? (
            <p className="text-xs text-zinc-500">Attachments aren&apos;t kept in drafts. Send before closing to include them.</p>
          ) : null}

          {error ? <p className="motion-fade-in text-sm text-red-600">{error}</p> : null}
        </div>

        <div className="flex shrink-0 items-center gap-2 border-t border-zinc-200 px-3 py-2.5 dark:border-zinc-800">
          <button
            type="submit"
            disabled={busy || !to.trim() || !subject.trim() || !body.trim()}
            className="motion-press inline-flex min-h-10 items-center rounded-full bg-blue-600 px-5 py-2 text-sm font-medium text-zinc-950 transition hover:bg-blue-700 active:scale-[0.97] disabled:opacity-50"
          >
            {sending ? "Sending…" : "Send"}
          </button>
          <AttachButton onFiles={(list) => void files.add(list)} disabled={busy} />
          <button
            type="button"
            onClick={() => setShowAi((value) => !value)}
            disabled={busy}
            className="motion-press inline-flex min-h-10 items-center rounded-lg px-3 py-2 text-sm text-zinc-600 transition hover:bg-zinc-100 disabled:opacity-40 dark:text-zinc-300 dark:hover:bg-zinc-900"
          >
            {showAi ? "Hide AI" : "AI draft"}
          </button>
          <p
            role="status"
            title={saveState === "error" ? saveError : undefined}
            className={`ml-auto truncate text-xs ${saveState === "error" ? "text-red-600" : "text-zinc-400"}`}
          >
            {saveState === "saving"
              ? "Saving…"
              : saveState === "saved"
                ? "Draft saved"
                : saveState === "error"
                  ? "Couldn't save draft"
                  : null}
            <span className="hidden sm:inline">
              {saveState !== "idle" ? " · " : ""}
              {files.files.length > 0 ? `${formatBytes(files.totalBytes)} of 3 MB · ` : ""}⌘/Ctrl + Enter to send
            </span>
          </p>
          {/* Plain title: a tooltip below the button would be clipped by the window. */}
          <button
            type="button"
            onClick={() => void handleDiscard()}
            disabled={busy}
            aria-label="Discard draft"
            title="Discard draft"
            className={iconButtonClass}
          >
            {icons.trash}
          </button>
        </div>
      </form>
    </div>
  );
}

function RecipientRow({
  label,
  value,
  onChange,
  disabled,
  required,
  inputRef,
  trailing,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  required?: boolean;
  inputRef?: RefObject<HTMLInputElement | null>;
  trailing?: ReactNode;
}) {
  return (
    <div className="flex items-center gap-2 px-3 py-2">
      <span className="w-14 shrink-0 text-xs text-zinc-500">{label}</span>
      <input
        ref={inputRef}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        disabled={disabled}
        required={required}
        className="min-w-0 flex-1 bg-transparent text-sm max-sm:text-base outline-none placeholder:text-zinc-400 focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-inset focus-visible:outline-none"
        placeholder={label === "Subject" ? "" : "email@example.com"}
      />
      {trailing}
    </div>
  );
}
