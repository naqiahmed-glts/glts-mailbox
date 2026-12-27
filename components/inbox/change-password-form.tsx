"use client";

import { useRouter } from "next/navigation";
import { FormEvent, useState } from "react";
import { MIN_PASSWORD_LENGTH } from "@/lib/password-rules";

const inputClass =
  "w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm max-sm:text-base focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:outline-none dark:border-zinc-700 dark:bg-zinc-900";

export function ChangePasswordForm({ email }: { email: string }) {
  const router = useRouter();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  // Collapsed by default; the fields appear after clicking "Change password".
  const [open, setOpen] = useState(false);

  function close() {
    setCurrent("");
    setNext("");
    setConfirm("");
    setOpen(false);
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setMessage(null);

    if (next.length < MIN_PASSWORD_LENGTH) {
      setMessage({ kind: "error", text: `New password must be at least ${MIN_PASSWORD_LENGTH} characters` });
      return;
    }
    if (next !== confirm) {
      setMessage({ kind: "error", text: "New passwords don't match" });
      return;
    }

    setSaving(true);
    const response = await fetch("/api/account/password", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ currentPassword: current, newPassword: next }),
    });
    setSaving(false);

    if (!response.ok) {
      const data = (await response.json().catch(() => ({}))) as { error?: string; signedOut?: boolean };
      if (data.signedOut) {
        router.push("/login?signedOut=attempts");
        router.refresh();
        return;
      }
      setMessage({ kind: "error", text: data.error ?? "Couldn't change password" });
      return;
    }

    close();
    setMessage({ kind: "ok", text: "Password changed. You've been signed out on your other devices." });
  }

  return (
    <section className="mt-10 border-t border-zinc-200 pt-8 dark:border-zinc-800">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="text-lg font-semibold">Change password</h2>
          <p className="mt-1 text-sm text-zinc-500">
            {open
              ? "Enter your current password to confirm it's you."
              : "Update the password you use to sign in."}
          </p>
        </div>
        {!open ? (
          <button
            type="button"
            onClick={() => {
              setMessage(null);
              setOpen(true);
            }}
            className="motion-press inline-flex min-h-10 shrink-0 items-center self-start rounded-lg border border-zinc-300 px-4 py-2 text-sm font-medium transition hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-900"
          >
            Change password
          </button>
        ) : null}
      </div>

      {!open && message?.kind === "ok" ? (
        <p role="status" className="motion-fade-in mt-3 text-sm text-blue-800 dark:text-blue-400">
          {message.text}
        </p>
      ) : null}

      {open ? (
        <form onSubmit={handleSubmit} className="motion-fade-in mt-4 max-w-md space-y-4">
          {/* Lets password managers attach the new password to the right account. */}
          <input type="text" name="username" autoComplete="username" value={email} hidden readOnly />
          <div>
            <label htmlFor="current-password" className="mb-1 block text-sm font-medium">
              Current password
            </label>
            <input
              id="current-password"
              autoFocus
              type="password"
              autoComplete="current-password"
              value={current}
              onChange={(event) => setCurrent(event.target.value)}
              className={inputClass}
              required
            />
          </div>
          <div>
            <label htmlFor="new-password" className="mb-1 block text-sm font-medium">
              New password
            </label>
            <input
              id="new-password"
              type="password"
              autoComplete="new-password"
              minLength={MIN_PASSWORD_LENGTH}
              value={next}
              onChange={(event) => setNext(event.target.value)}
              aria-describedby="new-password-hint"
              className={inputClass}
              required
            />
            <p id="new-password-hint" className="mt-1 text-xs text-zinc-500">
              At least {MIN_PASSWORD_LENGTH} characters.
            </p>
          </div>
          <div>
            <label htmlFor="confirm-password" className="mb-1 block text-sm font-medium">
              Confirm new password
            </label>
            <input
              id="confirm-password"
              type="password"
              autoComplete="new-password"
              value={confirm}
              onChange={(event) => setConfirm(event.target.value)}
              className={inputClass}
              required
            />
          </div>

          {message ? (
            <p
              role="status"
              className={`motion-fade-in text-sm ${message.kind === "ok" ? "text-blue-800 dark:text-blue-400" : "text-red-600"}`}
            >
              {message.text}
            </p>
          ) : null}

          <button
            type="submit"
            disabled={saving}
            className="motion-press inline-flex min-h-10 items-center rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-zinc-950 transition hover:bg-blue-700 active:scale-[0.97] disabled:opacity-50"
          >
            {saving ? "Changing..." : "Change password"}
          </button>
          <button
            type="button"
            onClick={() => {
              setMessage(null);
              close();
            }}
            disabled={saving}
            className="motion-press ml-2 inline-flex min-h-10 items-center rounded-lg border border-zinc-300 px-4 py-2 text-sm transition hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-700 dark:hover:bg-zinc-900"
          >
            Cancel
          </button>
        </form>
      ) : null}
    </section>
  );
}
