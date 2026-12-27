"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { icons } from "@/components/ui/icons";
import { iconButtonClass, Tooltip } from "@/components/ui/tooltip";

type MenuItem = { label: string; icon: ReactNode; onSelect: () => void; danger?: boolean };

/** Top-right menu for the admin panel (☰ → Activity log, Sign out). */
export function AdminMenu({ items }: { items: MenuItem[] }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    function onPointerDown(event: PointerEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
        buttonRef.current?.focus();
      }
    }
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const button = (
    <button
      ref={buttonRef}
      type="button"
      onClick={() => setOpen((value) => !value)}
      aria-label="Menu"
      aria-haspopup="menu"
      aria-expanded={open}
      className={iconButtonClass}
    >
      {icons.menu}
    </button>
  );

  return (
    <div ref={rootRef} className="relative">
      {open ? button : <Tooltip label="Menu" align="end">{button}</Tooltip>}
      {open ? (
        <div
          role="menu"
          className="motion-slide-down-in absolute right-0 top-full z-40 mt-2 w-56 overflow-hidden rounded-xl border border-zinc-200 bg-white p-1.5 shadow-xl shadow-black/10 dark:border-zinc-800 dark:bg-zinc-900 dark:shadow-black/40"
        >
          {items.map((item) => (
            <button
              key={item.label}
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                item.onSelect();
              }}
              className={`motion-press flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm transition ${
                item.danger
                  ? "text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40"
                  : "text-zinc-700 hover:bg-zinc-100 dark:text-zinc-200 dark:hover:bg-zinc-800"
              }`}
            >
              {item.icon}
              {item.label}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
