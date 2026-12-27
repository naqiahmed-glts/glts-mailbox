import type { ReactNode } from "react";

/**
 * Gmail-style tooltip: a small dark label below the wrapped control, shown after
 * a short hover delay or immediately on keyboard focus. The control itself must
 * carry its own aria-label; this is visual only.
 */
export function Tooltip({
  label,
  shortcut,
  align = "center",
  children,
}: {
  label: string;
  shortcut?: string;
  /** "end" keeps tooltips on the right edge of the screen from overflowing. */
  align?: "center" | "end";
  children: ReactNode;
}) {
  return (
    <span className="group relative inline-flex">
      {children}
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute top-full z-30 mt-1 whitespace-nowrap rounded-md bg-zinc-900 px-2 py-1 text-xs font-medium text-white opacity-0 shadow-lg transition-opacity delay-0 group-hover:opacity-100 group-hover:delay-300 group-has-[:focus-visible]:opacity-100 dark:bg-zinc-100 dark:text-zinc-900 ${
          align === "end" ? "right-0" : "left-1/2 -translate-x-1/2"
        }`}
      >
        {label}
        {shortcut ? <span className="ml-1.5 opacity-60">{shortcut}</span> : null}
      </span>
    </span>
  );
}

/** Round icon-only button class, shared by toolbars and the header. */
export const iconButtonClass =
  "motion-press inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-zinc-600 transition hover:bg-zinc-100 hover:text-zinc-900 disabled:opacity-40 dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-zinc-100";
