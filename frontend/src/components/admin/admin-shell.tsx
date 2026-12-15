"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import {
  ArrowLeft,
  CalendarBlank,
  ChartBar,
  ClipboardText,
  Compass,
  Flag,
  Gavel,
  GearSix,
  List,
  MapPin,
  ShieldWarning,
  SignOut,
  Tag,
  Users,
  UsersThree,
  X,
} from "@phosphor-icons/react";
import { Brand } from "@/components/layout/brand";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { Button, buttonClasses } from "@/components/ui/button";
import { authClient } from "@/lib/auth/client";
import { closeRealtimeClient } from "@/lib/realtime/client";
import { Modal } from "@/components/ui/modal";
import { account } from "@/services/account";
import type { PlatformRole, Profile } from "@/types/profile";

const ROLE_RANK: Record<PlatformRole, number> = {
  USER: 0,
  MODERATOR: 1,
  ADMIN: 2,
  SUPER_ADMIN: 3,
};

interface AdminNavItem {
  href: string;
  label: string;
  minRole: PlatformRole;
  icon: typeof ChartBar;
}

const ADMIN_NAV: AdminNavItem[] = [
  { href: "/admin", label: "Overview", minRole: "ADMIN", icon: ChartBar },
  { href: "/admin/reports", label: "Reports", minRole: "MODERATOR", icon: Flag },
  { href: "/admin/users", label: "Users", minRole: "ADMIN", icon: Users },
  { href: "/admin/appeals", label: "Appeals", minRole: "ADMIN", icon: Gavel },
  { href: "/admin/experiences", label: "Experiences", minRole: "MODERATOR", icon: CalendarBlank },
  { href: "/admin/communities", label: "Communities", minRole: "MODERATOR", icon: UsersThree },
  { href: "/admin/moderation", label: "Moderation Log", minRole: "MODERATOR", icon: Compass },
  { href: "/admin/categories", label: "Categories", minRole: "ADMIN", icon: Tag },
  { href: "/admin/locations", label: "Locations", minRole: "ADMIN", icon: MapPin },
  { href: "/admin/audit-logs", label: "Audit Logs", minRole: "ADMIN", icon: ClipboardText },
  { href: "/admin/settings", label: "Settings", minRole: "MODERATOR", icon: GearSix },
];

interface AdminContextValue {
  profile: Profile;
  role: PlatformRole;
}

const AdminContext = createContext<AdminContextValue | null>(null);

export function useAdminContext(): AdminContextValue {
  const ctx = useContext(AdminContext);
  if (!ctx) {
    throw new Error("useAdminContext must be used inside AdminShell.");
  }
  return ctx;
}

export function AdminShell({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [state, setState] = useState<"loading" | "denied" | "ready">("loading");
  const [errorMsg, setErrorMsg] = useState("");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    let active = true;
    account<Profile>("/me")
      .then((data) => {
        if (!active) return;
        if (!data.role || data.role === "USER") {
          setErrorMsg("Staff platform role is required to open the admin console.");
          setState("denied");
          return;
        }
        setProfile(data);
        setState("ready");
      })
      .catch((err) => {
        if (!active) return;
        setErrorMsg(err instanceof Error ? err.message : "Unable to verify staff session.");
        setState("denied");
      });

    return () => {
      active = false;
    };
  }, []);

  async function handleSignOut() {
    closeRealtimeClient();
    await authClient.signOut();
    location.replace("/");
  }

  if (state === "loading") {
    return (
      <div className="flex min-h-[100dvh] items-center justify-center bg-[var(--canvas)] text-sm text-[var(--ink-muted)]">
        Verifying staff access...
      </div>
    );
  }

  if (state === "denied" || !profile || !profile.role || profile.role === "USER") {
    return (
      <div className="flex min-h-[100dvh] flex-col items-center justify-center bg-[var(--canvas)] px-4 text-center text-[var(--ink)]">
        <div className="w-full max-w-md rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 shadow-[var(--shadow-card)]">
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-[var(--danger-soft)] text-[var(--danger)]">
            <ShieldWarning className="h-5 w-5" weight="fill" aria-hidden="true" />
          </div>
          <h1 className="mt-4 text-lg font-extrabold">Administrative access restricted</h1>
          <p className="mt-1.5 text-sm text-[var(--ink-secondary)]">
            {errorMsg || "Your account does not have staff permissions."}
          </p>
          <div className="mt-5 flex justify-center gap-2">
            <Link href="/home/discover" className={buttonClasses({ variant: "primary", size: "sm" })}>
              Return to Unplan
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const role = profile.role;
  const visibleNav = ADMIN_NAV.filter((item) => ROLE_RANK[role] >= ROLE_RANK[item.minRole]);

  const navContent = (
    <nav aria-label="Admin navigation" className="grid gap-0.5 p-3">
      {visibleNav.map((item) => {
        const Icon = item.icon;
        const active =
          item.href === "/admin"
            ? pathname === "/admin"
            : pathname === item.href || pathname.startsWith(`${item.href}/`);
        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={() => setMobileMenuOpen(false)}
            aria-current={active ? "page" : undefined}
            className={`flex min-h-11 md:min-h-[38px] items-center gap-2.5 rounded-lg px-3 text-xs font-semibold transition-colors ${
              active
                ? "bg-[var(--accent-soft)] text-[var(--accent)]"
                : "text-[var(--ink-secondary)] hover:bg-[var(--surface-subtle)] hover:text-[var(--ink)]"
            }`}
          >
            <Icon className="h-4 w-4 shrink-0" weight={active ? "fill" : "regular"} aria-hidden="true" />
            <span>{item.label}</span>
          </Link>
        );
      })}
    </nav>
  );

  return (
    <AdminContext.Provider value={{ profile, role }}>
      <div className="min-h-[100dvh] bg-[var(--canvas)] text-[var(--ink)] md:grid md:grid-cols-[13rem_minmax(0,1fr)] lg:grid-cols-[14.5rem_minmax(0,1fr)]">
        {/* Desktop Sidebar */}
        <aside className="hidden border-r border-[var(--border)] bg-[var(--surface)] md:flex md:flex-col md:justify-between">
          <div>
            <div className="flex h-14 items-center justify-between border-b border-[var(--border)] px-4">
              <Brand href="/admin" />
              <span className="rounded bg-[var(--surface-subtle)] px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase text-[var(--ink-muted)]">
                {role}
              </span>
            </div>
            {navContent}
          </div>

          <div className="border-t border-[var(--border)] p-3">
            <Link
              href="/home/discover"
              className="flex min-h-[36px] items-center gap-2 rounded-lg px-3 text-xs font-medium text-[var(--ink-secondary)] hover:bg-[var(--surface-subtle)] hover:text-[var(--ink)]"
            >
              <ArrowLeft className="h-3.5 w-3.5" weight="regular" aria-hidden="true" />
              <span>Consumer app</span>
            </Link>
            <button
              type="button"
              onClick={() => void handleSignOut()}
              className="mt-1 flex min-h-[36px] w-full items-center gap-2 rounded-lg px-3 text-left text-xs font-medium text-[var(--danger)] hover:bg-[var(--danger-soft)]"
            >
              <SignOut className="h-3.5 w-3.5" weight="regular" aria-hidden="true" />
              <span>Sign out</span>
            </button>
          </div>
        </aside>

        {/* Mobile Drawer */}
        {mobileMenuOpen && (
          <Modal aria-label="Admin menu" onDismiss={() => setMobileMenuOpen(false)} className="flex">
            <div
              onClick={() => setMobileMenuOpen(false)}
              className="fixed inset-0 bg-black/50"
            />
            <div className="relative flex h-full w-64 max-w-[90vw] flex-col justify-between overflow-y-auto overscroll-contain bg-[var(--surface)] pt-(--safe-area-top) pb-(--safe-area-bottom)">
              <div>
                <div className="flex h-14 items-center justify-between border-b border-[var(--border)] px-4">
                  <Brand href="/admin" className="shrink-0" />
                  <button
                    type="button"
                    aria-label="Close navigation"
                    onClick={() => setMobileMenuOpen(false)}
                    className="inline-flex size-11 items-center justify-center rounded-lg text-[var(--ink)]"
                  >
                    <X className="h-4 w-4" weight="bold" aria-hidden="true" />
                  </button>
                </div>
                {navContent}
              </div>
              <div className="border-t border-[var(--border)] p-3">
                <Link
                  href="/home/discover"
                  className="flex min-h-[36px] items-center gap-2 rounded-lg px-3 text-xs font-medium text-[var(--ink-secondary)]"
                >
                  <ArrowLeft className="h-3.5 w-3.5" weight="regular" aria-hidden="true" />
                  <span>Consumer app</span>
                </Link>
                <button type="button" onClick={() => void handleSignOut()}
                  className="flex min-h-11 w-full items-center gap-2 rounded-lg px-3 text-left text-xs font-medium text-[var(--danger)] hover:bg-[var(--danger-soft)]">
                  <SignOut className="size-4" aria-hidden="true" /> Sign out
                </button>
              </div>
            </div>
          </Modal>
        )}

        <div className="flex min-w-0 flex-col">
          <header className="flex min-h-[calc(3.5rem+var(--safe-area-top))] shrink-0 items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--surface)] px-4 pt-(--safe-area-top) sm:px-6">
            <div className="flex min-w-0 items-center gap-1.5">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={(event) => {
                  event.currentTarget.focus({ preventScroll: true });
                  setMobileMenuOpen(true);
                }}
                aria-label="Open admin menu"
                aria-haspopup="dialog"
                className="size-11 shrink-0 px-0 md:hidden"
              >
                <List className="h-4 w-4" weight="bold" aria-hidden="true" />
              </Button>
              <h1 className="min-w-0 text-sm font-bold [overflow-wrap:anywhere] tracking-tight text-[var(--ink)] sm:text-base">
                {title}
              </h1>
            </div>

            <div className="flex shrink-0 items-center gap-3">
              <span className="hidden max-w-32 truncate font-mono text-xs text-[var(--ink-muted)] sm:inline">
                {profile.username ? `@${profile.username}` : profile.email}
              </span>
              <ThemeToggle />
            </div>
          </header>

          <main className="mx-auto w-full max-w-6xl flex-1 p-4 sm:p-6">
            {children}
          </main>
        </div>
      </div>
    </AdminContext.Provider>
  );
}
