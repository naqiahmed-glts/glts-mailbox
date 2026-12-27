"use client";

import { useCallback, useEffect, useState } from "react";
import { icons } from "@/components/ui/icons";
import { Pagination } from "@/components/ui/pagination";
import { iconButtonClass, Tooltip } from "@/components/ui/tooltip";

type Entry = {
  id: string;
  createdAt: string;
  action: string;
  target: string | null;
  ip: string | null;
  userAgent: string | null;
};

type Tone = "good" | "bad" | "neutral";

const ACTIONS: Record<string, { label: string; tone: Tone }> = {
  "admin.login": { label: "Admin signed in", tone: "neutral" },
  "admin.logout": { label: "Admin signed out", tone: "neutral" },
  "admin.login_failed": { label: "Failed admin sign-in", tone: "bad" },
  "admin.locked": { label: "Admin login locked", tone: "bad" },
  "account.created": { label: "Account created", tone: "good" },
  "account.deleted": { label: "Account deleted", tone: "bad" },
  "account.password_reset": { label: "Password reset", tone: "neutral" },
  "account.activated": { label: "Account activated", tone: "good" },
  "account.deactivated": { label: "Account deactivated", tone: "bad" },
  "forwarding.enabled": { label: "Forwarding turned on", tone: "bad" },
  "forwarding.disabled": { label: "Forwarding turned off", tone: "neutral" },
};

const DOT: Record<Tone, string> = {
  good: "bg-blue-500",
  bad: "bg-red-500",
  neutral: "bg-zinc-400 dark:bg-zinc-500",
};

/** "Chrome on macOS" from a user-agent string; good enough to spot an unfamiliar device. */
function describeBrowser(userAgent: string | null): string {
  if (!userAgent) return "Unknown browser";
  const browser = /Edg\//.test(userAgent)
    ? "Edge"
    : /OPR\//.test(userAgent)
      ? "Opera"
      : /Firefox\//.test(userAgent)
        ? "Firefox"
        : /Chrome\//.test(userAgent)
          ? "Chrome"
          : /Safari\//.test(userAgent)
            ? "Safari"
            : /curl\//i.test(userAgent)
              ? "curl"
              : "Unknown browser";
  const os = /iPhone|iPad/.test(userAgent)
    ? "iOS"
    : /Android/.test(userAgent)
      ? "Android"
      : /Mac OS X/.test(userAgent)
        ? "macOS"
        : /Windows/.test(userAgent)
          ? "Windows"
          : /Linux/.test(userAgent)
            ? "Linux"
            : "";
  return os ? `${browser} on ${os}` : browser;
}

function formatTime(value: string): string {
  return new Date(value).toLocaleString([], {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/** Read-only list of admin activity, newest first. Loads fresh each time it's opened. */
export function AuditLog() {
  const [entries, setEntries] = useState<Entry[]>([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [pageSize, setPageSize] = useState(10);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async (target: number) => {
    type Page = { entries: Entry[]; page: number; pageSize: number; total: number };
    async function fetchPage(number: number): Promise<Page | null> {
      const response = await fetch(`/api/admin/audit?page=${number}`);
      if (response.status === 401) {
        window.location.assign("/admin");
        return null;
      }
      if (!response.ok) throw new Error("Couldn't load the activity log");
      return (await response.json()) as Page;
    }

    setLoading(true);
    setError("");
    try {
      let data = await fetchPage(target);
      if (!data) return;
      // A page past the end falls back to the last page that has entries.
      const lastPage = Math.max(1, Math.ceil(data.total / data.pageSize));
      if (data.entries.length === 0 && target > lastPage) {
        data = await fetchPage(lastPage);
        if (!data) return;
      }
      setEntries(data.entries);
      setPage(data.page);
      setPageSize(data.pageSize);
      setTotal(data.total);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Couldn't load the activity log");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- load the newest page when opened
    void load(1);
  }, [load]);

  return (
    <section>
      <div className="mb-3 flex items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-semibold">Activity log</h1>
          <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
            Admin sign-ins, account changes and mail forwarding. Entries can&apos;t be edited or deleted.
          </p>
        </div>
        <Tooltip label="Refresh" align="end">
          <button
            type="button"
            onClick={() => void load(page)}
            disabled={loading}
            aria-label="Refresh activity log"
            className={iconButtonClass}
          >
            <span className={loading ? "animate-spin motion-reduce:animate-none" : ""}>{icons.refresh}</span>
          </button>
        </Tooltip>
      </div>

      {error ? <p className="mb-3 text-sm text-red-600">{error}</p> : null}

      {loading && entries.length === 0 ? (
        <p className="text-sm text-zinc-500">Loading activity...</p>
      ) : entries.length === 0 ? (
        <p className="rounded-xl border border-dashed border-zinc-300 p-6 text-center text-sm text-zinc-500 dark:border-zinc-700">
          No activity recorded yet.
        </p>
      ) : (
        <ul
          aria-busy={loading}
          className={`divide-y divide-zinc-200 overflow-hidden rounded-xl border border-zinc-200 bg-white transition-opacity dark:divide-zinc-800 dark:border-zinc-800 dark:bg-zinc-900 ${loading ? "opacity-60" : ""}`}
        >
          {entries.map((entry) => {
            const action = ACTIONS[entry.action] ?? { label: entry.action, tone: "neutral" as const };
            return (
              <li key={entry.id} className="flex items-start gap-3 px-4 py-3">
                <span aria-hidden="true" className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${DOT[action.tone]}`} />
                <div className="min-w-0 flex-1">
                  <p className="text-sm">
                    <span className="font-medium">{action.label}</span>
                    {entry.target ? (
                      <span className="text-zinc-500 dark:text-zinc-400"> · {entry.target}</span>
                    ) : null}
                  </p>
                  <p className="mt-0.5 truncate text-xs text-zinc-500" title={entry.userAgent ?? undefined}>
                    {entry.ip ?? "Unknown IP"} · {describeBrowser(entry.userAgent)}
                  </p>
                </div>
                <time
                  dateTime={entry.createdAt}
                  title={new Date(entry.createdAt).toLocaleString()}
                  className="shrink-0 text-xs text-zinc-500"
                >
                  {formatTime(entry.createdAt)}
                </time>
              </li>
            );
          })}
        </ul>
      )}

      <Pagination page={page} pageSize={pageSize} total={total} onPageChange={(next) => void load(next)} disabled={loading} />
    </section>
  );
}
