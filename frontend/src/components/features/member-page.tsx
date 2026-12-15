"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowCounterClockwise, WarningCircle } from "@phosphor-icons/react";
import { authClient } from "@/lib/auth/client";
import { closeRealtimeClient } from "@/lib/realtime/client";
import { account, AccountApiError } from "@/services/account";
import { buttonClasses } from "@/components/ui/button";
import { MemberShell } from "@/components/features/member-shell";
import { MemberDiscover } from "@/components/features/member-discover";
import { MemberExplore } from "@/components/features/member-explore";
import { MemberCommunities } from "@/components/features/member-communities";
import { CommunityCreateForm } from "@/components/features/community-create-form";
import { HostWizard } from "@/components/features/host-wizard";
import { MemberMyActivities } from "@/components/features/member-my-activities";
import { MemberProfile } from "@/components/features/member-profile";
import { MessagingWorkspace } from "@/components/features/messaging-workspace";
import { NotificationPreferencesView } from "@/components/features/notification-preferences";
import { NotificationsCentre } from "@/components/features/notifications-centre";
import { OnboardingFlow } from "@/components/features/onboarding-flow";
import { ProfileEditor } from "@/components/features/profile-editor";
import type { Profile } from "@/types/profile";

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

export function MemberPage({
  section,
  editId,
  communityId,
  conversationId,
}: {
  section: string;
  editId?: string;
  communityId?: string;
  conversationId?: string;
}) {
  const router = useRouter();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState("");
  const [accountInactive, setAccountInactive] = useState(false);
  const [reload, setReload] = useState(0);
  const [signingOut, setSigningOut] = useState(false);

  useEffect(() => {
    let active = true;
    account<Profile>("/me")
      .then((data) => {
        if (!active) return;
        if (!data.onboardingComplete && section !== "onboarding") {
          router.replace("/onboarding");
        } else if (data.onboardingComplete && section === "onboarding") {
          router.replace("/home/discover");
        } else {
          setProfile(data);
        }
      })
      .catch((err) => {
        if (active) {
          setAccountInactive(
            err instanceof AccountApiError && err.code === "ACCOUNT_INACTIVE"
          );
          setError(err instanceof Error ? err.message : "Unable to load profile.");
        }
      });
    return () => {
      active = false;
    };
  }, [section, router, reload]);

  async function logout() {
    setSigningOut(true);
    try {
      closeRealtimeClient();
      const result = await authClient.signOut();
      if (result.error) throw Error();
      location.replace("/");
    } catch {
      setError("Unable to sign out. Try again.");
      setSigningOut(false);
    }
  }

  function saved(value: Profile) {
    if (section === "onboarding") {
      router.replace("/home/discover");
    } else {
      setProfile(value);
      setEditing(false);
    }
  }

  const isOnboarding = section === "onboarding";

  return (
    <MemberShell
      section={section === "communities-new" ? "communities" : section}
      profile={profile}
      signingOut={signingOut}
      onLogout={logout}
    >
      {error && (
        <div
          role="alert"
          className="mb-6 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[var(--danger)]/30 bg-[var(--danger-soft)] p-4 text-sm font-medium text-[var(--danger)]"
        >
          <div className="flex items-center gap-2.5">
            <WarningCircle className="h-5 w-5 shrink-0" weight="fill" aria-hidden="true" />
            <span>{error}</span>
          </div>
          <div className="flex items-center gap-2">
            {accountInactive ? (
              <Link href="/safety" className={buttonClasses({ variant: "primary", size: "sm" })}>
                Review restrictions & appeals
              </Link>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setError("");
                    setReload(reload + 1);
                  }}
                  className={buttonClasses({ variant: "secondary", size: "sm" })}
                >
                  <ArrowCounterClockwise className="h-3.5 w-3.5" weight="bold" aria-hidden="true" />
                  <span>Retry</span>
                </button>
                <Link href="/auth/login" className={buttonClasses({ variant: "primary", size: "sm" })}>
                  Sign in
                </Link>
              </>
            )}
          </div>
        </div>
      )}

      {!profile && !error && <MemberSkeleton isOnboarding={isOnboarding} />}

      {profile &&
        (isOnboarding ? (
          <OnboardingFlow profile={profile} onSave={saved} />
        ) : editing ? (
          <ProfileEditor
            profile={profile}
            onSave={saved}
            onCancel={() => setEditing(false)}
          />
        ) : section === "profile" ? (
          <MemberProfile
            profile={profile}
            onEdit={() => setEditing(true)}
            signingOut={signingOut}
            onLogout={logout}
          />
        ) : section === "discover" ? (
          <MemberDiscover profile={profile} />
        ) : section === "explore" ? (
          <MemberExplore profile={profile} />
        ) : section === "communities" ? (
          <MemberCommunities profile={profile} />
        ) : section === "communities-new" ? (
          <CommunityCreateForm profile={profile} />
        ) : section === "host" ? (
          <HostWizard
            key={editId ?? communityId ?? "new"}
            profile={profile}
            editId={editId}
            initialCommunityId={communityId}
          />
        ) : section === "my-activities" ? (
          <MemberMyActivities />
        ) : section === "messages" ? (
          <MessagingWorkspace profile={profile} />
        ) : section === "messages-thread" ? (
          <MessagingWorkspace profile={profile} conversationId={conversationId} />
        ) : section === "notifications" ? (
          <NotificationsCentre />
        ) : section === "notifications-settings" ? (
          <NotificationPreferencesView />
        ) : null)}
    </MemberShell>
  );
}
