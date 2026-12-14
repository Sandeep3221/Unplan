"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { motion } from "motion/react";
import {
  CalendarBlank,
  CaretDown,
  Compass,
  MagnifyingGlass,
  MapPin,
  PlusCircle,
  SignOut,
  User,
  UsersThree,
} from "@phosphor-icons/react";
import { Brand } from "@/components/layout/brand";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { Z_INDEX } from "@/lib/z-index";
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
  const isOnboarding = section === "onboarding";
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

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
                    <Link
                      role="menuitem"
                      href="/home/profile"
                      onClick={() => setMenuOpen(false)}
                      className="mt-1 flex min-h-[42px] items-center gap-2.5 rounded-xl px-3 text-sm font-medium text-[var(--ink-secondary)] transition-colors hover:bg-[var(--surface-subtle)] hover:text-[var(--ink)]"
                    >
                      <User className="h-4 w-4" weight="regular" aria-hidden="true" />
                      <span>My profile</span>
                    </Link>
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

      <main className="mx-auto max-w-6xl px-4 pb-24 pt-5 sm:px-6 md:pb-16 md:pt-8 lg:px-8">
        {children}
      </main>

      {!isOnboarding && (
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
