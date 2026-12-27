import Link from "next/link";
import { redirect } from "next/navigation";
import { Logo } from "@/components/brand/logo";
import { AccountMenu } from "@/components/inbox/account-menu";
import { icons } from "@/components/ui/icons";
import { iconButtonClass, Tooltip } from "@/components/ui/tooltip";
import { getCurrentAccount } from "@/lib/session";

export default async function InboxLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // The proxy only checks the cookie signature; this also rejects deleted or deactivated accounts.
  const account = await getCurrentAccount();
  if (!account) redirect("/login");

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-transparent">
      <header className="flex shrink-0 items-center justify-between border-b border-zinc-200 bg-white px-3 py-2.5 pt-[max(0.625rem,env(safe-area-inset-top))] sm:px-4 dark:border-zinc-800 dark:bg-zinc-950">
        <Link
          href="/"
          aria-label="GeekBridge Mail home"
          className="min-h-10 inline-flex items-center"
        >
          <Logo className="h-9 text-lg" priority />
        </Link>
        <nav className="flex items-center gap-1">
          <Tooltip label="Settings">
            <Link href="/settings" aria-label="Settings" className={iconButtonClass}>
              {icons.settings}
            </Link>
          </Tooltip>
          <AccountMenu email={account.email} name={account.fromName} />
        </nav>
      </header>
      <div className="flex min-h-0 flex-1 overflow-hidden">{children}</div>
    </div>
  );
}
