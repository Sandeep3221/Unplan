"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { motion } from "motion/react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { discoveryFreshMs, hasPrivateDiscoveryData, memberKey, memberListQuery, useMemberIdentity } from "@/hooks/member-queries";
import {
  Bell,
  CalendarBlank,
  CaretDown,
  ChatCircleDots,
  Compass,
  GearSix,
  PlusCircle,
  ShieldCheck,
  SignOut,
  SlidersHorizontal,
  User,
  UsersThree,
} from "@phosphor-icons/react";
import { resolveApiMediaUrl } from "@/lib/api";
import { NotificationTypeIcon } from "./notification-type-icon";
import { Brand } from "@/components/layout/brand";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { formatChatRelativeTime } from "@/lib/date-time";
import {
  notifyNotificationsUpdated,
} from "@/lib/realtime/client";
import { Z_INDEX } from "@/lib/z-index";
import { getUnreadCount } from "@/services/messaging";
import {
  getUnreadNotificationCount,
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from "@/services/notifications";
import type { NotificationItem, NotificationsPageResponse, UnreadNotificationsResponse } from "@/types/notifications";
import type { Profile } from "@/types/profile";

export const desktopNavItems = [
  { path: "discover", label: "Discover", icon: Compass },
  { path: "communities", label: "Communities", icon: UsersThree },
  { path: "host", label: "Host", icon: PlusCircle },
  { path: "my-activities", label: "My Activities", icon: CalendarBlank },
  { path: "profile", label: "Profile", icon: User },
] as const;

export const mobileNavItems = [
  { path: "discover", mobileLabel: "Discover", icon: Compass },
  { path: "communities", mobileLabel: "Clubs", icon: UsersThree },
  { path: "host", mobileLabel: "Host", icon: PlusCircle },
  {
    path: "my-activities",
    mobileLabel: "Activities",
    icon: CalendarBlank,
  },
  { path: "profile", mobileLabel: "Profile", icon: User },
] as const;

function canPrefetchOnConnection() {
  const connection = (navigator as Navigator & {
    connection?: { saveData?: boolean; effectiveType?: string };
  }).connection;
  if (connection?.saveData) return false;
  if (connection?.effectiveType === "slow-2g" || connection?.effectiveType === "2g") return false;
  return true;
}

function AvatarBadge({ profile }: { profile: Profile | null }) {
  const [imgFailed, setImgFailed] = useState(false);
  const initials = (profile?.displayName ?? "U")
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");

  return (
    <span className="relative flex h-7 w-7 shrink-0 items-center justify-center overflow-hidden rounded-full bg-[var(--surface-tint)] text-xs font-bold text-[var(--ink)]">
      {profile?.profileImageUrl && !imgFailed ? (
        <Image
          unoptimized
          referrerPolicy="no-referrer"
          src={resolveApiMediaUrl(profile.profileImageUrl)!}
          alt=""
          fill
          onError={() => setImgFailed(true)}
          className="object-cover"
        />
      ) : (
        <span>{initials || "U"}</span>
      )}
    </span>
  );
}

export function MemberShell({
  section,
  profile,
  signingOut,
  onLogout,
  children,
}: {
  section: string;
  profile: Profile | null;
  signingOut: boolean;
  onLogout: () => void;
  children: ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const client = useQueryClient();
  const identity = useMemberIdentity();
  const isOnboarding = section === "onboarding";
  const isMessagesRoute = section === "messages" || section === "messages-thread";
  const hasMobileNav = !isOnboarding && section !== "messages-thread";
  const isNotificationsRoute =
    section === "notifications" || section === "notifications-settings";
  const [menuPath, setMenuPath] = useState<string | null>(null);
  const [notificationPath, setNotificationPath] = useState<string | null>(null);
  const menuOpen = menuPath === pathname;
  const notifOpen = notificationPath === pathname;
  const enabled = Boolean(profile?.onboardingComplete);
  const messageBadge = useQuery({
    queryKey: memberKey(identity, "inbox", "unread-count"),
    queryFn: ({ signal }) => getUnreadCount(signal),
    staleTime: 15_000, enabled,
  });
  const notificationBadgeKey = memberKey(identity, "notifications", "unread-count");
  const notificationBadge = useQuery({
    queryKey: notificationBadgeKey,
    queryFn: ({ signal }) => getUnreadNotificationCount(signal),
    staleTime: 15_000, enabled,
  });
  const recentKey = memberKey(identity, "notifications", "recent", 6);
  const recent = useQuery({
    ...memberListQuery, queryKey: recentKey, enabled: enabled && notifOpen,
    queryFn: ({ signal }) => listNotifications({ filter: "all", limit: 6 }, signal),
  });
  const unreadTotal = (messageBadge.data?.unreadMessages ?? 0) + (messageBadge.data?.pendingRequests ?? 0);
  const unreadNotifs = notificationBadge.data?.unreadCount ?? 0;
  const recentNotifs = recent.data?.items ?? [];
  const recentLoading = recent.isPending || (recent.isFetching && !recent.data);
  const recentError = recent.isError;
  const [chatViewportHeight, setChatViewportHeight] = useState<number>();
  const menuRef = useRef<HTMLDivElement>(null);
  const notifRef = useRef<HTMLDivElement>(null);

  function prefetchRoute(route: string) {
    if (!enabled || !canPrefetchOnConnection()) return;
    router.prefetch(route);
  }

  function prefetchFeed(path: string) {
    if (!enabled || section === path || !canPrefetchOnConnection()) return;
    if (path === "discover" || path === "communities") {
      router.prefetch(`/home/${path}`, { kind: "full" });
    } else {
      router.prefetch(`/home/${path}`);
    }
  }

  function toggleNotifications() {
    setNotificationPath(notifOpen ? null : pathname);
  }

  useEffect(() => {
    if (!enabled || !canPrefetchOnConnection()) return;
    const routes = [
      "/home/discover",
      "/home/explore",
      "/home/communities",
      "/home/host",
      "/home/my-activities",
      "/home/profile",
      "/messages",
      "/notifications",
    ];
    const idleWindow = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    const run = () => {
      for (const route of routes) {
        if (route !== pathname) router.prefetch(route);
      }
      const next = section === "communities" ? { route: "discover", resource: "discover" } :
        section === "discover" ? { route: "communities", resource: "clubs" } : null;
      if (!next) return;
      const previousVisit = client.getQueryCache().findAll({ queryKey: memberKey(identity, next.resource) })
        .some((query) => !query.state.isInvalidated && Date.now() - query.state.dataUpdatedAt < discoveryFreshMs && !hasPrivateDiscoveryData(query));
      if (previousVisit) router.prefetch(`/home/${next.route}`, { kind: "full" });
    };
    if (typeof idleWindow.requestIdleCallback === "function") {
      const id = idleWindow.requestIdleCallback(run, { timeout: 1200 });
      return () => idleWindow.cancelIdleCallback?.(id);
    }
    const timer = window.setTimeout(run, 300);
    return () => window.clearTimeout(timer);
  }, [client, enabled, identity, pathname, router, section]);

  useEffect(() => {
    if (!isMessagesRoute || !window.visualViewport) return;
    const viewport = window.visualViewport;
    function fitChatViewport() {
      // Mobile Safari can resize the visual viewport while keeping the layout viewport fixed.
      setChatViewportHeight(viewport.scale === 1 ? Math.floor(viewport.height) : undefined);
    }
    fitChatViewport();
    viewport.addEventListener("resize", fitChatViewport);
    return () => viewport.removeEventListener("resize", fitChatViewport);
  }, [isMessagesRoute]);

  useEffect(() => {
    if (!notifOpen) return;
    function onPointerDown(event: MouseEvent) {
      if (notifRef.current && !notifRef.current.contains(event.target as Node)) {
        setNotificationPath(null);
      }
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setNotificationPath(null);
        notifRef.current?.querySelector("button")?.focus();
      }
    }
    document.addEventListener("mousedown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [notifOpen]);

  async function handlePanelItemClick(item: NotificationItem) {
    setNotificationPath(null);
    if (!item.readAt) {
      client.setQueryData<NotificationsPageResponse>(recentKey, (data) => data && {
        ...data, items: data.items.map((notice) => notice.id === item.id ? { ...notice, readAt: new Date().toISOString() } : notice),
      });
      client.setQueryData<UnreadNotificationsResponse>(notificationBadgeKey, (badge) => badge && {
        unreadCount: Math.max(0, badge.unreadCount - 1),
      });
      await markNotificationRead(item.id).catch(() => {});
      notifyNotificationsUpdated();
    }
    if (
      item.isResourceAccessible &&
      item.targetHref &&
      item.targetHref.startsWith("/") &&
      !item.targetHref.startsWith("//")
    ) {
      router.push(item.targetHref);
    } else {
      router.push("/notifications");
    }
  }

  async function handlePanelMarkAllRead() {
    const cutoff = recentNotifs[0]?.createdAt ?? new Date().toISOString();
    client.setQueryData<NotificationsPageResponse>(recentKey, (data) => data && {
      ...data, items: data.items.map((notice) => notice.readAt ? notice : { ...notice, readAt: new Date().toISOString() }),
    });
    client.setQueryData(notificationBadgeKey, { unreadCount: 0 });
    await markAllNotificationsRead(cutoff).catch(() => {});
    notifyNotificationsUpdated();
  }

  useEffect(() => {
    if (!menuOpen) return;
    function onPointerDown(event: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setMenuPath(null);
      }
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setMenuPath(null);
        menuRef.current?.querySelector("button")?.focus();
      }
    }
    document.addEventListener("mousedown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [menuOpen]);

  return (
    <div
      className={isMessagesRoute ? "flex h-dvh flex-col bg-[var(--canvas)]" : "min-h-dvh bg-[var(--canvas)]"}
      style={isMessagesRoute ? { height: chatViewportHeight } : undefined}
    >
      <header
        style={{ zIndex: Z_INDEX.stickyHeader }}
        className="sticky top-0 shrink-0 border-b border-[var(--border)] bg-[var(--canvas)] pt-(--safe-area-top)"
      >
        <div className="mx-auto flex min-h-14 max-w-6xl items-center justify-between gap-2 px-4 pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] md:min-h-16 xl:px-8">
          <Brand href={isOnboarding ? "/onboarding" : "/home/discover"} className="min-h-11 shrink-0 whitespace-nowrap" />

          {!isOnboarding && (
            <nav aria-label="Application" className="hidden min-w-0 items-center gap-0.5 md:flex lg:gap-1">
              {desktopNavItems.map((item) => {
                const Icon = item.icon;
                const active = section === item.path || (item.path === "discover" && section === "explore");
                return (
                  <Link
                    key={item.path}
                    href={`/home/${item.path}`}
                    prefetch={false}
                    onMouseEnter={() => prefetchFeed(item.path)}
                    onFocus={() => prefetchFeed(item.path)}
                    onPointerDown={() => prefetchFeed(item.path)}
                    aria-current={active ? "page" : undefined}
                    className={`relative inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full px-2 text-xs font-semibold lg:px-2.5 lg:text-sm xl:px-3.5 transition-colors ${
                      active
                        ? "text-[var(--ink)]"
                        : "text-[var(--ink-secondary)] hover:text-[var(--ink)]"
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="member-nav-pill"
                        transition={{ type: "spring", stiffness: 380, damping: 32 }}
                        className="absolute inset-0 rounded-full bg-[var(--surface-tint)]"
                        aria-hidden="true"
                      />
                    )}
                    <Icon
                      className={`relative z-10 hidden size-4 shrink-0 lg:block ${
                        active ? "text-[var(--accent)]" : "text-[var(--ink-muted)]"
                      }`}
                      weight={active ? "fill" : "regular"}
                      aria-hidden="true"
                    />
                    <span className="relative z-10 whitespace-nowrap">{item.label}</span>
                  </Link>
                );
              })}
            </nav>
          )}

          <div className="flex shrink-0 items-center gap-2">
            {!isOnboarding && (
              <>
                <Link
                  href="/messages"
                  prefetch={false}
                  onMouseEnter={() => prefetchRoute("/messages")}
                  onFocus={() => prefetchRoute("/messages")}
                  onPointerDown={() => prefetchRoute("/messages")}
                  aria-label={unreadTotal > 0 ? `Messages (${unreadTotal} unread)` : "Messages"}
                  aria-current={isMessagesRoute ? "page" : undefined}
                  className={`relative inline-flex size-11 shrink-0 items-center justify-center rounded-xl transition-colors active:bg-[var(--surface-tint)] hover:bg-[var(--surface-subtle)] md:size-9 ${
                    isMessagesRoute ? "text-[var(--accent)]" : "text-[var(--ink)]"
                  }`}
                >
                  <ChatCircleDots
                    className="size-5"
                    weight={isMessagesRoute ? "fill" : "regular"}
                    aria-hidden="true"
                  />
                  {unreadTotal > 0 && (
                    <span aria-hidden="true" className="absolute right-0 top-0.5 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-[var(--accent)] px-0.5 text-[10px] font-bold tabular-nums text-[var(--accent-ink)] ring-2 ring-[var(--canvas)]">
                      {unreadTotal > 99 ? "99+" : unreadTotal}
                    </span>
                  )}
                </Link>
                <Link
                  href="/notifications"
                  prefetch={false}
                  onMouseEnter={() => prefetchRoute("/notifications")}
                  onFocus={() => prefetchRoute("/notifications")}
                  onPointerDown={() => prefetchRoute("/notifications")}
                  aria-label={
                    unreadNotifs > 0
                      ? `Notifications (${unreadNotifs} unread)`
                      : "Notifications"
                  }
                  aria-current={isNotificationsRoute ? "page" : undefined}
                  className={`relative inline-flex size-11 shrink-0 items-center justify-center rounded-xl transition-colors active:bg-[var(--surface-tint)] hover:bg-[var(--surface-subtle)] md:hidden ${
                    isNotificationsRoute ? "text-[var(--accent)]" : "text-[var(--ink)]"
                  }`}
                >
                  <Bell
                    className="size-5"
                    weight={isNotificationsRoute ? "fill" : "regular"}
                    aria-hidden="true"
                  />
                  {unreadNotifs > 0 && (
                    <span aria-hidden="true" className="absolute right-0 top-0.5 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-[var(--accent)] px-0.5 text-[10px] font-bold tabular-nums text-[var(--accent-ink)] ring-2 ring-[var(--canvas)]">
                      {unreadNotifs > 99 ? "99+" : unreadNotifs}
                    </span>
                  )}
                </Link>

                <div className="relative hidden md:block" ref={notifRef}>
                  <button
                    type="button"
                    onClick={toggleNotifications}
                    aria-expanded={notifOpen}
                    aria-haspopup="dialog"
                    aria-label={
                      unreadNotifs > 0
                        ? `Notifications (${unreadNotifs} unread)`
                        : "Notifications"
                    }
                    className={`relative inline-flex h-9 w-9 items-center justify-center rounded-full border transition-colors ${
                      isNotificationsRoute || notifOpen
                        ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]"
                        : "border-[var(--border)] bg-[var(--surface)] text-[var(--ink)] hover:border-[var(--border-strong)] hover:bg-[var(--surface-subtle)]"
                    }`}
                  >
                    <Bell
                      className="h-4 w-4"
                      weight={isNotificationsRoute || notifOpen ? "fill" : "regular"}
                      aria-hidden="true"
                    />
                    {unreadNotifs > 0 && (
                      <span className="absolute -right-1 -top-1 inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[var(--accent)] px-1 text-[10px] font-bold text-[var(--accent-ink)]">
                        {unreadNotifs > 99 ? "99+" : unreadNotifs}
                      </span>
                    )}
                  </button>

                  {notifOpen && (
                    <div
                      role="dialog"
                      aria-label="Recent notifications"
                      style={{ zIndex: Z_INDEX.dropdown }}
                      className="absolute right-0 mt-2 w-88 overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)] shadow-[var(--shadow-elevated)]"
                    >
                      <div className="flex items-center justify-between border-b border-[var(--border)] px-4 py-3">
                        <span className="text-sm font-bold text-[var(--ink)]">Notifications</span>
                        <div className="flex items-center gap-2">
                          {unreadNotifs > 0 && (
                            <button
                              type="button"
                              onClick={() => void handlePanelMarkAllRead()}
                              className="text-xs font-semibold text-[var(--accent)] hover:underline"
                            >
                              Mark all read
                            </button>
                          )}
                          <Link
                            href="/notifications/settings"
                            onClick={() => setNotificationPath(null)}
                            aria-label="Notification preferences"
                            className="inline-flex h-7 w-7 items-center justify-center rounded-full text-[var(--ink-muted)] hover:bg-[var(--surface-subtle)] hover:text-[var(--ink)]"
                          >
                            <GearSix className="h-4 w-4" weight="regular" aria-hidden="true" />
                          </Link>
                        </div>
                      </div>

                      <div className="max-h-80 divide-y divide-[var(--border)] overflow-y-auto">
                        {recentLoading ? (
                          <div className="space-y-3 p-4">
                            <div className="h-10 animate-pulse rounded-xl bg-[var(--surface-subtle)]" />
                            <div className="h-10 animate-pulse rounded-xl bg-[var(--surface-subtle)]" />
                          </div>
                        ) : recentError ? (
                          <p role="alert" className="px-4 py-6 text-sm text-[var(--danger)]">
                            Could not load recent notifications.
                          </p>
                        ) : recentNotifs.length === 0 ? (
                          <p className="px-4 py-8 text-center text-xs text-[var(--ink-muted)]">
                            No notifications yet.
                          </p>
                        ) : (
                          recentNotifs.map((item) => (
                            <button
                              key={item.id}
                              type="button"
                              onClick={() => void handlePanelItemClick(item)}
                              className={`flex w-full items-start gap-3 px-4 py-3 text-left transition-colors hover:bg-[var(--surface-subtle)] ${
                                !item.readAt ? "bg-[var(--accent-soft)]/35" : ""
                              }`}
                            >
                              <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--surface-tint)]">
                                <NotificationTypeIcon category={item.category} />
                              </div>
                              <div className="min-w-0 flex-1">
                                <p className="truncate text-xs font-bold text-[var(--ink)]">
                                  {item.title}
                                </p>
                                <p className="mt-0.5 line-clamp-2 text-[11px] text-[var(--ink-secondary)]">
                                  {item.body}
                                </p>
                                <p className="mt-1 text-[10px] text-[var(--ink-muted)]">
                                  {formatChatRelativeTime(item.updatedAt)}
                                </p>
                              </div>
                            </button>
                          ))
                        )}
                      </div>

                      <div className="border-t border-[var(--border)] bg-[var(--surface-subtle)] px-4 py-2.5 text-center">
                        <Link
                          href="/notifications"
                          onClick={() => setNotificationPath(null)}
                          className="text-xs font-bold text-[var(--accent)] hover:underline"
                        >
                          View all notifications
                        </Link>
                      </div>
                    </div>
                  )}
                </div>

              </>
            )}

            <ThemeToggle className="max-md:hidden" />

            <div className="relative hidden md:block" ref={menuRef}>
              <button
                type="button"
                onClick={() => setMenuPath(menuOpen ? null : pathname)}
                aria-expanded={menuOpen}
                aria-label="Account menu"
                className="inline-flex h-9 items-center gap-2 rounded-full border border-[var(--border)] bg-[var(--surface)] pl-1 pr-2.5 text-sm font-semibold text-[var(--ink)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--surface-subtle)] active:scale-[0.98]"
              >
                <AvatarBadge profile={profile} key={profile?.profileImageUrl} />
                <span className="hidden max-w-24 truncate text-xs font-semibold xl:inline">
                  {profile?.displayName || "Account"}
                </span>
                <CaretDown
                  className={`h-3 w-3 text-[var(--ink-muted)] transition-transform duration-150 ${
                    menuOpen ? "rotate-180" : ""
                  }`}
                  weight="bold"
                  aria-hidden="true"
                />
              </button>

              {menuOpen && (
                <div
                  style={{ zIndex: Z_INDEX.dropdown }}
                  className="absolute right-0 mt-2 w-56 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-1.5 shadow-[var(--shadow-elevated)]"
                >
                  {profile && (
                    <div className="border-b border-[var(--border)] px-3 py-2.5">
                      <p className="truncate text-sm font-bold text-[var(--ink)]">
                        {profile.displayName || "Member"}
                      </p>
                      <p className="truncate text-xs text-[var(--ink-muted)]">{profile.email}</p>
                    </div>
                  )}

                  {!isOnboarding && (
                    <>
                      <Link
                        href="/home/profile"
                        onClick={() => setMenuPath(null)}
                        className="mt-1 flex min-h-[42px] items-center gap-2.5 rounded-xl px-3 text-sm font-medium text-[var(--ink-secondary)] transition-colors hover:bg-[var(--surface-subtle)] hover:text-[var(--ink)]"
                      >
                        <User className="h-4 w-4" weight="regular" aria-hidden="true" />
                        <span>My profile</span>
                      </Link>
                      <Link
                        href="/safety"
                        onClick={() => setMenuPath(null)}
                        className="flex min-h-[42px] items-center gap-2.5 rounded-xl px-3 text-sm font-medium text-[var(--ink-secondary)] transition-colors hover:bg-[var(--surface-subtle)] hover:text-[var(--ink)]"
                      >
                        <ShieldCheck className="h-4 w-4" weight="regular" aria-hidden="true" />
                        <span>Safety & appeals</span>
                      </Link>
                      {profile?.role && profile.role !== "USER" && (
                        <Link
                            href="/admin"
                          onClick={() => setMenuPath(null)}
                          className="flex min-h-[42px] items-center gap-2.5 rounded-xl px-3 text-sm font-semibold text-[var(--accent)] transition-colors hover:bg-[var(--accent-soft)]/50"
                        >
                          <SlidersHorizontal className="h-4 w-4" weight="regular" aria-hidden="true" />
                          <span>Admin Console</span>
                        </Link>
                      )}
                    </>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      setMenuPath(null);
                      onLogout();
                    }}
                    disabled={signingOut}
                    className="flex min-h-[42px] w-full items-center gap-2.5 rounded-xl px-3 text-left text-sm font-medium text-[var(--danger)] transition-colors hover:bg-[var(--danger-soft)] disabled:opacity-50"
                  >
                    <SignOut className="h-4 w-4" weight="regular" aria-hidden="true" />
                    <span>{signingOut ? "Signing out..." : "Sign out"}</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </header>

      <main
        className={
          isMessagesRoute
            ? `mx-auto flex min-h-0 w-full max-w-6xl flex-1 flex-col md:px-6 md:py-6 lg:px-8 ${hasMobileNav ? "pb-(--member-nav-height)" : ""}`
            : `mx-auto max-w-6xl px-4 pt-4 md:px-6 md:pb-16 md:pt-8 lg:px-8 ${hasMobileNav ? "pb-[calc(var(--member-nav-height)+1rem)]" : "pb-6"}`
        }
      >
        {children}
        {isOnboarding && (
          <div className="mx-auto mt-6 flex max-w-2xl items-center justify-between border-t border-[var(--border)] pt-3 md:hidden">
            <ThemeToggle />
            <button type="button" disabled={signingOut} onClick={onLogout}
              className="inline-flex min-h-11 items-center gap-2 rounded-lg px-3 text-sm font-semibold text-[var(--danger)] disabled:opacity-50">
              <SignOut className="size-4" aria-hidden="true" />
              {signingOut ? "Signing out..." : "Sign out"}
            </button>
          </div>
        )}
      </main>

      {hasMobileNav && (
        <nav
          aria-label="Mobile navigation"
          style={{ zIndex: Z_INDEX.stickyHeader }}
          className="fixed inset-x-0 bottom-0 border-t border-[var(--border)] bg-[var(--canvas)] pb-(--safe-area-bottom) pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] md:hidden"
        >
          <div className="grid grid-cols-5">
            {mobileNavItems.map((item) => {
              const Icon = item.icon;
              const active =
                item.path === "discover"
                  ? section === "discover" || section === "explore"
                  : section === item.path;
              return (
                <Link
                  key={item.path}
                  href={`/home/${item.path}`}
                  prefetch={false}
                  onPointerDown={() => prefetchFeed(item.path)}
                  aria-current={active ? "page" : undefined}
                  className={`flex min-h-14 min-w-0 flex-col items-center justify-center gap-0.5 px-0.5 text-[0.6875rem] leading-tight font-semibold transition-colors focus-visible:outline-offset-[-3px] active:bg-[var(--surface-subtle)] ${
                    active ? "text-[var(--accent)]" : "text-[var(--ink-secondary)]"
                  }`}
                >
                  <Icon
                    className="size-[22px] shrink-0"
                    weight={active ? "fill" : "regular"}
                    aria-hidden="true"
                  />
                  <span className="max-w-full text-center [overflow-wrap:anywhere]">{item.mobileLabel}</span>
                </Link>
              );
            })}
          </div>
        </nav>
      )}
    </div>
  );
}
