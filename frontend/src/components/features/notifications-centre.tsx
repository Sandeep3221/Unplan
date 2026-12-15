"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowCounterClockwise,
  Bell,
  BellRinging,
  CalendarBlank,
  ChatCircleDots,
  Check,
  Checks,
  Clock,
  GearSix,
  Heart,
  ShieldCheck,
  Trash,
  UserCheck,
  UsersThree,
  WarningCircle,
} from "@phosphor-icons/react";
import { Button, buttonClasses } from "@/components/ui/button";
import { formatChatDayLabel, formatChatRelativeTime } from "@/lib/date-time";
import {
  notifyNotificationsUpdated,
  subscribeNotificationsUpdated,
  subscribeRealtimeSignal,
  type SyncStatus,
} from "@/lib/realtime/client";
import {
  deleteNotification,
  getNotificationsRealtime,
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from "@/services/notifications";
import type { NotificationCategory, NotificationItem } from "@/types/notifications";

type LoadState = "loading" | "error" | "success";

const categoryFilters: { id: "ALL" | NotificationCategory; label: string }[] = [
  { id: "ALL", label: "All categories" },
  { id: "PARTICIPATION", label: "Participation" },
  { id: "EXPERIENCES", label: "Experiences" },
  { id: "COMMUNITIES", label: "Clubs" },
  { id: "SOCIAL", label: "Social" },
  { id: "MESSAGING", label: "Messages" },
  { id: "REMINDERS", label: "Reminders" },
  { id: "ACCOUNT", label: "Account" },
];

export function NotificationTypeIcon({ category }: { category: NotificationCategory }) {
  switch (category) {
    case "EXPERIENCES":
      return <CalendarBlank className="h-4 w-4 text-[var(--accent)]" weight="regular" aria-hidden="true" />;
    case "PARTICIPATION":
      return <UserCheck className="h-4 w-4 text-[var(--accent)]" weight="regular" aria-hidden="true" />;
    case "COMMUNITIES":
      return <UsersThree className="h-4 w-4 text-[var(--accent)]" weight="regular" aria-hidden="true" />;
    case "SOCIAL":
      return <Heart className="h-4 w-4 text-[var(--accent)]" weight="regular" aria-hidden="true" />;
    case "MESSAGING":
      return <ChatCircleDots className="h-4 w-4 text-[var(--accent)]" weight="regular" aria-hidden="true" />;
    case "REMINDERS":
      return <Clock className="h-4 w-4 text-[var(--accent)]" weight="regular" aria-hidden="true" />;
    case "ACCOUNT":
      return <ShieldCheck className="h-4 w-4 text-[var(--accent)]" weight="regular" aria-hidden="true" />;
  }
}

function groupLabelForDate(isoString: string): "Today" | "Yesterday" | "Earlier" {
  const label = formatChatDayLabel(isoString);
  if (label === "Today") return "Today";
  if (label === "Yesterday") return "Yesterday";
  return "Earlier";
}

function isSafeInternalRoute(href: string | null): href is string {
  return Boolean(href && href.startsWith("/") && !href.startsWith("//"));
}

export function NotificationsCentre() {
  const router = useRouter();

  const [filter, setFilter] = useState<"all" | "unread">("all");
  const [category, setCategory] = useState<"ALL" | NotificationCategory>("ALL");
  const [loadState, setLoadState] = useState<LoadState>("loading");
  const [error, setError] = useState("");
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [markingAll, setMarkingAll] = useState(false);
  const [actionFeedback, setActionFeedback] = useState("");
  const [syncStatus, setSyncStatus] = useState<SyncStatus>("connecting");
  const [reloadTick, setReloadTick] = useState(0);

  const selectedCategory = category === "ALL" ? undefined : category;

  useEffect(() => {
    let active = true;
    listNotifications({ filter, category: selectedCategory, limit: 25 })
      .then((res) => {
        if (!active) return;
        setItems(res.items);
        setNextCursor(res.nextCursor);
        setHasMore(res.hasMore);
        setError("");
        setLoadState("success");
      })
      .catch((err) => {
        if (!active) return;
        setItems([]);
        setError(err instanceof Error ? err.message : "Could not load notifications.");
        setLoadState("error");
      });
    return () => {
      active = false;
    };
  }, [filter, selectedCategory, reloadTick]);

  const refreshTop = useCallback(async () => {
    const res = await listNotifications({ filter, category: selectedCategory, limit: 25 });
    setItems((prev) => {
      if (prev.length <= 25) {
        setNextCursor(res.nextCursor);
        setHasMore(res.hasMore);
        return res.items;
      }
      const incomingIds = new Set(res.items.map((i) => i.id));
      const older = prev.slice(25).filter((i) => !incomingIds.has(i.id));
      return [...res.items, ...older];
    });
    setError("");
    setLoadState("success");
  }, [filter, selectedCategory]);

  useEffect(() => {
    const unsubLocal = subscribeNotificationsUpdated(() => {
      void refreshTop().catch(() => {});
    });
    const unsubRt = subscribeRealtimeSignal({
      fetchDescriptor: getNotificationsRealtime,
      onSignal: refreshTop,
      onStatusChange: setSyncStatus,
      fallbackIntervalMs: 15_000,
    });
    return () => {
      unsubLocal();
      unsubRt();
    };
  }, [refreshTop]);

  async function handleLoadMore() {
    if (loadingMore || !hasMore || !nextCursor) return;
    setLoadingMore(true);
    try {
      const res = await listNotifications({
        filter,
        category: selectedCategory,
        beforeCursor: nextCursor,
        limit: 25,
      });
      setItems((prev) => {
        const seen = new Set(prev.map((p) => p.id));
        return [...prev, ...res.items.filter((i) => !seen.has(i.id))];
      });
      setNextCursor(res.nextCursor);
      setHasMore(res.hasMore);
    } catch {
      // Preserve loaded items
    } finally {
      setLoadingMore(false);
    }
  }

  async function handleMarkRead(item: NotificationItem, navigate = false) {
    setActionFeedback("");

    if (!item.readAt) {
      const optimisticReadAt = new Date().toISOString();
      setItems((prev) => {
        if (filter === "unread") {
          return prev.filter((n) => n.id !== item.id);
        }
        return prev.map((n) => (n.id === item.id ? { ...n, readAt: optimisticReadAt } : n));
      });
      try {
        await markNotificationRead(item.id);
        notifyNotificationsUpdated();
      } catch (err) {
        setItems((prev) => {
          const exists = prev.some((n) => n.id === item.id);
          if (!exists && filter === "unread") {
            return [item, ...prev].sort(
              (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
            );
          }
          return prev.map((n) => (n.id === item.id ? { ...n, readAt: null } : n));
        });
        setActionFeedback(
          err instanceof Error ? err.message : "Could not update notification status."
        );
      }
    }

    if (navigate) {
      if (item.isResourceAccessible && isSafeInternalRoute(item.targetHref)) {
        router.push(item.targetHref);
      } else {
        setActionFeedback("This item is no longer available or access was removed.");
      }
    }
  }

  async function handleMarkAllRead() {
    if (markingAll) return;
    setMarkingAll(true);
    setActionFeedback("");
    const cutoff = items[0]?.createdAt ?? new Date().toISOString();
    const prevSnapshot = items;
    const nowIso = new Date().toISOString();

    setItems((prev) =>
      filter === "unread"
        ? []
        : prev.map((n) => (n.readAt ? n : { ...n, readAt: nowIso }))
    );

    try {
      await markAllNotificationsRead(cutoff);
      notifyNotificationsUpdated();
    } catch (err) {
      setItems(prevSnapshot);
      setActionFeedback(err instanceof Error ? err.message : "Could not mark all as read.");
    } finally {
      setMarkingAll(false);
    }
  }

  async function handleDelete(item: NotificationItem) {
    setActionFeedback("");
    const prevSnapshot = items;
    setItems((prev) => prev.filter((n) => n.id !== item.id));
    try {
      await deleteNotification(item.id);
      notifyNotificationsUpdated();
    } catch (err) {
      setItems(prevSnapshot);
      setActionFeedback(err instanceof Error ? err.message : "Could not remove notification.");
    }
  }

  const grouped = useMemo(() => {
    const groups: Record<"Today" | "Yesterday" | "Earlier", NotificationItem[]> = {
      Today: [],
      Yesterday: [],
      Earlier: [],
    };
    for (const item of items) {
      groups[groupLabelForDate(item.createdAt)].push(item);
    }
    return (["Today", "Yesterday", "Earlier"] as const)
      .map((label) => ({ label, entries: groups[label] }))
      .filter((g) => g.entries.length > 0);
  }, [items]);

  const hasUnreadVisible = items.some((i) => !i.readAt);

  return (
    <div className="mx-auto max-w-3xl grid gap-5">
      {/* Compact Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <h1 className="text-2xl font-extrabold tracking-[-0.03em] text-[var(--ink)] sm:text-3xl">
            Notifications
          </h1>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--surface-subtle)] px-2.5 py-1 text-[11px] font-semibold text-[var(--ink-secondary)]">
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                syncStatus === "live"
                  ? "bg-[var(--success)]"
                  : syncStatus === "reconnecting" || syncStatus === "connecting"
                    ? "bg-[var(--accent)]"
                    : "bg-[var(--ink-muted)]"
              }`}
              aria-hidden="true"
            />
            <span>{syncStatus === "live" ? "Live" : "Auto-sync"}</span>
          </span>
        </div>

        <div className="flex items-center gap-2">
          {hasUnreadVisible && (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              busy={markingAll}
              onClick={() => void handleMarkAllRead()}
            >
              <Checks className="h-4 w-4" weight="bold" aria-hidden="true" />
              <span>Mark all read</span>
            </Button>
          )}
          <Link
            href="/notifications/settings"
            className={buttonClasses({ variant: "secondary", size: "sm" })}
          >
            <GearSix className="h-4 w-4" weight="regular" aria-hidden="true" />
            <span>Settings</span>
          </Link>
        </div>
      </div>

      {/* Filters */}
      <div className="grid gap-3 border-b border-[var(--border)] pb-4">
        <div className="flex items-center gap-2" role="tablist" aria-label="Read state filter">
          {(
            [
              { id: "all", label: "All" },
              { id: "unread", label: "Unread" },
            ] as const
          ).map((t) => {
            const active = filter === t.id;
            return (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  if (filter !== t.id) {
                    setLoadState("loading");
                    setError("");
                    setFilter(t.id);
                  }
                }}
                className={`h-9 rounded-full px-4 text-xs font-semibold transition-colors ${
                  active
                    ? "bg-[var(--ink)] text-[var(--canvas)]"
                    : "bg-[var(--surface-subtle)] text-[var(--ink-secondary)] hover:text-[var(--ink)]"
                }`}
              >
                {t.label}
              </button>
            );
          })}
        </div>

        <div
          role="tablist"
          aria-label="Notification category filter"
          className="no-scrollbar -mx-4 flex gap-1.5 overflow-x-auto px-4 sm:mx-0 sm:px-0"
        >
          {categoryFilters.map((c) => {
            const active = category === c.id;
            return (
              <button
                key={c.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  if (category !== c.id) {
                    setLoadState("loading");
                    setError("");
                    setCategory(c.id);
                  }
                }}
                className={`h-8 shrink-0 rounded-full px-3 text-xs font-semibold transition-colors ${
                  active
                    ? "bg-[var(--accent-soft)] text-[var(--accent)]"
                    : "bg-[var(--surface-subtle)] text-[var(--ink-muted)] hover:text-[var(--ink)]"
                }`}
              >
                {c.label}
              </button>
            );
          })}
        </div>
      </div>

      {actionFeedback && (
        <div
          role="status"
          className="rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] px-4 py-2.5 text-xs font-medium text-[var(--ink-secondary)]"
        >
          {actionFeedback}
        </div>
      )}

      {/* Loading */}
      {loadState === "loading" && (
        <div className="divide-y divide-[var(--border)]" role="status" aria-label="Loading notifications">
          {[1, 2, 3, 4].map((row) => (
            <div key={row} className="flex items-start gap-3 py-4">
              <div className="h-10 w-10 shrink-0 animate-pulse rounded-full bg-[var(--surface-subtle)]" />
              <div className="grid flex-1 gap-2">
                <div className="h-4 w-52 animate-pulse rounded bg-[var(--surface-tint)]" />
                <div className="h-3.5 w-72 max-w-full animate-pulse rounded bg-[var(--surface-subtle)]" />
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Error */}
      {loadState === "error" && (
        <div
          role="alert"
          className="flex flex-col items-start justify-between gap-4 rounded-2xl border border-[var(--danger)]/25 bg-[var(--danger-soft)] p-5 sm:flex-row sm:items-center"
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
      )}

      {/* Empty */}
      {loadState === "success" && items.length === 0 && (
        <div className="flex flex-col items-center py-14 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--surface-subtle)] text-[var(--ink-muted)]">
            {filter === "unread" ? (
              <BellRinging className="h-6 w-6" weight="regular" aria-hidden="true" />
            ) : (
              <Bell className="h-6 w-6" weight="regular" aria-hidden="true" />
            )}
          </div>
          <h2 className="mt-3 text-base font-bold text-[var(--ink)]">
            {filter === "unread" ? "You are all caught up" : "No notifications yet"}
          </h2>
          <p className="mt-1 max-w-xs text-xs leading-relaxed text-[var(--ink-muted)]">
            {filter === "unread"
              ? "Unread alerts for your experiences, clubs, and messages appear here."
              : "Updates about plans you host or join, local clubs, and reminders will show up here."}
          </p>
        </div>
      )}

      {/* Grouped Feed */}
      {loadState === "success" && items.length > 0 && (
        <div className="grid gap-6">
          {grouped.map((group) => (
            <section key={group.label} className="grid gap-2">
              <h2 className="text-xs font-bold uppercase tracking-wider text-[var(--ink-muted)]">
                {group.label}
              </h2>
              <div className="divide-y divide-[var(--border)] border-t border-[var(--border)]">
                {group.entries.map((item) => {
                  const unread = !item.readAt;
                  return (
                    <article
                      key={item.id}
                      className={`flex items-start justify-between gap-3 px-2 py-3.5 transition-colors sm:px-3 ${
                        unread ? "bg-[var(--accent-soft)]/40" : ""
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => void handleMarkRead(item, true)}
                        className="flex min-w-0 flex-1 items-start gap-3 text-left focus-visible:outline-2"
                      >
                        <div className="relative mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full bg-[var(--surface-tint)]">
                          {item.actor?.profileImageUrl ? (
                            <Image
                              unoptimized
                              referrerPolicy="no-referrer"
                              src={item.actor.profileImageUrl}
                              alt=""
                              fill
                              className="object-cover"
                            />
                          ) : (
                            <NotificationTypeIcon category={item.category} />
                          )}
                        </div>

                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            {unread && (
                              <span
                                className="h-2 w-2 shrink-0 rounded-full bg-[var(--accent)]"
                                aria-label="Unread"
                              />
                            )}
                            <p
                              className={`truncate text-sm ${
                                unread
                                  ? "font-bold text-[var(--ink)]"
                                  : "font-semibold text-[var(--ink)]"
                              }`}
                            >
                              {item.title}
                            </p>
                          </div>
                          <p className="mt-0.5 line-clamp-2 text-xs leading-relaxed text-[var(--ink-secondary)]">
                            {item.body}
                          </p>
                          <p className="mt-1 text-[11px] text-[var(--ink-muted)]">
                            {formatChatRelativeTime(item.updatedAt)}
                          </p>
                        </div>
                      </button>

                      <div className="flex shrink-0 items-center gap-1 pt-0.5">
                        {unread && (
                          <button
                            type="button"
                            aria-label="Mark as read"
                            onClick={() => void handleMarkRead(item, false)}
                            className="inline-flex h-9 w-9 items-center justify-center rounded-full text-[var(--ink-muted)] transition-colors hover:bg-[var(--surface-subtle)] hover:text-[var(--ink)]"
                          >
                            <Check className="h-4 w-4" weight="bold" aria-hidden="true" />
                          </button>
                        )}
                        <button
                          type="button"
                          aria-label="Remove notification"
                          onClick={() => void handleDelete(item)}
                          className="inline-flex h-9 w-9 items-center justify-center rounded-full text-[var(--ink-muted)] transition-colors hover:bg-[var(--danger-soft)] hover:text-[var(--danger)]"
                        >
                          <Trash className="h-4 w-4" weight="regular" aria-hidden="true" />
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>
          ))}

          {hasMore && (
            <div className="flex justify-center pt-2">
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
  );
}
