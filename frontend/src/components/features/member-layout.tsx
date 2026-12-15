"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useContext, useEffect, useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowCounterClockwise, WarningCircle } from "@phosphor-icons/react";
import { categoriesQuery, locationsQuery, MemberAccess, useMemberProfile } from "@/hooks/member-queries";
import { MemberRealtime, useMemberRealtime } from "@/hooks/member-realtime";
import { buttonClasses } from "@/components/ui/button";
import { MemberShell } from "./member-shell";
import { signOutMember } from "./member-session";

function MemberSkeleton({ isOnboarding }: { isOnboarding: boolean }) {
  return (
    <div role="status" aria-label="Loading your profile" className="grid grid-cols-1 gap-4 md:gap-6">
      <span className="sr-only">Loading your profile...</span>
      {isOnboarding ? (
        <div className="mx-auto w-full max-w-2xl space-y-6 py-8">
          <div className="h-2 w-full animate-pulse rounded-full bg-[var(--surface-tint)]" />
          <div className="h-72 animate-pulse rounded-2xl border border-[var(--border)] bg-[var(--surface)]" />
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-3 border-b border-[var(--border)] pb-4">
            <div className="h-4 w-2/5 max-w-40 animate-pulse rounded-full bg-[var(--surface-tint)]" />
            <div className="h-10 w-3/4 max-w-72 animate-pulse rounded-xl bg-[var(--surface-tint)]" />
            <div className="h-5 w-4/5 max-w-96 animate-pulse rounded-lg bg-[var(--surface-subtle)]" />
          </div>
          <div className="h-64 animate-pulse rounded-2xl border border-[var(--border)] bg-[var(--surface)]" />
        </>
      )}
    </div>
  );
}

export function MemberLayout({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const client = useQueryClient();
  const access = useContext(MemberAccess);
  const profileQuery = useMemberProfile(!access);
  const profile = access ? null : profileQuery.data ?? null;
  const realtime = useMemberRealtime(Boolean(profile?.onboardingComplete));
  const [signingOut, setSigningOut] = useState(false);
  const [, area, sectionPath] = pathname.split("/");
  const section = area === "home" ? sectionPath : area === "messages" && sectionPath ? "messages-thread" :
    area === "notifications" && sectionPath ? "notifications-settings" : area;
  const isOnboarding = section === "onboarding";
  const redirectTo = profile && profile.onboardingComplete === isOnboarding
    ? profile.onboardingComplete ? "/home/discover" : "/onboarding"
    : null;

  useEffect(() => {
    if (redirectTo) router.replace(redirectTo);
  }, [redirectTo, router]);

  useEffect(() => {
    if (access || !["discover", "explore", "communities", "host"].includes(section)) return;
    void client.prefetchQuery(categoriesQuery);
    void client.prefetchQuery(locationsQuery);
  }, [access, client, section]);

  async function logout() {
    setSigningOut(true);
    try {
      await signOutMember();
    } catch {
      setSigningOut(false);
    }
  }

  const error = access === "ACCOUNT_INACTIVE" ? "Account is inactive." :
    access ? "Your session is unavailable. Please sign in again." : profile ? "" : profileQuery.error?.message;

  return (
    <MemberRealtime.Provider value={realtime}>
      <MemberShell section={section} profile={profile} signingOut={signingOut} onLogout={logout}>
        {error ? (
          <div role="alert" className="mb-6 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[var(--danger)]/30 bg-[var(--danger-soft)] p-4 text-sm font-medium text-[var(--danger)]">
            <div className="flex items-center gap-2.5">
              <WarningCircle className="h-5 w-5 shrink-0" weight="fill" aria-hidden="true" />
              <span>{error}</span>
            </div>
            <div className="flex items-center gap-2">
              {access === "ACCOUNT_INACTIVE" ? (
                <>
                  <button type="button" onClick={() => location.reload()} className={buttonClasses({ variant: "secondary", size: "sm" })}>Recheck access</button>
                  <Link href="/safety" className={buttonClasses({ variant: "primary", size: "sm" })}>
                    Review restrictions & appeals
                  </Link>
                </>
              ) : (
                <>
                  <button type="button" onClick={() => access ? location.reload() : void profileQuery.refetch()}
                    className={buttonClasses({ variant: "secondary", size: "sm" })}>
                    <ArrowCounterClockwise className="h-3.5 w-3.5" weight="bold" aria-hidden="true" />
                    <span>Retry</span>
                  </button>
                  <Link href="/auth/login" className={buttonClasses({ variant: "primary", size: "sm" })}>Sign in</Link>
                </>
              )}
            </div>
          </div>
        ) : !profile || redirectTo ? <MemberSkeleton isOnboarding={isOnboarding} /> : children}
      </MemberShell>
    </MemberRealtime.Provider>
  );
}
