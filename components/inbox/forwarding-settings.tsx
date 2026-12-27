"use client";

import { FormEvent, useState } from "react";

const inputClass =
  "w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm max-sm:text-base focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:outline-none dark:border-zinc-700 dark:bg-zinc-900";
const primaryButton =
  "motion-press inline-flex min-h-10 items-center rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-zinc-950 transition hover:bg-blue-700 active:scale-[0.97] disabled:opacity-50";
const secondaryButton =
  "motion-press inline-flex min-h-10 items-center rounded-lg border border-zinc-300 px-4 py-2 text-sm transition hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-700 dark:hover:bg-zinc-900";

async function readError(response: Response, fallback: string) {
  const data = (await response.json().catch(() => ({}))) as { error?: string };
  return data.error ?? fallback;
}

/**
 * Forward new mail to an outside address. The address must be confirmed with a
 * 6-digit code first; a copy always stays in the GeekBridge inbox.
 */
export function ForwardingSettings({
  initialForwardTo,
  initialPending,
}: {
  initialForwardTo: string | null;
  initialPending: string | null;
}) {
  const [forwardTo, setForwardTo] = useState(initialForwardTo);
  const [pending, setPending] = useState(initialPending);
  const [editing, setEditing] = useState(false);
  const [address, setAddress] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ kind: "ok" | "error"; text: string } | null>(null);

  async function sendCode(target: string) {
    setBusy(true);
    setMessage(null);
    const response = await fetch("/api/account/forwarding", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ address: target }),
    });
    setBusy(false);
    if (!response.ok) {
      setMessage({ kind: "error", text: await readError(response, "Couldn't send the code") });
      return;
    }
    const data = (await response.json()) as { pending: string };
    setPending(data.pending);
    setEditing(false);
    setCode("");
    setMessage({ kind: "ok", text: `Code sent to ${data.pending}. It expires in 15 minutes.` });
  }

  async function verify(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setMessage(null);
    const response = await fetch("/api/account/forwarding/verify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code }),
    });
    setBusy(false);
    if (!response.ok) {
      const text = await readError(response, "Couldn't confirm the code");
      // Expired or too many tries: the pending address was cleared on the server.
      if (/send a new one/i.test(text)) setCode("");
      setMessage({ kind: "error", text });
      return;
    }
    const data = (await response.json()) as { forwardTo: string };
    setForwardTo(data.forwardTo);
    setPending(null);
    setCode("");
    setMessage({ kind: "ok", text: `Forwarding is on. New mail will also go to ${data.forwardTo}.` });
  }

  async function turnOff(confirmText: string | null) {
    if (confirmText && !window.confirm(confirmText)) return;
    setBusy(true);
    setMessage(null);
    const response = await fetch("/api/account/forwarding", { method: "DELETE" });
    setBusy(false);
    if (!response.ok) {
      setMessage({ kind: "error", text: await readError(response, "Couldn't turn forwarding off") });
      return;
    }
    const wasOn = Boolean(forwardTo);
    setForwardTo(null);
    setPending(null);
    setEditing(false);
    setCode("");
    setMessage(wasOn ? { kind: "ok", text: "Forwarding is off." } : null);
  }

  const showAddressForm = editing && !pending;
  const isOff = !forwardTo && !pending;

  return (
    <section className="mt-10 border-t border-zinc-200 pt-8 dark:border-zinc-800">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="text-lg font-semibold">Forwarding</h2>
          <p className="mt-1 text-sm text-zinc-500">
            Send a copy of new incoming mail to another address. Your GeekBridge inbox keeps every email too.
          </p>
        </div>
        {isOff && !editing ? (
          <button
            type="button"
            onClick={() => {
              setMessage(null);
              setEditing(true);
            }}
            className={`${secondaryButton} shrink-0 self-start font-medium`}
          >
            Set up forwarding
          </button>
        ) : null}
      </div>

      {forwardTo ? (
        <div className="mt-4 flex flex-col gap-3 rounded-xl border border-zinc-200 p-4 sm:flex-row sm:items-center sm:justify-between dark:border-zinc-800">
          <p className="text-sm">
            <span className="mr-2 inline-flex items-center rounded-full bg-blue-50 px-2 py-0.5 text-xs font-medium text-blue-800 dark:bg-blue-700/20 dark:text-blue-300">
              On
            </span>
            Forwarding new mail to <strong className="break-all">{forwardTo}</strong>
          </p>
          <div className="flex gap-2">
            {!editing && !pending ? (
              <button type="button" onClick={() => setEditing(true)} disabled={busy} className={secondaryButton}>
                Change address
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => void turnOff(`Stop forwarding to ${forwardTo}?`)}
              disabled={busy}
              className={`${secondaryButton} text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40`}
            >
              Turn off
            </button>
          </div>
        </div>
      ) : null}

      {pending ? (
        <form onSubmit={verify} className="motion-fade-in mt-4 max-w-md space-y-3">
          <p className="text-sm">
            Enter the 6-digit code we sent to <strong className="break-all">{pending}</strong>.
            {forwardTo ? " Forwarding to your current address continues until you confirm." : ""}
          </p>
          <div className="flex gap-2">
            <label htmlFor="forward-code" className="sr-only">
              Confirmation code
            </label>
            <input
              id="forward-code"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              value={code}
              onChange={(event) => setCode(event.target.value.replace(/\D/g, ""))}
              placeholder="123456"
              autoFocus
              className={`${inputClass} max-w-[10rem] text-center font-mono tracking-[0.3em]`}
            />
            <button type="submit" disabled={busy || code.length !== 6} className={primaryButton}>
              {busy ? "Checking..." : "Confirm"}
            </button>
          </div>
          <p className="text-xs text-zinc-500">
            Didn&apos;t get it? Check spam, or{" "}
            <button type="button" onClick={() => void sendCode(pending)} disabled={busy} className="font-medium text-blue-800 underline underline-offset-2 disabled:opacity-50 dark:text-blue-400">
              send a new code
            </button>{" "}
            ·{" "}
            <button
              type="button"
              onClick={() => (forwardTo ? (setPending(null), setEditing(true)) : void turnOff(null))}
              disabled={busy}
              className="font-medium text-blue-800 underline underline-offset-2 disabled:opacity-50 dark:text-blue-400"
            >
              use a different address
            </button>
          </p>
        </form>
      ) : null}

      {showAddressForm ? (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void sendCode(address);
          }}
          className="motion-fade-in mt-4 max-w-md space-y-2"
        >
          <label htmlFor="forward-address" className="block text-sm font-medium">
            {forwardTo ? "New forwarding address" : "Forward to"}
          </label>
          <div className="flex gap-2">
            <input
              id="forward-address"
              type="email"
              value={address}
              onChange={(event) => setAddress(event.target.value)}
              placeholder="name@example.com"
              autoFocus
              className={inputClass}
              required
            />
            <button type="submit" disabled={busy || !address.trim()} className={`${primaryButton} shrink-0`}>
              {busy ? "Sending..." : "Send code"}
            </button>
          </div>
          <p className="text-xs text-zinc-500">
            We&apos;ll email a 6-digit code to confirm the address belongs to you.
          </p>
          {editing ? (
            <button type="button" onClick={() => setEditing(false)} disabled={busy} className="text-xs text-zinc-500 underline underline-offset-2">
              Cancel
            </button>
          ) : null}
        </form>
      ) : null}

      {message ? (
        <p
          role="status"
          className={`motion-fade-in mt-3 text-sm ${message.kind === "ok" ? "text-blue-800 dark:text-blue-400" : "text-red-600"}`}
        >
          {message.text}
        </p>
      ) : null}
    </section>
  );
}
