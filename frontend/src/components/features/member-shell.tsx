"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { motion } from "motion/react";
import {
  Bell,
  CalendarBlank,
  CaretDown,
  ChatCircleDots,
  Compass,
  GearSix,
  MagnifyingGlass,
  PlusCircle,
  ShieldCheck,
  SignOut,
  SlidersHorizontal,
  User,
  UsersThree,
} from "@phosphor-icons/react";
import { NotificationTypeIcon } from "@/components/features/notifications-centre";
import { Brand } from "@/components/layout/brand";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { formatChatRelativeTime } from "@/lib/date-time";
import {
  notifyNotificationsUpdated,
  subscribeMessagesUpdated,
  subscribeNotificationsUpdated,
  subscribeRealtimeSignal,
} from "@/lib/realtime/client";
import { Z_INDEX } from "@/lib/z-index";
import { getInboxRealtime, getUnreadCount } from "@/services/messaging";
import {
  getNotificationsRealtime,
  getUnreadNotificationCount,
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from "@/services/notifications";
import type { NotificationItem } from "@/types/notifications";
import type { Profile } from "@/types/profile";

export const desktopNavItems = [
  { path: "discover", label: "Discover", icon: Compass },
  { path: "explore", label: "Explore", icon: MagnifyingGlass },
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
          src={profile.profileImageUrl}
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
  const isOnboarding = section === "onboarding";
  const isMessagesRoute = section === "messages" || section === "messages-thread";
  const hasMobileNav = !isOnboarding && section !== "messages-thread";
  const isNotificationsRoute =
    section === "notifications" || section === "notifications-settings";
  const [menuOpen, setMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [unreadTotal, setUnreadTotal] = useState(0);
  const [unreadNotifs, setUnreadNotifs] = useState(0);
  const [recentNotifs, setRecentNotifs] = useState<NotificationItem[]>([]);
  const [recentLoading, setRecentLoading] = useState(false);
  const [recentError, setRecentError] = useState(false);
  const [chatViewportHeight, setChatViewportHeight] = useState<number>();
  const menuRef = useRef<HTMLDivElement>(null);
  const notifRef = useRef<HTMLDivElement>(null);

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
    if (isOnboarding || !profile?.onboardingComplete) return;
    let active = true;

    async function refreshUnread() {
      try {
        const res = await getUnreadCount();
        if (active) {
          setUnreadTotal(res.unreadMessages + res.pendingRequests);
        }
      } catch {
        // Non-blocking badge sync
      }
    }

    void refreshUnread();
    const unsubLocal = subscribeMessagesUpdated(() => {
      void refreshUnread();
    });
    const unsubscribe = subscribeRealtimeSignal({
      fetchDescriptor: getInboxRealtime,
      onSignal: refreshUnread,
      fallbackIntervalMs: 15_000,
    });

    return () => {
      active = false;
      unsubLocal();
      unsubscribe();
    };
  }, [isOnboarding, profile?.onboardingComplete]);

  useEffect(() => {
    if (isOnboarding || !profile?.onboardingComplete) return;
    let active = true;

    async function refreshNotifUnread() {
      try {
        const res = await getUnreadNotificationCount();
        if (active) {
          setUnreadNotifs(res.unreadCount);
        }
      } catch {
        // Non-blocking badge sync
      }
    }

    void refreshNotifUnread();
    const unsubLocal = subscribeNotificationsUpdated(() => {
      void refreshNotifUnread();
    });
    const unsubscribe = subscribeRealtimeSignal({
      fetchDescriptor: getNotificationsRealtime,
      onSignal: refreshNotifUnread,
      fallbackIntervalMs: 15_000,
    });

    return () => {
      active = false;
      unsubLocal();
      unsubscribe();
    };
  }, [isOnboarding, profile?.onboardingComplete]);

  useEffect(() => {
    if (!notifOpen) return;
    function onPointerDown(event: MouseEvent) {
      if (notifRef.current && !notifRef.current.contains(event.target as Node)) {
        setNotifOpen(false);
      }
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setNotifOpen(false);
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

  async function handleOpenDesktopPanel() {
    const nextOpen = !notifOpen;
    setNotifOpen(nextOpen);
    if (!nextOpen) return;
    setRecentLoading(true);
    setRecentError(false);
    try {
      const res = await listNotifications({ filter: "all", limit: 6 });
      setRecentNotifs(res.items);
    } catch {
      setRecentError(true);
    } finally {
      setRecentLoading(false);
    }
  }

  async function handlePanelItemClick(item: NotificationItem) {
    setNotifOpen(false);
    if (!item.readAt) {
      setRecentNotifs((prev) =>
        prev.map((n) => (n.id === item.id ? { ...n, readAt: new Date().toISOString() } : n))
      );
      setUnreadNotifs((c) => Math.max(0, c - 1));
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
    setRecentNotifs((prev) =>
      prev.map((n) => (n.readAt ? n : { ...n, readAt: new Date().toISOString() }))
    );
    setUnreadNotifs(0);
    await markAllNotificationsRead(cutoff).catch(() => {});
    notifyNotificationsUpdated();
  }

  useEffect(() => {
    if (!menuOpen) return;
    function onPointerDown(event: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setMenuOpen(false);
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
                const active = section === item.path;
                return (
                  <Link
                    key={item.path}
                    href={`/home/${item.path}`}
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
                    onClick={() => void handleOpenDesktopPanel()}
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
                            onClick={() => setNotifOpen(false)}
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
                          onClick={() => setNotifOpen(false)}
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
                onClick={() => setMenuOpen((prev) => !prev)}
                aria-expanded={menuOpen}
                aria-label="Account menu"
                className="inline-flex h-9 items-center gap-2 rounded-full border border-[var(--border)] bg-[var(--surface)] pl-1 pr-2.5 text-sm font-semibold text-[var(--ink)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--surface-subtle)] active:scale-[0.98]"
              >
                <AvatarBadge profile={profile} />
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
                        onClick={() => setMenuOpen(false)}
                        className="mt-1 flex min-h-[42px] items-center gap-2.5 rounded-xl px-3 text-sm font-medium text-[var(--ink-secondary)] transition-colors hover:bg-[var(--surface-subtle)] hover:text-[var(--ink)]"
                      >
                        <User className="h-4 w-4" weight="regular" aria-hidden="true" />
                        <span>My profile</span>
                      </Link>
                      <Link
                        href="/safety"
                        onClick={() => setMenuOpen(false)}
                        className="flex min-h-[42px] items-center gap-2.5 rounded-xl px-3 text-sm font-medium text-[var(--ink-secondary)] transition-colors hover:bg-[var(--surface-subtle)] hover:text-[var(--ink)]"
                      >
                        <ShieldCheck className="h-4 w-4" weight="regular" aria-hidden="true" />
                        <span>Safety & appeals</span>
                      </Link>
                      {profile?.role && profile.role !== "USER" && (
                        <Link
                            href="/admin"
                          onClick={() => setMenuOpen(false)}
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
                      setMenuOpen(false);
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
