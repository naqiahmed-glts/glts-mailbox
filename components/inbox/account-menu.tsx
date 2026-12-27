"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Avatar } from "@/components/ui/avatar";
import { icons } from "@/components/ui/icons";
import { Tooltip } from "@/components/ui/tooltip";

/** Gmail-style account button: initials avatar that opens a menu with the address and Sign out. */
export function AccountMenu({ email, name }: { email: string; name: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const from = name ? `${name} <${email}>` : email;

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

  async function handleSignOut() {
    setSigningOut(true);
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  }

  const button = (
    <button
      ref={buttonRef}
      type="button"
      onClick={() => setOpen((value) => !value)}
      aria-label={`Account: ${email}`}
      aria-haspopup="menu"
      aria-expanded={open}
      className="motion-press inline-flex h-10 w-10 items-center justify-center rounded-full transition hover:ring-4 hover:ring-zinc-200 dark:hover:ring-zinc-800"
    >
      <Avatar from={from} size="sm" />
    </button>
  );

  return (
    <div ref={rootRef} className="relative">
      {open ? (
        button
      ) : (
        <Tooltip label={name ? `${name} · ${email}` : email} align="end">
          {button}
        </Tooltip>
      )}

      {open ? (
        <div
          role="menu"
          className="motion-slide-down-in absolute right-0 top-full z-40 mt-2 w-72 overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-xl shadow-black/10 dark:border-zinc-800 dark:bg-zinc-900 dark:shadow-black/40"
        >
          <div className="flex flex-col items-center gap-2 px-4 pb-4 pt-5 text-center">
            <Avatar from={from} size="md" />
            <div className="min-w-0">
              {name ? <p className="truncate text-sm font-semibold">{name}</p> : null}
              <p className="truncate text-sm text-zinc-500 dark:text-zinc-400">{email}</p>
            </div>
          </div>
          <div className="border-t border-zinc-200 p-1.5 dark:border-zinc-800">
            <button
              type="button"
              role="menuitem"
              onClick={() => void handleSignOut()}
              disabled={signingOut}
              className="motion-press flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm text-zinc-700 transition hover:bg-zinc-100 disabled:opacity-50 dark:text-zinc-200 dark:hover:bg-zinc-800"
            >
              {icons.logout}
              {signingOut ? "Signing out..." : "Sign out"}
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
