import { Suspense } from "react";
import { Logo } from "@/components/brand/logo";
import { LoginForm } from "./login-form";

export function LoginCard({
  title,
  description,
  endpoint,
  defaultRedirect,
  emailDomain,
  notice,
  captchaPurpose,
}: {
  title: string;
  description: string;
  endpoint: string;
  defaultRedirect: string;
  emailDomain?: string;
  /** Shown above the form, e.g. why the user was signed out. */
  notice?: string;
  captchaPurpose: "admin" | "staff";
}) {
  return (
    <main className="flex min-h-full flex-1 items-center justify-center p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-[max(1.5rem,env(safe-area-inset-top))]">
      <div className="w-full max-w-md rounded-2xl border border-zinc-200/80 bg-white/80 p-6 shadow-lg shadow-black/5 backdrop-blur-md sm:p-8 dark:border-zinc-700/60 dark:bg-zinc-900/80 dark:shadow-black/30">
        <Logo className="mx-auto mb-6 h-14 w-fit text-2xl" priority />
        <h1 className="mb-2 text-2xl font-semibold tracking-tight">{title}</h1>
        <p className="mb-6 text-sm text-zinc-500 dark:text-zinc-400">{description}</p>
        {notice ? (
          <p
            role="alert"
            className="mb-5 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:bg-amber-950/50 dark:text-amber-200"
          >
            {notice}
          </p>
        ) : null}
        <Suspense fallback={<div className="text-sm text-zinc-500">Loading...</div>}>
          <LoginForm endpoint={endpoint} defaultRedirect={defaultRedirect} emailDomain={emailDomain} captchaPurpose={captchaPurpose} />
        </Suspense>
      </div>
    </main>
  );
}
