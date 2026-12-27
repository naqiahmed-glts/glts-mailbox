"use client";

import { useRouter } from "next/navigation";
import { FormEvent, useCallback, useEffect, useState } from "react";
import { Logo } from "@/components/brand/logo";
import { CopyButton } from "@/components/ui/copy-button";
import { icons } from "@/components/ui/icons";
import { Pagination } from "@/components/ui/pagination";
import { AdminMenu } from "./admin-menu";
import { AuditLog } from "./audit-log";

type Account = {
  id: string;
  email: string;
  fromName: string;
  isActive: boolean;
  forwardTo: string | null;
  createdAt: string;
  updatedAt: string;
};

const inputClass =
  "w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm max-sm:text-base focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:outline-none dark:border-zinc-700 dark:bg-zinc-900";
const primaryButtonClass =
  "motion-press inline-flex min-h-10 items-center justify-center rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-zinc-950 transition hover:bg-blue-700 active:scale-[0.97] disabled:opacity-50";
const secondaryButtonClass =
  "motion-press inline-flex min-h-9 items-center justify-center rounded-md border border-zinc-300 px-3 py-1.5 text-sm transition hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-700 dark:hover:bg-zinc-800";

function generatePassword(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(14));
  return Array.from(bytes, (byte) => alphabet[byte % alphabet.length]).join("");
}

/**
 * fetch for admin APIs. A 401 means this browser's admin session ended (e.g. the
 * admin signed in elsewhere), so reload /admin to show the login page and why.
 */
async function adminFetch(input: string, init?: RequestInit): Promise<Response> {
  const response = await fetch(input, init);
  if (response.status === 401) window.location.assign("/admin");
  return response;
}

async function readError(response: Response, fallback: string): Promise<string> {
  try {
    const data = (await response.json()) as { error?: string };
    return data.error ?? fallback;
  } catch {
    return fallback;
  }
}

const ACCOUNTS_PAGE_SIZE = 10;

type StatusFilter = "all" | "active" | "inactive";
const STATUS_FILTERS: { id: StatusFilter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "active", label: "Active" },
  { id: "inactive", label: "Deactivated" },
];

export function AdminPanel() {
  const router = useRouter();
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [domain, setDomain] = useState("");
  const [loading, setLoading] = useState(true);
  const [accountsPage, setAccountsPage] = useState(1);
  const [notice, setNotice] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  // "logs" shows the activity log; mirrored in the URL (#logs) so refresh and Back work.
  const [view, setView] = useState<"accounts" | "logs">("accounts");

  useEffect(() => {
    const sync = () => setView(window.location.hash === "#logs" ? "logs" : "accounts");
    // Read the initial view from the URL, then follow Back/Forward.
    sync();
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, []);

  function openView(next: "accounts" | "logs") {
    if (next === "logs") window.location.hash = "logs";
    else history.pushState(null, "", window.location.pathname);
    setView(next);
    setNotice(null);
  }

  const notify = setNotice;

  const [showCreate, setShowCreate] = useState(false);
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");

  const search = query.trim().toLowerCase();
  const filteredAccounts = accounts.filter(
    (account) =>
      (statusFilter === "all" || account.isActive === (statusFilter === "active")) &&
      (!search || account.email.includes(search) || account.fromName.toLowerCase().includes(search)),
  );
  const statusCounts: Record<StatusFilter, number> = {
    all: accounts.length,
    active: accounts.filter((account) => account.isActive).length,
    inactive: accounts.filter((account) => !account.isActive).length,
  };

  // Deleting the last account on a page moves back a page instead of showing an empty one.
  const accountPageCount = Math.max(1, Math.ceil(filteredAccounts.length / ACCOUNTS_PAGE_SIZE));
  const currentAccountsPage = Math.min(accountsPage, accountPageCount);
  const visibleAccounts = filteredAccounts.slice(
    (currentAccountsPage - 1) * ACCOUNTS_PAGE_SIZE,
    currentAccountsPage * ACCOUNTS_PAGE_SIZE,
  );

  const load = useCallback(async () => {
    const response = await adminFetch("/api/admin/accounts");
    if (response.status === 401) {
      router.refresh();
      return;
    }
    const data = (await response.json()) as {
      accounts: Account[];
      domain: string;
    };
    setAccounts(data.accounts);
    setDomain(data.domain);
    setLoading(false);
  }, [router]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial data load
    void load();
  }, [load]);

  async function handleLogout() {
    await fetch("/api/admin/logout", { method: "POST" });
    router.refresh();
  }

  return (
    <div className="flex min-h-dvh flex-1 flex-col">
      <header className="flex shrink-0 items-center justify-between border-b border-zinc-200 bg-white px-3 py-2.5 pt-[max(0.625rem,env(safe-area-inset-top))] sm:px-4 dark:border-zinc-800 dark:bg-zinc-950">
        <div className="flex items-center gap-3">
          <Logo className="h-9 text-lg" priority />
          <span className="rounded-md bg-blue-50 px-2 py-0.5 text-xs font-semibold text-blue-800 dark:bg-blue-700/20 dark:text-blue-400">
            Admin
          </span>
        </div>
        <AdminMenu
          items={[
            { label: "Activity log", icon: icons.activity, onSelect: () => openView("logs") },
            { label: "Sign out", icon: icons.logout, onSelect: () => void handleLogout(), danger: true },
          ]}
        />
      </header>

      {view === "logs" ? (
        <main className="mx-auto w-full max-w-4xl flex-1 p-4 pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:p-6">
          <button
            type="button"
            onClick={() => openView("accounts")}
            className="motion-press mb-4 inline-flex min-h-9 items-center gap-1.5 rounded-md px-2 py-1.5 text-sm text-zinc-600 transition hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-900 dark:hover:text-zinc-100"
          >
            {icons.back}
            Email accounts
          </button>
          <AuditLog />
        </main>
      ) : (

      <main className="mx-auto w-full max-w-4xl flex-1 space-y-8 p-4 pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h1 className="text-2xl font-semibold">Email accounts</h1>
            <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
              Create mailboxes for your team. Each person signs in at <code>/login</code> and only sees their own mail.
            </p>
          </div>
          {!showCreate ? (
            <button
              type="button"
              onClick={() => setShowCreate(true)}
              className={`${primaryButtonClass} shrink-0 gap-1.5 self-start`}
            >
              <span aria-hidden="true" className="text-lg leading-none">+</span>
              Create email
            </button>
          ) : null}
        </div>

        {notice ? (
          <p
            role="status"
            className={`motion-fade-in rounded-lg px-3 py-2 text-sm ${
              notice.kind === "ok"
                ? "bg-blue-50 text-blue-800 dark:bg-blue-700/20 dark:text-blue-300"
                : "bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-300"
            }`}
          >
            {notice.text}
          </p>
        ) : null}

        {showCreate ? (
          <CreateAccountForm
            domain={domain}
            onCreated={(account) => {
              const next = [...accounts, account].sort((a, b) => a.email.localeCompare(b.email));
              setAccounts(next);
              // Clear filters and jump to the page where the new account appears.
              setQuery("");
              setStatusFilter("all");
              setAccountsPage(Math.floor(next.indexOf(account) / ACCOUNTS_PAGE_SIZE) + 1);
              setShowCreate(false);
              notify({ kind: "ok", text: `Created ${account.email}` });
            }}
            onCancel={() => setShowCreate(false)}
            onError={(text) => notify({ kind: "error", text })}
          />
        ) : null}

        <section>
          <h2 className="mb-3 text-lg font-semibold">
            All accounts{loading ? "" : ` (${accounts.length})`}
          </h2>
          {loading ? (
            <p className="text-sm text-zinc-500">Loading accounts...</p>
          ) : accounts.length === 0 ? (
            <p className="rounded-xl border border-dashed border-zinc-300 p-6 text-center text-sm text-zinc-500 dark:border-zinc-700">
              No accounts yet. Use <strong>Create email</strong> to add the first one.
            </p>
          ) : (
            <>
            <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-center">
              <div className="relative min-w-0 flex-1">
                <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-zinc-400">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" className="h-4 w-4">
                    <circle cx="11" cy="11" r="7" />
                    <path d="m20 20-3.5-3.5" />
                  </svg>
                </span>
                <input
                  type="search"
                  value={query}
                  onChange={(event) => {
                    setQuery(event.target.value);
                    setAccountsPage(1);
                  }}
                  placeholder="Search by email or name"
                  aria-label="Search accounts"
                  className={`${inputClass} pl-9`}
                />
              </div>
              <div role="group" aria-label="Filter by status" className="flex shrink-0 gap-1 rounded-lg bg-zinc-100 p-0.5 dark:bg-zinc-900">
                {STATUS_FILTERS.map((option) => (
                  <button
                    key={option.id}
                    type="button"
                    onClick={() => {
                      setStatusFilter(option.id);
                      setAccountsPage(1);
                    }}
                    aria-pressed={statusFilter === option.id}
                    className={`motion-press min-h-9 rounded-md px-3 text-sm transition ${
                      statusFilter === option.id
                        ? "bg-white font-medium text-zinc-900 shadow-sm dark:bg-zinc-800 dark:text-zinc-100"
                        : "text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
                    }`}
                  >
                    {option.label} <span className="text-zinc-400">{statusCounts[option.id]}</span>
                  </button>
                ))}
              </div>
            </div>
            {filteredAccounts.length === 0 ? (
              <div className="rounded-xl border border-dashed border-zinc-300 p-6 text-center text-sm text-zinc-500 dark:border-zinc-700">
                No accounts match your search.{" "}
                <button
                  type="button"
                  onClick={() => {
                    setQuery("");
                    setStatusFilter("all");
                    setAccountsPage(1);
                  }}
                  className="font-medium text-blue-800 underline underline-offset-2 dark:text-blue-400"
                >
                  Clear filters
                </button>
              </div>
            ) : (
            <ul className="divide-y divide-zinc-200 overflow-hidden rounded-xl border border-zinc-200 bg-white dark:divide-zinc-800 dark:border-zinc-800 dark:bg-zinc-900">
              {visibleAccounts.map((account) => (
                <AccountRow
                  key={account.id}
                  account={account}
                  onChanged={(updated) =>
                    setAccounts((current) => current.map((item) => (item.id === updated.id ? updated : item)))
                  }
                  onDeleted={(id) => setAccounts((current) => current.filter((item) => item.id !== id))}
                  onNotice={notify}
                />
              ))}
            </ul>
            )}
            </>
          )}
          <Pagination
            page={currentAccountsPage}
            pageSize={ACCOUNTS_PAGE_SIZE}
            total={filteredAccounts.length}
            onPageChange={setAccountsPage}
          />
        </section>
      </main>
      )}
    </div>
  );
}

function CreateAccountForm({
  domain,
  onCreated,
  onCancel,
  onError,
}: {
  domain: string;
  onCreated: (account: Account) => void;
  onCancel: () => void;
  onError: (message: string) => void;
}) {
  const [localPart, setLocalPart] = useState("");
  const [fromName, setFromName] = useState("");
  const [password, setPassword] = useState("");
  const [saving, setSaving] = useState(false);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    const response = await adminFetch("/api/admin/accounts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ localPart, fromName, password }),
    });
    setSaving(false);

    if (!response.ok) {
      onError(await readError(response, "Failed to create account"));
      return;
    }
    const data = (await response.json()) as { account: Account };
    onCreated(data.account);
    setLocalPart("");
    setFromName("");
    setPassword("");
  }

  return (
    <section className="rounded-xl border border-zinc-200 bg-white p-4 sm:p-5 dark:border-zinc-800 dark:bg-zinc-900">
      <h2 className="mb-4 text-lg font-semibold">Create email</h2>
      <form onSubmit={handleSubmit} className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <label htmlFor="new-local-part" className="mb-1 block text-sm font-medium">
            Email address
          </label>
          <div className="flex items-stretch">
            <input
              id="new-local-part"
              autoFocus
              value={localPart}
              onChange={(event) => setLocalPart(event.target.value)}
              placeholder="name"
              autoComplete="off"
              className={`${inputClass} rounded-r-none`}
              required
            />
            <span className="inline-flex items-center rounded-r-lg border border-l-0 border-zinc-300 bg-zinc-50 px-3 text-sm text-zinc-500 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-400">
              @{domain || "…"}
            </span>
          </div>
        </div>
        <div>
          <label htmlFor="new-from-name" className="mb-1 block text-sm font-medium">
            Display name
          </label>
          <input
            id="new-from-name"
            value={fromName}
            onChange={(event) => setFromName(event.target.value)}
            placeholder="Full name"
            autoComplete="off"
            className={inputClass}
          />
        </div>
        <div>
          <label htmlFor="new-password" className="mb-1 block text-sm font-medium">
            Password
          </label>
          <div className="flex gap-2">
            <input
              id="new-password"
              type="text"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="At least 8 characters"
              autoComplete="new-password"
              minLength={8}
              className={`${inputClass} font-mono`}
              required
            />
            <button type="button" onClick={() => setPassword(generatePassword())} className={secondaryButtonClass}>
              Generate
            </button>
          </div>
        </div>
        <div className="sm:col-span-2">
          <button type="submit" disabled={saving} className={primaryButtonClass}>
            {saving ? "Creating..." : "Create email"}
          </button>
          <button type="button" onClick={onCancel} disabled={saving} className={`${secondaryButtonClass} ml-2 min-h-10`}>
            Cancel
          </button>
        </div>
      </form>
    </section>
  );
}

function AccountRow({
  account,
  onChanged,
  onDeleted,
  onNotice,
}: {
  account: Account;
  onChanged: (account: Account) => void;
  onDeleted: (id: string) => void;
  onNotice: (notice: { kind: "ok" | "error"; text: string }) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [changingPassword, setChangingPassword] = useState(false);
  const [newPassword, setNewPassword] = useState("");

  async function patch(body: { password?: string; isActive?: boolean }, success: string) {
    setBusy(true);
    const response = await adminFetch(`/api/admin/accounts/${account.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    setBusy(false);
    if (!response.ok) {
      onNotice({ kind: "error", text: await readError(response, "Update failed") });
      return false;
    }
    const data = (await response.json()) as { account: Account };
    onChanged(data.account);
    onNotice({ kind: "ok", text: success });
    return true;
  }

  async function handlePasswordSubmit(event: FormEvent) {
    event.preventDefault();
    const ok = await patch(
      { password: newPassword },
      `Password changed for ${account.email}. They've been signed out everywhere.`,
    );
    if (ok) {
      setChangingPassword(false);
      setNewPassword("");
    }
  }

  async function handleDelete() {
    if (
      !window.confirm(
        `Delete ${account.email}?\n\nThey won't be able to sign in. Their stored emails are kept and come back if you re-create this address.`,
      )
    ) {
      return;
    }
    setBusy(true);
    const response = await adminFetch(`/api/admin/accounts/${account.id}`, { method: "DELETE" });
    setBusy(false);
    if (!response.ok) {
      onNotice({ kind: "error", text: await readError(response, "Delete failed") });
      return;
    }
    onDeleted(account.id);
    onNotice({ kind: "ok", text: `Deleted ${account.email}` });
  }

  return (
    <li className="p-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="flex min-w-0 items-center gap-0.5">
              <span className="truncate font-medium">{account.email}</span>
              <CopyButton value={account.email} label="Copy email" />
            </span>
            <span
              className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                account.isActive
                  ? "bg-blue-50 text-blue-800 dark:bg-blue-700/20 dark:text-blue-300"
                  : "bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400"
              }`}
            >
              {account.isActive ? "Active" : "Inactive"}
            </span>
          </div>
          <p className="mt-0.5 text-sm text-zinc-500 dark:text-zinc-400">
            {account.fromName || "No display name"} · Created{" "}
            {new Date(account.createdAt).toLocaleDateString()}
          </p>
          {account.forwardTo ? (
            <p className="mt-0.5 break-all text-xs text-amber-700 dark:text-amber-400" title="Set by the user in their Settings">
              ↪ Forwards new mail to {account.forwardTo}
            </p>
          ) : null}
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => setChangingPassword((open) => !open)}
            className={secondaryButtonClass}
          >
            Change password
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              void patch(
                { isActive: !account.isActive },
                account.isActive
                  ? `Deactivated ${account.email}. They've been signed out.`
                  : `Activated ${account.email}`,
              )
            }
            className={secondaryButtonClass}
          >
            {account.isActive ? "Deactivate" : "Activate"}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleDelete()}
            className={`${secondaryButtonClass} text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40`}
          >
            Delete
          </button>
        </div>
      </div>

      {changingPassword ? (
        <form onSubmit={handlePasswordSubmit} className="motion-fade-in mt-3 flex flex-col gap-2 sm:flex-row">
          <label htmlFor={`password-${account.id}`} className="sr-only">
            New password for {account.email}
          </label>
          <input
            id={`password-${account.id}`}
            type="text"
            value={newPassword}
            onChange={(event) => setNewPassword(event.target.value)}
            placeholder="New password (min 8 characters)"
            autoComplete="new-password"
            minLength={8}
            className={`${inputClass} font-mono sm:flex-1`}
            required
          />
          <div className="flex gap-2">
            <button type="button" onClick={() => setNewPassword(generatePassword())} className={secondaryButtonClass}>
              Generate
            </button>
            <button type="submit" disabled={busy} className={primaryButtonClass}>
              Save
            </button>
          </div>
        </form>
      ) : null}
    </li>
  );
}
