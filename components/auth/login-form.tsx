"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { FormEvent, useEffect, useRef, useState } from "react";
import { type CaptchaAnswer, ShapeCaptcha } from "./shape-captcha";

type LoginFormProps = {
  /** API route that validates the credentials and sets the session cookie. */
  endpoint: string;
  /** Where to go after signing in when there's no `?from=` path. */
  defaultRedirect: string;
  /** When set (e.g. "geekbridge.co"), users type only the part before "@". */
  emailDomain?: string;
  /** Which login the shape check is for; the server checks it matches. */
  captchaPurpose: "admin" | "staff";
};

const inputClass =
  "w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm max-sm:text-base focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:outline-none dark:border-zinc-700 dark:bg-zinc-900";

export function LoginForm({ endpoint, defaultRedirect, emailDomain, captchaPurpose }: LoginFormProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  // The shape check pops up after "Sign in"; tapping the right shape signs in.
  const [checkOpen, setCheckOpen] = useState(false);
  const [checkError, setCheckError] = useState("");
  const [captchaKey, setCaptchaKey] = useState(0);
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!checkOpen) return;
    dialogRef.current?.querySelector<HTMLElement>("[role=radio]:not([disabled]), button")?.focus();
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setCheckOpen(false);
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [checkOpen]);

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError("");
    setCheckError("");
    setCheckOpen(true);
  }

  async function signIn(captcha: CaptchaAnswer) {
    setLoading(true);
    setCheckError("");

    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      // A full address typed into the username box is used as-is.
      body: JSON.stringify({
        email: emailDomain && !email.includes("@") ? `${email.trim()}@${emailDomain}` : email,
        password,
        captcha,
      }),
    });

    if (!response.ok) {
      const data = (await response.json().catch(() => ({}))) as { error?: string; captchaFailed?: boolean };
      setLoading(false);
      // Each puzzle works once, so any failed attempt needs a new one.
      setCaptchaKey((key) => key + 1);
      if (data.captchaFailed) {
        // Wrong shape: stay in the check with a fresh puzzle.
        setCheckError(data.error ?? "Not quite. Try this one.");
      } else {
        setCheckOpen(false);
        setError(data.error ?? "Invalid email or password");
      }
      return;
    }

    const from = searchParams.get("from");
    // Only follow same-site paths so the login page can't redirect off-site.
    router.push(from && from.startsWith("/") && !from.startsWith("//") ? from : defaultRedirect);
    router.refresh();
  }

  return (
    <form onSubmit={handleSubmit} className="motion-slide-up flex w-full max-w-sm flex-col gap-4">
      <div>
        <label htmlFor="email" className="mb-1 block text-sm font-medium">
          {emailDomain ? "Username" : "Email"}
        </label>
        {emailDomain ? (
          <div className="flex items-stretch">
            <input
              id="email"
              type="text"
              autoComplete="username"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              className={`${inputClass} min-w-0 rounded-r-none`}
              placeholder="Enter your username"
              aria-describedby="email-domain"
              required
            />
            <span
              id="email-domain"
              className="inline-flex shrink-0 items-center rounded-r-lg border border-l-0 border-zinc-300 bg-zinc-50 px-3 text-sm text-zinc-500 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-400"
            >
              @{emailDomain}
            </span>
          </div>
        ) : (
          <input
            id="email"
            type="email"
            autoComplete="username"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            className={inputClass}
            placeholder="Enter your ID"
            required
          />
        )}
      </div>
      <div>
        <label htmlFor="password" className="mb-1 block text-sm font-medium">
          Password
        </label>
        <input
          id="password"
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          className={inputClass}
          placeholder="Enter password"
          required
        />
      </div>
      {error ? <p className="motion-fade-in text-sm text-red-600">{error}</p> : null}
      <button
        type="submit"
        disabled={loading}
        className="motion-press inline-flex min-h-10 items-center justify-center rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-zinc-950 transition hover:bg-blue-700 active:scale-[0.97] disabled:opacity-50"
      >
        {loading ? "Signing in..." : "Sign in"}
      </button>

      {checkOpen ? (
        <div
          className="motion-fade-in fixed inset-0 z-50 flex items-end justify-center bg-zinc-950/40 p-4 backdrop-blur-[2px] sm:items-center"
          onPointerDown={(event) => {
            if (event.target === event.currentTarget && !loading) setCheckOpen(false);
          }}
        >
          <div
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="human-check-title"
            className="motion-modal-in w-full max-w-[22rem] rounded-2xl border border-zinc-200 bg-white p-4 shadow-2xl shadow-black/20 dark:border-zinc-700 dark:bg-zinc-900"
          >
            <div className="mb-3 flex items-start justify-between gap-2">
              <div>
                <p id="human-check-title" className="text-sm font-semibold">
                  One quick check
                </p>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">Tap the shape that matches.</p>
              </div>
              <button
                type="button"
                onClick={() => setCheckOpen(false)}
                disabled={loading}
                aria-label="Close"
                className="rounded-full px-2 py-0.5 text-lg leading-none text-zinc-400 transition hover:bg-zinc-100 hover:text-zinc-700 disabled:opacity-40 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
              >
                ×
              </button>
            </div>
            <ShapeCaptcha
              purpose={captchaPurpose}
              refreshKey={captchaKey}
              disabled={loading}
              onSelect={(answer) => void signIn(answer)}
            />
            <p role="status" className={`mt-2 min-h-5 text-xs ${checkError ? "text-red-600" : "text-zinc-500"}`}>
              {loading ? "Signing in..." : checkError}
            </p>
          </div>
        </div>
      ) : null}
    </form>
  );
}
