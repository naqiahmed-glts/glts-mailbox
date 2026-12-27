"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ActionToolbar, TrashToolbar } from "@/components/inbox/action-toolbar";
import { ComposeModal } from "@/components/inbox/compose-modal";
import { EmailView } from "@/components/inbox/email-view";
import { useInboxKeyboard } from "@/components/inbox/keyboard-shortcuts";
import {
  ReplyComposer,
  type ComposerMode,
} from "@/components/inbox/reply-composer";
import { ThreadList } from "@/components/inbox/thread-list";
import { UndoToast, type UndoState } from "@/components/inbox/undo-toast";
import type {
  Draft,
  Email,
  EmailAction,
  InboxView,
  Settings,
  ThreadSummary,
} from "@/lib/types";

async function fetchThreads(
  search: string,
  view: InboxView,
): Promise<ThreadSummary[]> {
  // Drafts aren't emails; they come from fetchDrafts.
  if (view === "drafts") return [];
  const params = new URLSearchParams();
  if (search) params.set("q", search);
  if (view !== "inbox") params.set("view", view);
  const query = params.toString();
  const response = await fetch(`/api/emails${query ? `?${query}` : ""}`);
  const data = (await response.json()) as { threads: ThreadSummary[] };
  return data.threads;
}

async function fetchDrafts(): Promise<Draft[] | null> {
  const response = await fetch("/api/drafts");
  if (!response.ok) return null;
  const data = (await response.json()) as { drafts: Draft[] };
  return data.drafts;
}

/** The open compose window. `key` remounts it when switching messages. */
type ComposeState = { key: number; draftId: string; draft: Draft | null };

async function fetchSettings(): Promise<Settings> {
  const response = await fetch("/api/settings");
  const data = (await response.json()) as { settings: Settings };
  return data.settings;
}

async function fetchEmail(
  id: string,
): Promise<{ email: Email; thread: Email[] } | null> {
  const response = await fetch(`/api/emails/${id}`);
  if (!response.ok) return null;
  return (await response.json()) as { email: Email; thread: Email[] };
}

async function postAction(threadIds: string[], action: EmailAction) {
  await fetch("/api/emails/actions", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ threadIds, action }),
  });
}

const UNDO_LABELS: Partial<Record<EmailAction, string>> = {
  archive: "Conversation archived",
  trash: "Conversation moved to trash",
  unarchive: "Moved to inbox",
  restore: "Conversation restored",
  untrash: "Conversation restored",
};

export function InboxApp() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const threadParam = searchParams.get("thread");

  const [threads, setThreads] = useState<ThreadSummary[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(threadParam);
  const [focusedId, setFocusedId] = useState<string | null>(threadParam);
  const [email, setEmail] = useState<Email | null>(null);
  const [thread, setThread] = useState<Email[]>([]);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [query, setQuery] = useState("");
  const [view, setView] = useState<InboxView>("inbox");
  const [loadingThreads, setLoadingThreads] = useState(true);
  const [loadingEmail, setLoadingEmail] = useState(false);
  const [refreshingEmail, setRefreshingEmail] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [compose, setCompose] = useState<ComposeState | null>(null);
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [composerMode, setComposerMode] = useState<ComposerMode | null>(null);
  const [mobileDetail, setMobileDetail] = useState(Boolean(threadParam));
  const [undo, setUndo] = useState<UndoState | null>(null);

  const threadCache = useRef(new Map<string, { email: Email; thread: Email[] }>());
  const searchRef = useRef<HTMLInputElement>(null);
  const undoTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const initialLoadDone = useRef(false);
  const selectedIdRef = useRef(selectedId);
  selectedIdRef.current = selectedId;

  const selectedThread = useMemo(
    () => threads.find((item) => item.id === selectedId) ?? null,
    [threads, selectedId],
  );

  const syncUrl = useCallback(
    (id: string | null) => {
      const params = new URLSearchParams(searchParams.toString());
      if (id) params.set("thread", id);
      else params.delete("thread");
      const next = params.toString();
      router.replace(next ? `/?${next}` : "/", { scroll: false });
    },
    [router, searchParams],
  );

  const composeOpen = compose !== null;

  const refreshDrafts = useCallback(async () => {
    const next = await fetchDrafts();
    if (next) setDrafts(next);
  }, []);

  const openCompose = useCallback(() => {
    // Keep a window that's already open (it may be minimized with unsent text).
    setCompose((current) => current ?? { key: Date.now(), draftId: crypto.randomUUID(), draft: null });
  }, []);

  const openDraft = useCallback((draft: Draft) => {
    // Switching away from another open message saves it first (on unmount).
    setCompose((current) =>
      current?.draftId === draft.id ? current : { key: Date.now(), draftId: draft.id, draft },
    );
  }, []);

  const deleteDraftFromList = useCallback(
    async (draft: Draft) => {
      if (!window.confirm("Discard this draft?")) return;
      if (compose?.draftId === draft.id) setCompose(null);
      setDrafts((current) => current.filter((item) => item.id !== draft.id));
      await fetch(`/api/drafts/${draft.id}`, { method: "DELETE" });
      void refreshDrafts();
    },
    [compose, refreshDrafts],
  );

  const refreshThreads = useCallback(
    async (search = query, nextView = view, silent = false) => {
      if (!silent) setLoadingThreads(true);
      const nextThreads = await fetchThreads(search, nextView);
      setThreads(nextThreads);
      setLoadingThreads(false);
      return nextThreads;
    },
    [query, view],
  );

  const openEmail = useCallback(async (id: string, options?: { optimisticRead?: boolean }) => {
    const cached = threadCache.current.get(id);
    if (cached) {
      setEmail(cached.email);
      setThread(cached.thread);
      setLoadingEmail(false);
    } else {
      setLoadingEmail(true);
      setRefreshingEmail(true);
    }

    if (options?.optimisticRead !== false) {
      setThreads((current) =>
        current.map((item) =>
          item.id === id ? { ...item, isRead: true, unreadCount: 0 } : item,
        ),
      );
    }

    const data = await fetchEmail(id);
    if (data) {
      threadCache.current.set(id, data);
      for (const message of data.thread) {
        threadCache.current.set(message.id, {
          email: message,
          thread: data.thread,
        });
      }
      setEmail(data.email);
      setThread(data.thread);

      if (options?.optimisticRead !== false) {
        void fetch(`/api/emails/${id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ isRead: true }),
        });
      }
    }
    setLoadingEmail(false);
    setRefreshingEmail(false);
  }, []);

  const handleSelect = useCallback(
    (id: string) => {
      setSelectedId(id);
      setFocusedId(id);
      setMobileDetail(true);
      setComposerMode(null);
      syncUrl(id);
      void openEmail(id);
    },
    [openEmail, syncUrl],
  );

  const clearSelection = useCallback(() => {
    setSelectedId(null);
    setEmail(null);
    setThread([]);
    setMobileDetail(false);
    setComposerMode(null);
    syncUrl(null);
  }, [syncUrl]);

  const showUndo = useCallback((state: UndoState) => {
    if (undoTimer.current) clearTimeout(undoTimer.current);
    setUndo(state);
    undoTimer.current = setTimeout(() => setUndo(null), 5000);
  }, []);

  const runThreadAction = useCallback(
    async (
      threadSummary: ThreadSummary,
      action: EmailAction,
      options?: { undoAction?: EmailAction; advance?: boolean },
    ) => {
      const threadId = threadSummary.threadId;
      const emailId = threadSummary.id;

      // Optimistic list update
      if (action === "archive" || action === "trash") {
        setThreads((current) => current.filter((item) => item.threadId !== threadId));
      } else if (action === "star") {
        setThreads((current) =>
          current.map((item) =>
            item.threadId === threadId ? { ...item, isStarred: true } : item,
          ),
        );
      } else if (action === "unstar") {
        setThreads((current) =>
          view === "starred"
            ? current.filter((item) => item.threadId !== threadId)
            : current.map((item) =>
                item.threadId === threadId ? { ...item, isStarred: false } : item,
              ),
        );
      } else if (action === "unarchive" || action === "restore" || action === "untrash") {
        setThreads((current) => current.filter((item) => item.threadId !== threadId));
      } else if (action === "unread") {
        setThreads((current) =>
          current.map((item) =>
            item.threadId === threadId
              ? { ...item, isRead: false, unreadCount: Math.max(1, item.unreadCount) }
              : item,
          ),
        );
      } else if (action === "read") {
        setThreads((current) =>
          current.map((item) =>
            item.threadId === threadId
              ? { ...item, isRead: true, unreadCount: 0 }
              : item,
          ),
        );
      }

      const shouldAdvance =
        options?.advance &&
        (action === "archive" || action === "trash" || action === "unread");

      if (shouldAdvance) {
        const index = threads.findIndex((item) => item.id === emailId);
        const next =
          threads[index + 1] ?? threads[index - 1] ?? null;
        if (next && next.id !== emailId) {
          handleSelect(next.id);
        } else {
          clearSelection();
        }
      }

      await postAction([threadId], action);
      // Which messages a conversation shows depends on what is in Trash.
      if (action === "trash" || action === "untrash") threadCache.current.clear();

      if (options?.undoAction || action === "untrash") {
        showUndo({
          label: UNDO_LABELS[action] ?? "Action completed",
          threadIds: [threadId],
          undoAction: options?.undoAction,
        });
      }
    },
    [clearSelection, handleSelect, showUndo, threads, view],
  );

  useEffect(() => {
    if (initialLoadDone.current) return;
    initialLoadDone.current = true;

    void (async () => {
      const [nextThreads, nextSettings, nextDrafts] = await Promise.all([
        fetchThreads("", "inbox"),
        fetchSettings(),
        fetchDrafts(),
      ]);
      setThreads(nextThreads);
      setSettings(nextSettings);
      if (nextDrafts) setDrafts(nextDrafts);
      setLoadingThreads(false);

      const initialId = threadParam;
      if (initialId) {
        setSelectedId(initialId);
        setFocusedId(initialId);
        setMobileDetail(true);
        void openEmail(initialId);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!initialLoadDone.current) return;

    const timeout = setTimeout(() => {
      void refreshThreads(query, view);
    }, 250);

    return () => clearTimeout(timeout);
  }, [query, view, refreshThreads]);

  // Background poll
  useEffect(() => {
    async function silentRefresh() {
      // Drafts can change from another tab or device.
      if (view === "drafts") void refreshDrafts();
      const nextThreads = await fetchThreads(query, view);
      setThreads(nextThreads);
      const current = selectedIdRef.current;
      if (current) {
        const stillPresent = nextThreads.some((item) => item.id === current);
        if (stillPresent) {
          const data = await fetchEmail(current);
          if (data) {
            threadCache.current.set(current, data);
            setEmail(data.email);
            setThread(data.thread);
          }
        }
      }
    }

    const interval = setInterval(() => {
      if (document.visibilityState === "visible") {
        void silentRefresh();
      }
    }, 30_000);

    function onVisibility() {
      if (document.visibilityState === "visible") {
        void silentRefresh();
      }
    }

    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [query, view, refreshDrafts]);

  async function handleSync() {
    setSyncing(true);
    await fetch("/api/sync", { method: "POST" });
    await refreshThreads();
    if (selectedId) {
      threadCache.current.delete(selectedId);
      await openEmail(selectedId, { optimisticRead: false });
    }
    setSyncing(false);
  }

  function handleSent() {
    threadCache.current.clear();
    void refreshThreads();
    if (selectedId) {
      void openEmail(selectedId, { optimisticRead: false });
    }
  }

  function handleStarToggle(threadSummary: ThreadSummary) {
    void runThreadAction(
      threadSummary,
      threadSummary.isStarred ? "unstar" : "star",
    );
  }

  // In Trash, restoring is the only action; the usual shortcuts do nothing there.
  const inTrash = view === "trash";

  function handleRestore() {
    if (!selectedThread) return;
    void runThreadAction(selectedThread, "untrash");
    clearSelection();
  }

  function handleArchive() {
    if (!selectedThread || inTrash) return;
    const action = selectedThread.isArchived ? "unarchive" : "archive";
    void runThreadAction(selectedThread, action, {
      undoAction: selectedThread.isArchived ? "archive" : "unarchive",
      advance: !selectedThread.isArchived,
    });
  }

  function handleTrash() {
    if (!selectedThread || inTrash) return;
    void runThreadAction(selectedThread, "trash", {
      undoAction: "restore",
      advance: true,
    });
  }

  function handleMarkUnread() {
    if (!selectedThread || inTrash) return;
    void runThreadAction(selectedThread, "unread", { advance: true });
  }

  function handleStar() {
    if (!selectedThread || inTrash) return;
    handleStarToggle(selectedThread);
  }

  async function handleUndo() {
    if (!undo?.undoAction) return;
    await postAction(undo.threadIds, undo.undoAction);
    threadCache.current.clear();
    setUndo(null);
    if (undoTimer.current) clearTimeout(undoTimer.current);
    await refreshThreads();
  }

  const moveFocus = useCallback(
    (delta: number) => {
      if (threads.length === 0) return;
      const currentIndex = threads.findIndex(
        (item) => item.id === (focusedId ?? selectedId),
      );
      const nextIndex =
        currentIndex < 0
          ? delta > 0
            ? 0
            : threads.length - 1
          : Math.min(threads.length - 1, Math.max(0, currentIndex + delta));
      const next = threads[nextIndex];
      if (next) {
        setFocusedId(next.id);
        if (selectedId) {
          handleSelect(next.id);
        }
      }
    },
    [focusedId, handleSelect, selectedId, threads],
  );

  const keyboardHandlers = useMemo(
    () => ({
      onNext: () => moveFocus(1),
      onPrev: () => moveFocus(-1),
      onOpen: () => {
        const id = focusedId ?? selectedId ?? threads[0]?.id;
        if (id) handleSelect(id);
      },
      onArchive: () => handleArchive(),
      onTrash: () => handleTrash(),
      onUnread: () => handleMarkUnread(),
      onStar: () => handleStar(),
      onReply: () => {
        if (selectedId && !inTrash) setComposerMode("reply");
      },
      onReplyAll: () => {
        if (selectedId && !inTrash) setComposerMode("reply-all");
      },
      onCompose: () => openCompose(),
      onSearch: () => searchRef.current?.focus(),
      onEscape: () => {
        if (composerMode) {
          setComposerMode(null);
          return;
        }
        // Compose window owns Escape (minimize / restore)
        if (composeOpen) return;
        if (mobileDetail) {
          clearSelection();
        }
      },
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      clearSelection,
      composeOpen,
      composerMode,
      focusedId,
      handleSelect,
      inTrash,
      mobileDetail,
      moveFocus,
      selectedId,
      selectedThread,
      threads,
    ],
  );

  useInboxKeyboard(keyboardHandlers);

  const latestEmail = thread[thread.length - 1] ?? email;

  return (
    <>
      <div className="flex h-full min-h-0 w-full flex-1 flex-col overflow-hidden lg:flex-row">
        <div
          className={`flex h-full min-h-0 w-full flex-col lg:w-96 lg:shrink-0 ${
            mobileDetail ? "hidden lg:flex" : "flex"
          }`}
        >
          <ThreadList
            threads={threads}
            selectedId={selectedId}
            focusedId={focusedId}
            query={query}
            view={view}
            loading={loadingThreads}
            syncing={syncing}
            searchRef={searchRef}
            onSelect={handleSelect}
            onQueryChange={setQuery}
            onViewChange={(next) => {
              setView(next);
              setThreads([]);
              clearSelection();
              if (next === "drafts") void refreshDrafts();
            }}
            onCompose={openCompose}
            drafts={drafts}
            onOpenDraft={openDraft}
            onDeleteDraft={(draft) => void deleteDraftFromList(draft)}
            onStarToggle={handleStarToggle}
            onSync={() => void handleSync()}
          />
        </div>

        <div
          className={`flex h-full min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-white dark:bg-zinc-950 ${
            mobileDetail ? "flex" : "hidden lg:flex"
          }`}
        >
          {selectedThread && inTrash ? (
            <TrashToolbar onRestore={handleRestore} onBack={() => clearSelection()} />
          ) : selectedThread ? (
            <ActionToolbar
              isStarred={selectedThread.isStarred}
              isArchived={selectedThread.isArchived || view === "archived"}
              onArchive={handleArchive}
              onTrash={handleTrash}
              onStar={handleStar}
              onMarkUnread={handleMarkUnread}
              onReply={() => setComposerMode("reply")}
              onReplyAll={() => setComposerMode("reply-all")}
              onForward={() => setComposerMode("forward")}
              onBack={() => clearSelection()}
            />
          ) : null}

          <EmailView
            email={email}
            thread={thread}
            loading={loadingEmail}
            refreshing={refreshingEmail}
            currentUserEmail={settings?.fromEmail}
          />

          <ReplyComposer
            emailId={selectedId}
            latestEmail={latestEmail}
            mode={composerMode}
            signatureHtml={settings?.signatureHtml ?? ""}
            onSent={handleSent}
            onClose={() => setComposerMode(null)}
          />
        </div>
      </div>

      {compose ? (
        <ComposeModal
          key={compose.key}
          draft={compose.draft}
          draftId={compose.draftId}
          signatureHtml={settings?.signatureHtml ?? ""}
          onClose={() => setCompose(null)}
          onSent={handleSent}
          onDraftsChange={refreshDrafts}
        />
      ) : null}

      <UndoToast
        state={undo}
        onUndo={() => void handleUndo()}
        onDismiss={() => setUndo(null)}
      />
    </>
  );
}
