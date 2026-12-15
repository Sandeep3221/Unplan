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
  MapPin,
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
  { path: "discover", label: "Discover", mobileLabel: "Discover", icon: Compass },
  { path: "communities", label: "Communities", mobileLabel: "Clubs", icon: UsersThree },
  { path: "host", label: "Host", mobileLabel: "Host", icon: PlusCircle },
  {
    path: "my-activities",
    label: "My Activities",
    mobileLabel: "Activities",
    icon: CalendarBlank,
  },
  { path: "profile", label: "Profile", mobileLabel: "Profile", icon: User },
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
  const isNotificationsRoute =
    section === "notifications" || section === "notifications-settings";
  const [menuOpen, setMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [unreadTotal, setUnreadTotal] = useState(0);
  const [unreadNotifs, setUnreadNotifs] = useState(0);
  const [recentNotifs, setRecentNotifs] = useState<NotificationItem[]>([]);
  const [recentLoading, setRecentLoading] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const notifRef = useRef<HTMLDivElement>(null);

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
      if (event.key === "Escape") setNotifOpen(false);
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
    try {
      const res = await listNotifications({ filter: "all", limit: 6 });
      setRecentNotifs(res.items);
    } catch {
      // Fall back cleanly inside panel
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
      if (event.key === "Escape") setMenuOpen(false);
    }
    document.addEventListener("mousedown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [menuOpen]);

  return (
    <div className="min-h-[100dvh] bg-[var(--canvas)] text-[var(--ink)]">
      <header
        style={{ zIndex: Z_INDEX.stickyHeader }}
        className="sticky top-0 border-b border-[var(--border)] bg-[var(--nav-backdrop)] backdrop-blur-md"
      >
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6 md:h-16 lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <Brand href={isOnboarding ? "/onboarding" : "/home/discover"} />
            {!isOnboarding && profile?.location?.name && (
              <Link
                href="/home/discover"
                className="inline-flex min-w-0 items-center gap-1 rounded-full bg-[var(--surface-subtle)] px-2.5 py-1 text-xs font-semibold text-[var(--ink-secondary)] transition-colors hover:text-[var(--ink)] md:hidden"
              >
                <MapPin className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]" weight="fill" aria-hidden="true" />
                <span className="truncate">{profile.location.name}</span>
              </Link>
            )}
          </div>

          {!isOnboarding && (
            <nav aria-label="Application" className="hidden items-center gap-1 md:flex">
              {desktopNavItems.map((item) => {
                const Icon = item.icon;
                const active = section === item.path;
                return (
                  <Link
                    key={item.path}
                    href={`/home/${item.path}`}
                    aria-current={active ? "page" : undefined}
                    className={`relative inline-flex h-9 items-center gap-2 rounded-full px-3.5 text-sm font-semibold transition-colors ${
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
                      className={`relative z-10 h-4 w-4 ${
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
                  href="/notifications"
                  aria-label={
                    unreadNotifs > 0
                      ? `Notifications (${unreadNotifs} unread)`
                      : "Notifications"
                  }
                  className={`relative inline-flex h-9 w-9 items-center justify-center rounded-full border transition-colors md:hidden ${
                    isNotificationsRoute
                      ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]"
                      : "border-[var(--border)] bg-[var(--surface)] text-[var(--ink)] hover:border-[var(--border-strong)] hover:bg-[var(--surface-subtle)]"
                  }`}
                >
                  <Bell
                    className="h-4 w-4"
                    weight={isNotificationsRoute ? "fill" : "regular"}
                    aria-hidden="true"
                  />
                  {unreadNotifs > 0 && (
                    <span className="absolute -right-1 -top-1 inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[var(--accent)] px-1 text-[10px] font-bold text-[var(--accent-ink)]">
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

                <Link
                  href="/messages"
                  aria-label={unreadTotal > 0 ? `Messages (${unreadTotal} unread)` : "Messages"}
                  className={`relative inline-flex h-9 w-9 items-center justify-center rounded-full border transition-colors ${
                    isMessagesRoute
                      ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]"
                      : "border-[var(--border)] bg-[var(--surface)] text-[var(--ink)] hover:border-[var(--border-strong)] hover:bg-[var(--surface-subtle)]"
                  }`}
                >
                  <ChatCircleDots
                    className="h-4 w-4"
                    weight={isMessagesRoute ? "fill" : "regular"}
                    aria-hidden="true"
                  />
                  {unreadTotal > 0 && (
                    <span className="absolute -right-1 -top-1 inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[var(--accent)] px-1 text-[10px] font-bold text-[var(--accent-ink)]">
                      {unreadTotal > 99 ? "99+" : unreadTotal}
                    </span>
                  )}
                </Link>
              </>
            )}

            <ThemeToggle className="h-9 w-9" />

            <div className="relative" ref={menuRef}>
              <button
                type="button"
                onClick={() => setMenuOpen((prev) => !prev)}
                aria-expanded={menuOpen}
                aria-haspopup="menu"
                aria-label="Account menu"
                className="inline-flex h-9 items-center gap-2 rounded-full border border-[var(--border)] bg-[var(--surface)] pl-1 pr-2.5 text-sm font-semibold text-[var(--ink)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--surface-subtle)] active:scale-[0.98]"
              >
                <AvatarBadge profile={profile} />
                <span className="hidden max-w-[110px] truncate text-xs font-semibold sm:inline">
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
                  role="menu"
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
                        role="menuitem"
                        href="/home/profile"
                        onClick={() => setMenuOpen(false)}
                        className="mt-1 flex min-h-[42px] items-center gap-2.5 rounded-xl px-3 text-sm font-medium text-[var(--ink-secondary)] transition-colors hover:bg-[var(--surface-subtle)] hover:text-[var(--ink)]"
                      >
                        <User className="h-4 w-4" weight="regular" aria-hidden="true" />
                        <span>My profile</span>
                      </Link>
                      <Link
                        role="menuitem"
                        href="/safety"
                        onClick={() => setMenuOpen(false)}
                        className="flex min-h-[42px] items-center gap-2.5 rounded-xl px-3 text-sm font-medium text-[var(--ink-secondary)] transition-colors hover:bg-[var(--surface-subtle)] hover:text-[var(--ink)]"
                      >
                        <ShieldCheck className="h-4 w-4" weight="regular" aria-hidden="true" />
                        <span>Safety & appeals</span>
                      </Link>
                      {profile?.role && profile.role !== "USER" && (
                        <Link
                          role="menuitem"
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
                    role="menuitem"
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
            ? "mx-auto max-w-6xl px-0 pb-0 pt-0 md:px-6 md:py-6 lg:px-8"
            : "mx-auto max-w-6xl px-4 pb-24 pt-5 sm:px-6 md:pb-16 md:pt-8 lg:px-8"
        }
      >
        {children}
      </main>

      {!isOnboarding && section !== "messages-thread" && (
        <nav
          aria-label="Mobile navigation"
          style={{ zIndex: Z_INDEX.stickyHeader }}
          className="fixed inset-x-0 bottom-0 border-t border-[var(--border)] bg-[var(--nav-backdrop)] pb-[env(safe-area-inset-bottom)] backdrop-blur-md md:hidden"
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
                  aria-label={item.label}
                  aria-current={active ? "page" : undefined}
                  className={`relative flex min-h-[58px] flex-col items-center justify-center gap-1 px-1 text-[11px] font-semibold transition-transform active:scale-[0.95] ${
                    active ? "text-[var(--ink)]" : "text-[var(--ink-muted)]"
                  }`}
                >
                  {active && (
                    <span
                      aria-hidden="true"
                      className="absolute top-0 h-[2px] w-8 rounded-full bg-[var(--accent)]"
                    />
                  )}
                  <Icon
                    className={`h-5 w-5 ${active ? "text-[var(--accent)]" : ""}`}
                    weight={active ? "fill" : "regular"}
                    aria-hidden="true"
                  />
                  <span className="truncate">{item.mobileLabel}</span>
                </Link>
              );
            })}
          </div>
        </nav>
      )}
    </div>
  );
}
