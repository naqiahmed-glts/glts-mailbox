"use client";

import { useEffect, useState } from "react";
import { Tooltip } from "@/components/ui/tooltip";

const copyIcon = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4" aria-hidden="true">
    <rect x="9" y="9" width="13" height="13" rx="2" />
    <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
  </svg>
);

const checkIcon = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4" aria-hidden="true">
    <path d="M20 6 9 17l-5-5" />
  </svg>
);

/** Small icon button that copies `value`, showing a check for a moment afterwards. */
export function CopyButton({ value, label = "Copy" }: { value: string; label?: string }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");

  useEffect(() => {
    if (state === "idle") return;
    const timer = setTimeout(() => setState("idle"), 1500);
    return () => clearTimeout(timer);
  }, [state]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setState("copied");
    } catch {
      setState("failed");
    }
  }

  const tooltip = state === "copied" ? "Copied" : state === "failed" ? "Couldn't copy" : label;

  return (
    <Tooltip label={tooltip}>
      <button
        type="button"
        onClick={() => void copy()}
        aria-label={`${label}: ${value}`}
        className={`motion-press inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md transition hover:bg-zinc-100 dark:hover:bg-zinc-800 ${
          state === "copied" ? "text-blue-800 dark:text-blue-400" : "text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
        }`}
      >
        {state === "copied" ? checkIcon : copyIcon}
      </button>
      {/* Announce the result to screen readers. */}
      <span role="status" className="sr-only">
        {state === "copied" ? `Copied ${value}` : state === "failed" ? "Couldn't copy" : ""}
      </span>
    </Tooltip>
  );
}
