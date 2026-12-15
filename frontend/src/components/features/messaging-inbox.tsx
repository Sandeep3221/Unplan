"use client";

import { Modal } from "@/components/ui/modal";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  Archive,
  ArrowCounterClockwise,
  BellSlash,
  ChatCircleDots,
  Image as ImageIcon,
  MagnifyingGlass,
  NotePencil,
  WarningCircle,
  X,
} from "@phosphor-icons/react";
import { ConversationAvatar } from "@/components/features/conversation-avatar";
import { Button } from "@/components/ui/button";
import { formatChatRelativeTime } from "@/lib/date-time";
import {
  notifyMessagesUpdated,
  subscribeMessagesUpdated,
  subscribeRealtimeSignal,
  type SyncStatus,
} from "@/lib/realtime/client";
import {
  createDirectConversation,
  getInboxRealtime,
  listConversations,
} from "@/services/messaging";
import type { ConversationFilter, InboxConversationItem } from "@/types/messaging";

type LoadState = "loading" | "error" | "success";

const filterTabs: { id: ConversationFilter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "direct", label: "Direct" },
  { id: "experiences", label: "Experiences" },
  { id: "communities", label: "Clubs" },
  { id: "requests", label: "Requests" },
  { id: "archived", label: "Archived" },
];

function previewText(item: InboxConversationItem): string {
  const latest = item.latestMessage;
  if (!latest) {
    if (item.directRequestStatus === "PENDING") {
      return item.isRequestRecipient ? "Message request" : "Waiting for reply";
    }
    return item.subtitle || "No messages yet";
  }

  const prefix =
    item.type !== "DIRECT" && (latest.senderDisplayName || latest.senderUsername)
      ? `${latest.senderDisplayName || `@${latest.senderUsername}`}: `
      : "";

  if (latest.isDeleted) {
    return `${prefix}Message deleted`;
  }
  if (latest.type === "IMAGE" && !latest.content) {
    return `${prefix}Photo`;
  }
  return `${prefix}${latest.content ?? ""}`;
}

function SyncPill({ status }: { status: SyncStatus }) {
  const label =
    status === "live"
      ? "Live"
      : status === "reconnecting"
        ? "Syncing"
        : status === "connecting"
          ? "Connecting"
          : "Auto-refresh";

  const dotClass =
    status === "live"
      ? "bg-[var(--success)]"
      : status === "reconnecting" || status === "connecting"
        ? "bg-[var(--accent)]"
        : "bg-[var(--ink-muted)]";

  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--ink-secondary)]">
      <span className={`h-1.5 w-1.5 rounded-full ${dotClass}`} aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}

export function MessagingInbox({
  activeConversationId,
}: {
  activeConversationId?: string;
}) {
  const router = useRouter();
  const reduce = useReducedMotion();

  const [filter, setFilter] = useState<ConversationFilter>("all");
  const [searchInput, setSearchInput] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [page, setPage] = useState(1);

  const [items, setItems] = useState<InboxConversationItem[]>([]);
  const [pendingRequestCount, setPendingRequestCount] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loadState, setLoadState] = useState<LoadState>("loading");
  const [error, setError] = useState("");
  const [loadingMore, setLoadingMore] = useState(false);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>("connecting");

  // New DM sheet state
  const [composeOpen, setComposeOpen] = useState(false);
  const [recipientUsername, setRecipientUsername] = useState("");
  const [initialMessage, setInitialMessage] = useState("");
  const [composeBusy, setComposeBusy] = useState(false);
  const [composeError, setComposeError] = useState("");

  const [reloadTick, setReloadTick] = useState(0);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (searchInput.trim() !== searchQuery) {
        setLoadState("loading");
        setPage(1);
        setSearchQuery(searchInput.trim());
      }
    }, 240);
    return () => window.clearTimeout(timer);
  }, [searchInput, searchQuery]);

  useEffect(() => {
    let active = true;
    listConversations(filter, searchQuery, 1)
      .then((res) => {
        if (!active) return;
        setItems(res.items);
        setPendingRequestCount(res.pendingRequestCount);
        setHasMore(res.pagination.hasMore);
        setPage(1);
        setError("");
        setLoadState("success");
      })
      .catch((err) => {
        if (!active) return;
        setItems([]);
        setError(err instanceof Error ? err.message : "Could not load conversations.");
        setLoadState("error");
      });
    return () => {
      active = false;
    };
  }, [filter, searchQuery, reloadTick]);

  const refreshInbox = useCallback(async () => {
    const res = await listConversations(filter, searchQuery, 1);
    setItems(res.items);
    setPendingRequestCount(res.pendingRequestCount);
    setHasMore(res.pagination.hasMore);
    setPage(1);
    setError("");
    setLoadState("success");
  }, [filter, searchQuery]);

  useEffect(() => {
    const unsubLocal = subscribeMessagesUpdated(() => {
      void refreshInbox().catch(() => {});
    });
    const unsubRt = subscribeRealtimeSignal({
      fetchDescriptor: getInboxRealtime,
      onSignal: refreshInbox,
      onStatusChange: setSyncStatus,
      fallbackIntervalMs: 12_000,
    });
    return () => {
      unsubLocal();
      unsubRt();
    };
  }, [refreshInbox]);

  async function handleLoadMore() {
    if (loadingMore || !hasMore) return;
    setLoadingMore(true);
    try {
      const nextPage = page + 1;
      const res = await listConversations(filter, searchQuery, nextPage);
      setItems((prev) => {
        const seen = new Set(prev.map((p) => p.id));
        return [...prev, ...res.items.filter((item) => !seen.has(item.id))];
      });
      setPendingRequestCount(res.pendingRequestCount);
      setHasMore(res.pagination.hasMore);
      setPage(nextPage);
    } catch {
      // Keep current list intact on pagination error
    } finally {
      setLoadingMore(false);
    }
  }

  async function handleStartCompose(event: React.FormEvent) {
    event.preventDefault();
    if (composeBusy) return;
    const cleanUsername = recipientUsername.trim().replace(/^@+/, "").toLowerCase();
    if (!cleanUsername) {
      setComposeError("Enter a member username.");
      return;
    }

    setComposeBusy(true);
    setComposeError("");
    try {
      const conv = await createDirectConversation({
        recipientUsername: cleanUsername,
        initialMessage: initialMessage.trim() || null,
        clientMutationId: crypto.randomUUID(),
      });
      setComposeOpen(false);
      setRecipientUsername("");
      setInitialMessage("");
      notifyMessagesUpdated();
      router.push(`/messages/${conv.id}`);
    } catch (err) {
      setComposeError(err instanceof Error ? err.message : "Could not start conversation.");
    } finally {
      setComposeBusy(false);
    }
  }

  return (
    <div className="flex h-full min-h-0 min-w-0 flex-col bg-[var(--canvas)] md:bg-[var(--surface)]">
      {/* Header */}
      <div className="flex shrink-0 items-center justify-between gap-2 px-4 py-2">
        <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
          <h1 className="text-xl font-bold tracking-tight text-[var(--ink)]">
            Messages
          </h1>
          <SyncPill status={syncStatus} />
        </div>
        <button
          type="button"
          onClick={() => {
            setComposeError("");
            setComposeOpen(true);
          }}
          aria-label="New message"
          className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-lg bg-[var(--surface-subtle)] px-3 text-sm font-semibold text-[var(--ink)] transition-colors hover:bg-[var(--surface-tint)] active:scale-[0.98]"
        >
          <NotePencil className="h-4 w-4 text-[var(--accent)]" weight="regular" aria-hidden="true" />
          <span>New</span>
        </button>
      </div>

      {/* Search + Filter Strip */}
      <div className="grid min-w-0 shrink-0 gap-1 border-b border-[var(--border)] px-4 pb-1">
        <div className="relative">
          <MagnifyingGlass
            className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--ink-muted)]"
            weight="regular"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Find a chat"
            aria-label="Search conversations"
            className="min-h-11 w-full min-w-0 rounded-xl border border-[var(--border-control)] bg-[var(--surface)] pl-10 pr-11 text-base md:text-sm text-[var(--ink)] placeholder:text-[var(--ink-muted)] focus:border-[var(--accent)] focus:outline-none md:bg-[var(--canvas)]"
          />
          {searchInput && (
            <button
              type="button"
              aria-label="Clear search"
              onClick={() => setSearchInput("")}
              className="absolute right-0 top-1/2 grid size-11 -translate-y-1/2 place-items-center rounded-lg text-[var(--ink-muted)] hover:text-[var(--ink)]"
            >
              <X className="h-3.5 w-3.5" weight="bold" aria-hidden="true" />
            </button>
          )}
        </div>

        <div
          role="tablist"
          aria-label="Filter conversations"
          className="no-scrollbar -mx-4 flex snap-x scroll-px-4 gap-1 overflow-x-auto px-4 py-1"
        >
          {filterTabs.map((tab) => {
            const active = filter === tab.id;
            const showBadge = tab.id === "requests" && pendingRequestCount > 0;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  if (filter !== tab.id) {
                    setLoadState("loading");
                    setError("");
                    setFilter(tab.id);
                    setPage(1);
                  }
                }}
                className={`inline-flex min-h-11 shrink-0 snap-start items-center gap-1.5 rounded-lg px-2.5 text-xs focus-visible:outline-offset-[-2px] font-semibold transition-colors ${
                  active
                    ? "bg-[var(--ink)] text-[var(--canvas)]"
                    : "bg-[var(--surface-subtle)] text-[var(--ink-secondary)] hover:text-[var(--ink)]"
                }`}
              >
                <span>{tab.label}</span>
                {showBadge && (
                  <span
                    className={`inline-flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[10px] font-bold ${
                      active
                        ? "bg-[var(--accent)] text-[var(--accent-ink)]"
                        : "bg-[var(--accent-soft)] text-[var(--accent)]"
                    }`}
                  >
                    {pendingRequestCount}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Conversation List */}
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        {loadState === "loading" && (
          <div className="divide-y divide-[var(--border)] px-4 sm:px-5" role="status" aria-label="Loading conversations">
            {[1, 2, 3, 4].map((row) => (
              <div key={row} className="flex items-center gap-3 py-3.5">
                <div className="h-11 w-11 shrink-0 animate-pulse rounded-full bg-[var(--surface-subtle)]" />
                <div className="grid min-w-0 flex-1 gap-2">
                  <div className="h-4 w-36 animate-pulse rounded bg-[var(--surface-tint)]" />
                  <div className="h-3.5 w-52 max-w-full animate-pulse rounded bg-[var(--surface-subtle)]" />
                </div>
              </div>
            ))}
          </div>
        )}

        {loadState === "error" && (
          <div className="p-4 sm:p-5">
            <div
              role="alert"
              className="flex flex-col items-start gap-3 rounded-2xl border border-[var(--danger)]/25 bg-[var(--danger-soft)] p-4"
            >
              <div className="flex items-start gap-2.5 text-sm text-[var(--danger)]">
                <WarningCircle className="mt-0.5 h-5 w-5 shrink-0" weight="fill" aria-hidden="true" />
                <span>{error}</span>
              </div>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => {
                  setLoadState("loading");
                  setError("");
                  setReloadTick((n) => n + 1);
                }}
              >
                <ArrowCounterClockwise className="h-3.5 w-3.5" weight="bold" aria-hidden="true" />
                <span>Retry</span>
              </Button>
            </div>
          </div>
        )}

        {loadState === "success" && items.length === 0 && (
          <div className="flex flex-col items-start px-4 py-6 text-left">
            <div className="flex items-center text-[var(--ink-muted)]">
              {filter === "archived" ? (
                <Archive className="h-6 w-6" weight="regular" aria-hidden="true" />
              ) : (
                <ChatCircleDots className="h-6 w-6" weight="regular" aria-hidden="true" />
              )}
            </div>
            <h2 className="mt-3 text-base font-bold text-[var(--ink)]">
              {searchQuery
                ? "No matching conversations"
                : filter === "requests"
                  ? "No message requests"
                  : filter === "archived"
                    ? "No archived conversations"
                    : "No conversations yet"}
            </h2>
            <p className="mt-1 max-w-xs text-xs leading-relaxed text-[var(--ink-muted)]">
              {searchQuery
                ? "Try searching another name or clear your search filter."
                : filter === "requests"
                  ? "Direct message requests from new people appear here."
                  : filter === "archived"
                    ? "Conversations you archive stay accessible here anytime."
                    : "Join an experience, open a club chat, or message someone directly from their profile."}
            </p>
            {!searchQuery && filter === "all" && (
              <div className="mt-4">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setComposeError("");
                    setComposeOpen(true);
                  }}
                >
                  Start a direct message
                </Button>
              </div>
            )}
          </div>
        )}

        {loadState === "success" && items.length > 0 && (
          <div className="divide-y divide-[var(--border)]">
            {items.map((item) => {
              const active = activeConversationId === item.id;
              const isRequest =
                item.type === "DIRECT" &&
                item.directRequestStatus === "PENDING" &&
                item.isRequestRecipient;
              const hasUnread = item.unreadCount > 0;
              const timeLabel = formatChatRelativeTime(
                item.latestMessage?.createdAt ?? item.lastActivityAt
              );

              return (
                <Link
                  key={item.id}
                  href={`/messages/${item.id}`}
                  aria-current={active ? "page" : undefined}
                  className={`flex min-h-[68px] items-center gap-3 px-4 py-2.5 transition-colors sm:px-5 ${
                    active
                      ? "bg-[var(--surface-tint)]"
                      : "hover:bg-[var(--surface-subtle)]"
                  }`}
                >
                  <ConversationAvatar
                    type={item.type}
                    title={item.title}
                    avatarUrl={item.avatarUrl}
                    isPrivateContext={item.isPrivateContext}
                  />

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <p
                        className={`min-w-0 truncate text-sm ${
                          hasUnread || isRequest
                            ? "font-bold text-[var(--ink)]"
                            : "font-semibold text-[var(--ink)]"
                        }`}
                      >
                        {item.title}
                      </p>
                      <span
                        className={`shrink-0 text-[11px] ${
                          hasUnread
                            ? "font-bold text-[var(--accent)]"
                            : "font-medium text-[var(--ink-muted)]"
                        }`}
                      >
                        {timeLabel}
                      </span>
                    </div>

                    <div className="mt-0.5 flex items-center justify-between gap-2">
                      <p
                        className={`flex min-w-0 items-center gap-1 truncate text-xs ${
                          hasUnread
                            ? "font-semibold text-[var(--ink-secondary)]"
                            : "text-[var(--ink-muted)]"
                        }`}
                      >
                        {item.latestMessage?.type === "IMAGE" && !item.latestMessage.isDeleted && (
                          <ImageIcon className="h-3.5 w-3.5 shrink-0" weight="regular" aria-hidden="true" />
                        )}
                        <span className="truncate">{previewText(item)}</span>
                      </p>

                      <div className="flex shrink-0 items-center gap-1.5">
                        {item.muted && (
                          <BellSlash
                            className="h-3.5 w-3.5 text-[var(--ink-muted)]"
                            weight="regular"
                            aria-label="Muted"
                          />
                        )}
                        {isRequest && (
                          <span className="rounded-full bg-[var(--accent-soft)] px-2 py-0.5 text-[10px] font-bold text-[var(--accent)]">
                            Request
                          </span>
                        )}
                        {hasUnread && (
                          <span className="inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-[var(--accent)] px-1.5 text-[11px] font-bold text-[var(--accent-ink)]">
                            {item.unreadCount > 99 ? "99+" : item.unreadCount}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                </Link>
              );
            })}

            {hasMore && (
              <div className="flex justify-center py-4">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  busy={loadingMore}
                  onClick={handleLoadMore}
                >
                  {loadingMore ? "Loading..." : "Load more"}
                </Button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* New Direct Message Sheet */}
      <AnimatePresence>
        {composeOpen && (
          <Modal
            onDismiss={() => !composeBusy && setComposeOpen(false)}
            aria-labelledby="compose-dm-title"
            className="flex items-end justify-center sm:items-center sm:p-4"
          >
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: reduce ? 0 : 0.16 }}
              onClick={() => !composeBusy && setComposeOpen(false)}
              className="fixed inset-0 bg-black/50 backdrop-blur-[2px]"
            />
            <motion.form
              onSubmit={handleStartCompose}
              initial={reduce ? { opacity: 1 } : { y: 32, opacity: 0.9 }}
              animate={{ y: 0, opacity: 1 }}
              exit={reduce ? { opacity: 0 } : { y: 32, opacity: 0 }}
              className="relative max-h-[90dvh] overflow-y-auto overscroll-contain w-full max-w-md rounded-t-2xl border border-[var(--border)] bg-[var(--surface)] p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:rounded-3xl sm:p-6"
            >
              <div className="mb-4 flex items-center justify-between">
                <div>
                  <h2 id="compose-dm-title" className="text-lg font-bold text-[var(--ink)]">
                    New direct message
                  </h2>
                  <p className="text-xs text-[var(--ink-muted)]">
                    Enter a member username to send a message request.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={composeBusy}
                  onClick={() => setComposeOpen(false)}
                  aria-label="Close"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-[var(--surface-subtle)]"
                >
                  <X className="h-4 w-4" weight="bold" aria-hidden="true" />
                </button>
              </div>

              <div className="grid gap-3">
                <div className="grid gap-1.5">
                  <label
                    htmlFor="dm-recipient-username"
                    className="text-xs font-semibold text-[var(--ink-secondary)]"
                  >
                    Username
                  </label>
                  <input
                    id="dm-recipient-username"
                    type="text"
                    required
                    value={recipientUsername}
                    onChange={(e) => setRecipientUsername(e.target.value)}
                    placeholder="e.g. aarav_darjeeling"
                    className="h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--canvas)] px-3.5 text-sm text-[var(--ink)] placeholder:text-[var(--ink-muted)] focus:border-[var(--accent)] focus:outline-none"
                  />
                </div>

                <div className="grid gap-1.5">
                  <label
                    htmlFor="dm-intro-note"
                    className="text-xs font-semibold text-[var(--ink-secondary)]"
                  >
                    Introduction note (optional)
                  </label>
                  <textarea
                    id="dm-intro-note"
                    rows={3}
                    maxLength={500}
                    value={initialMessage}
                    onChange={(e) => setInitialMessage(e.target.value)}
                    placeholder="Say hello or mention an upcoming activity..."
                    className="w-full rounded-xl border border-[var(--border)] bg-[var(--canvas)] px-3.5 py-2.5 text-sm text-[var(--ink)] placeholder:text-[var(--ink-muted)] focus:border-[var(--accent)] focus:outline-none"
                  />
                  <p className="text-right text-[11px] text-[var(--ink-muted)]">
                    {initialMessage.length}/500
                  </p>
                </div>
              </div>

              {composeError && (
                <p role="alert" className="mt-2 text-xs font-medium text-[var(--danger)]">
                  {composeError}
                </p>
              )}

              <div className="mt-4 flex justify-end gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  size="md"
                  disabled={composeBusy}
                  onClick={() => setComposeOpen(false)}
                >
                  Cancel
                </Button>
                <Button type="submit" variant="primary" size="md" busy={composeBusy}>
                  {composeBusy ? "Opening..." : "Open chat"}
                </Button>
              </div>
            </motion.form>
          </Modal>
        )}
      </AnimatePresence>
    </div>
  );
}
