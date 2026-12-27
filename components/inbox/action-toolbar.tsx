"use client";

import type { ReactNode } from "react";
import { icons } from "@/components/ui/icons";
import { iconButtonClass, Tooltip } from "@/components/ui/tooltip";

type ActionToolbarProps = {
  isStarred: boolean;
  isArchived: boolean;
  disabled?: boolean;
  onArchive: () => void;
  onTrash: () => void;
  onStar: () => void;
  onMarkUnread: () => void;
  onReply: () => void;
  onReplyAll: () => void;
  onForward: () => void;
  onBack?: () => void;
};

/** Icon-only button with a Gmail-style tooltip (label + shortcut) on hover or keyboard focus. */
function ToolbarButton({
  label,
  shortcut,
  icon,
  onClick,
  disabled,
  active,
}: {
  label: string;
  shortcut?: string;
  icon: ReactNode;
  onClick: () => void;
  disabled?: boolean;
  active?: boolean;
}) {
  return (
    <Tooltip label={label} shortcut={shortcut}>
      <button
        type="button"
        onClick={onClick}
        disabled={disabled}
        aria-label={label}
        aria-keyshortcuts={shortcut}
        aria-pressed={active}
        className={`${iconButtonClass} ${active ? "!text-amber-500 hover:!bg-amber-100 dark:hover:!bg-amber-950" : ""}`}
      >
        {icon}
      </button>
    </Tooltip>
  );
}

/** Shown instead of ActionToolbar in Trash, where restoring is the only action. */
export function TrashToolbar({ onRestore, onBack }: { onRestore: () => void; onBack: () => void }) {
  return (
    <div className="motion-fade-in flex items-center border-b border-zinc-200 dark:border-zinc-800">
      <div className="flex shrink-0 items-center border-r border-zinc-200 px-1 lg:hidden dark:border-zinc-800">
        <ToolbarButton label="Back" icon={icons.back} onClick={onBack} />
      </div>
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-3 px-3 py-1.5">
        <button
          type="button"
          onClick={onRestore}
          className="motion-press inline-flex min-h-9 items-center gap-2 rounded-md bg-blue-600 px-3 text-sm font-medium text-zinc-950 transition hover:bg-blue-700"
        >
          {icons.moveToInbox}
          Restore
        </button>
        <span className="text-xs text-zinc-500 dark:text-zinc-400">In Trash</span>
      </div>
    </div>
  );
}

export function ActionToolbar({
  isStarred,
  isArchived,
  disabled,
  onArchive,
  onTrash,
  onStar,
  onMarkUnread,
  onReply,
  onReplyAll,
  onForward,
  onBack,
}: ActionToolbarProps) {
  return (
    <div className="motion-fade-in flex items-center border-b border-zinc-200 dark:border-zinc-800">
      {onBack ? (
        <div className="flex shrink-0 items-center border-r border-zinc-200 px-1 lg:hidden dark:border-zinc-800">
          <ToolbarButton label="Back" icon={icons.back} onClick={onBack} disabled={disabled} />
        </div>
      ) : null}
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-0.5 px-2 py-1">
        <ToolbarButton
          label={isArchived ? "Move to inbox" : "Archive"}
          shortcut="e"
          icon={isArchived ? icons.moveToInbox : icons.archive}
          onClick={onArchive}
          disabled={disabled}
        />
        <ToolbarButton label="Delete" shortcut="#" icon={icons.trash} onClick={onTrash} disabled={disabled} />
        <ToolbarButton
          label={isStarred ? "Starred" : "Star"}
          shortcut="s"
          icon={icons.star(isStarred)}
          onClick={onStar}
          disabled={disabled}
          active={isStarred}
        />
        <ToolbarButton
          label="Mark as unread"
          shortcut="u"
          icon={icons.markUnread}
          onClick={onMarkUnread}
          disabled={disabled}
        />
        <div className="mx-1.5 h-5 w-px shrink-0 bg-zinc-200 dark:bg-zinc-800" />
        <ToolbarButton label="Reply" shortcut="r" icon={icons.reply} onClick={onReply} disabled={disabled} />
        <ToolbarButton label="Reply all" shortcut="a" icon={icons.replyAll} onClick={onReplyAll} disabled={disabled} />
        <ToolbarButton label="Forward" icon={icons.forward} onClick={onForward} disabled={disabled} />
      </div>
    </div>
  );
}
