"use client";

import { useMemo, useState } from "react";
import { AttachmentList } from "@/components/inbox/attachment-list";
import { Avatar } from "@/components/ui/avatar";
import { PaperclipIcon } from "@/lib/attachments";
import type { Email } from "@/lib/types";
import { sanitizeHtml } from "@/lib/sanitize";
import { splitQuotedHtml, splitQuotedText } from "@/lib/quoted-text";
import { parseSender, senderLabel } from "@/lib/utils";

type EmailViewProps = {
  email: Email | null;
  thread: Email[];
  loading: boolean;
  refreshing?: boolean;
  /** The signed-in mailbox, shown as "me" in recipient lists. */
  currentUserEmail?: string;
};

function formatRecipients(values: string[], currentUserEmail?: string) {
  if (values.length === 0) return "—";
  const me = currentUserEmail?.toLowerCase();
  return values
    .map((value) => (me && parseSender(value).address.toLowerCase() === me ? "me" : senderLabel(value)))
    .join(", ");
}

function formatShortDate(value: string) {
  return new Date(value).toLocaleString([], {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

const relativeTime = new Intl.RelativeTimeFormat(undefined, { numeric: "auto" });

/** "2 minutes ago", "yesterday", … for the last week; empty after that (the date is enough). */
function formatRelative(value: string) {
  const seconds = Math.round((new Date(value).getTime() - Date.now()) / 1000);
  const abs = Math.abs(seconds);
  if (abs < 60) return "just now";
  if (abs < 3600) return relativeTime.format(Math.round(seconds / 60), "minute");
  if (abs < 86400) return relativeTime.format(Math.round(seconds / 3600), "hour");
  if (abs < 7 * 86400) return relativeTime.format(Math.round(seconds / 86400), "day");
  return "";
}

function QuotedToggle({ expanded, onToggle }: { expanded: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={expanded}
      aria-label={expanded ? "Hide quoted text" : "Show quoted text"}
      title={expanded ? "Hide quoted text" : "Show trimmed content"}
      className="motion-press my-2 inline-flex h-5 items-center rounded-full bg-zinc-200 px-2 text-xs font-bold leading-none tracking-widest text-zinc-600 transition hover:bg-zinc-300 dark:bg-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-700"
    >
      •••
    </button>
  );
}

function EmailBody({ email }: { email: Email }) {
  const [showQuoted, setShowQuoted] = useState(false);
  const html = useMemo(() => (email.html ? splitQuotedHtml(sanitizeHtml(email.html)) : null), [email.html]);
  const text = useMemo(() => (!email.html && email.text ? splitQuotedText(email.text) : null), [email.html, email.text]);

  const htmlClass = "prose prose-sm max-w-none break-words dark:prose-invert [&_img]:h-auto [&_img]:max-w-full";
  const textClass = "whitespace-pre-wrap break-words font-sans text-sm leading-relaxed";

  if (html) {
    return (
      <div className="max-w-full overflow-x-auto overscroll-x-contain">
        <div className={htmlClass} dangerouslySetInnerHTML={{ __html: html.main }} />
        {html.quoted ? (
          <>
            <QuotedToggle expanded={showQuoted} onToggle={() => setShowQuoted((value) => !value)} />
            {showQuoted ? (
              <div className={`${htmlClass} motion-fade-in`} dangerouslySetInnerHTML={{ __html: html.quoted }} />
            ) : null}
          </>
        ) : null}
      </div>
    );
  }

  if (text) {
    return (
      <div>
        <pre className={textClass}>{text.main}</pre>
        {text.quoted ? (
          <>
            <QuotedToggle expanded={showQuoted} onToggle={() => setShowQuoted((value) => !value)} />
            {showQuoted ? <pre className={`${textClass} motion-fade-in text-zinc-500`}>{text.quoted}</pre> : null}
          </>
        ) : null}
      </div>
    );
  }

  return <p className="text-sm text-zinc-500">No content</p>;
}

function MessageCard({
  message,
  expanded,
  onToggle,
  currentUserEmail,
}: {
  message: Email;
  expanded: boolean;
  onToggle: () => void;
  currentUserEmail?: string;
}) {
  const attached = message.attachments.length > 0;
  const relative = formatRelative(message.createdAt);

  if (!expanded) {
    return (
      <button
        type="button"
        onClick={onToggle}
        className="motion-press flex w-full items-center gap-3 border-b border-zinc-200 px-1 py-3 text-left transition hover:bg-zinc-50 dark:border-zinc-800 dark:hover:bg-zinc-900/60"
      >
        <Avatar from={message.from} size="sm" />
        <span className="max-w-[30%] shrink-0 truncate text-sm font-semibold sm:max-w-none sm:w-40">
          {senderLabel(message.from)}
        </span>
        <span className="min-w-0 flex-1 truncate text-sm text-zinc-500">
          {message.snippet || "(no preview)"}
        </span>
        {attached ? (
          <PaperclipIcon className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
        ) : null}
        <span className="shrink-0 text-[11px] text-zinc-500 sm:text-xs">
          {formatShortDate(message.createdAt)}
        </span>
      </button>
    );
  }

  const { address } = parseSender(message.from);

  return (
    <article className="border-b border-zinc-200 py-5 dark:border-zinc-800">
      <button
        type="button"
        onClick={onToggle}
        className="flex w-full items-start gap-3 text-left"
      >
        <Avatar from={message.from} size="md" />
        <div className="min-w-0 flex-1">
          <div className="flex flex-col gap-0.5 sm:flex-row sm:items-start sm:justify-between sm:gap-3">
            <p className="min-w-0 truncate text-sm">
              <span className="font-semibold text-zinc-900 dark:text-zinc-100">{senderLabel(message.from)}</span>{" "}
              <span className="text-xs text-zinc-500">&lt;{address}&gt;</span>
            </p>
            <p className="flex shrink-0 items-center gap-1.5 text-xs text-zinc-500">
              {attached ? <PaperclipIcon className="h-3.5 w-3.5 text-zinc-400" /> : null}
              <time dateTime={message.createdAt} title={new Date(message.createdAt).toLocaleString()}>
                {formatShortDate(message.createdAt)}
                {relative ? ` (${relative})` : ""}
              </time>
            </p>
          </div>
          <p className="mt-0.5 truncate text-xs text-zinc-500" title={[...message.to, ...message.cc].join(", ")}>
            to {formatRecipients(message.to, currentUserEmail)}
            {message.cc.length > 0 ? `, cc ${formatRecipients(message.cc, currentUserEmail)}` : ""}
          </p>
        </div>
      </button>
      {/* Indented to line up with the sender name, like Gmail; full width on phones. */}
      <div className="mt-4 sm:pl-[52px]">
        <EmailBody email={message} />
        <AttachmentList attachments={message.attachments} sent={message.direction === "outbound"} />
      </div>
    </article>
  );
}

export function EmailView({ email, thread, loading, refreshing, currentUserEmail }: EmailViewProps) {
  const latestId = thread[thread.length - 1]?.id ?? null;
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => new Set(latestId ? [latestId] : []));
  // Reset to "latest message open" only when the latest message changes, not on
  // every background refresh (which would collapse what the reader expanded).
  const [expandedFor, setExpandedFor] = useState(latestId);
  if (expandedFor !== latestId) {
    setExpandedFor(latestId);
    setExpandedIds(new Set(latestId ? [latestId] : []));
  }

  if (!email && loading) {
    return (
      <section className="flex flex-1 flex-col p-6">
        <div className="animate-pulse space-y-4">
          <div className="h-6 w-2/3 rounded bg-zinc-200 dark:bg-zinc-800" />
          <div className="h-3 w-1/3 rounded bg-zinc-100 dark:bg-zinc-900" />
          <div className="mt-8 space-y-2">
            <div className="h-3 w-full rounded bg-zinc-100 dark:bg-zinc-900" />
            <div className="h-3 w-5/6 rounded bg-zinc-100 dark:bg-zinc-900" />
            <div className="h-3 w-4/6 rounded bg-zinc-100 dark:bg-zinc-900" />
          </div>
        </div>
      </section>
    );
  }

  if (!email) {
    return (
      <section className="flex flex-1 items-center justify-center px-4">
        <div className="motion-fade-in max-w-xs text-center">
          <p className="text-sm font-medium text-zinc-600 dark:text-zinc-400">
            No conversation selected
          </p>
          <p className="mt-1.5 text-xs text-zinc-500">
            Choose a thread from the sidebar or press <kbd className="rounded border border-zinc-300 bg-zinc-50 px-1 text-xs dark:border-zinc-700 dark:bg-zinc-900">j</kbd> / <kbd className="rounded border border-zinc-300 bg-zinc-50 px-1 text-xs dark:border-zinc-700 dark:bg-zinc-900">k</kbd> to navigate
          </p>
        </div>
      </section>
    );
  }

  function toggle(id: string) {
    setExpandedIds((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  const threadHasAttachments = thread.some((message) => message.attachments.length > 0);

  return (
    <section className="relative flex min-h-0 flex-1 flex-col overflow-hidden">
      {refreshing ? (
        <div className="absolute inset-x-0 top-0 z-10 h-0.5 overflow-hidden bg-zinc-100 dark:bg-zinc-900">
          <div className="inbox-progress-bar h-full w-1/3 bg-blue-500" />
        </div>
      ) : null}

      <div className="motion-fade-in shrink-0 border-b border-zinc-200 px-4 py-4 dark:border-zinc-800 sm:px-6">
        <h2 className="flex items-center gap-2 text-lg font-semibold tracking-tight sm:text-xl">
          <span className="min-w-0 truncate">{email.subject || "(no subject)"}</span>
          {threadHasAttachments ? (
            <PaperclipIcon className="h-4 w-4 shrink-0 text-zinc-400" />
          ) : null}
        </h2>
        {thread.length > 1 ? (
          <p className="mt-1 text-xs text-zinc-500">{thread.length} messages</p>
        ) : null}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-contain px-4 sm:px-6">
        {thread.map((message, index) => (
          <div
            key={message.id}
            className="motion-fade-in"
            style={{ animationDelay: `${Math.min(index * 40, 200)}ms` }}
          >
            <MessageCard
              message={message}
              expanded={expandedIds.has(message.id)}
              onToggle={() => toggle(message.id)}
              currentUserEmail={currentUserEmail}
            />
          </div>
        ))}
      </div>
    </section>
  );
}
