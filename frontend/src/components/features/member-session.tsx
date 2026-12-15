"use client";

import { useEffect, useLayoutEffect, useState, type ReactNode } from "react";
import { QueryClientProvider } from "@tanstack/react-query";
import { authClient } from "@/lib/auth/client";
import { announceAuthSessionChange, AUTH_SESSION_CHANGED, clearBearerToken, setBearerIdentity } from "@/lib/auth/token";
import { ACCOUNT_ACCESS_LOST, MEMBER_ACCESS_CHANGED } from "@/lib/api-client";
import { closeRealtimeClient } from "@/lib/realtime/client";
import { createMemberQueryClient, hasPrivateDiscoveryData, memberKey, MemberAccess, MemberIdentity } from "@/hooks/member-queries";

const SIGNING_OUT = "unplan:signing-out";
const SIGN_OUT_FAILED = "unplan:sign-out-failed";

export async function signOutMember() {
  window.dispatchEvent(new Event(SIGNING_OUT));
  clearBearerToken();
  closeRealtimeClient();
  try {
    const result = await authClient.signOut();
    if (result.error) throw Error(result.error.message);
    announceAuthSessionChange();
    location.replace("/");
  } catch {
    window.dispatchEvent(new Event(SIGN_OUT_FAILED));
    throw Error("Unable to sign out. Try again.");
  }
}

export function MemberSession({ userId, sessionId, children }: { userId: string; sessionId: string; children: ReactNode }) {
  const session = authClient.useSession();
  const [access, setAccess] = useState<string | null>(null);
  const [signingOut, setSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState(false);
  const [queryClient] = useState(() => createMemberQueryClient(() => {
    setAccess((previous) => previous ?? "UNAUTHORIZED");
  }));
  const sessionChanged = !session.isPending && !session.isRefetching && !session.error &&
    (session.data?.user.id !== userId || session.data.session.id !== sessionId || !session.data.user.emailVerified);

  useLayoutEffect(() => {
    setBearerIdentity(userId);
    return () => {
      queryClient.clear();
      setBearerIdentity(undefined);
      closeRealtimeClient();
    };
  }, [queryClient, userId]);

  useEffect(() => {
    const clear = () => {
      clearBearerToken();
      closeRealtimeClient();
      queryClient.clear();
    };
    const loseAccess = (event: Event) => setAccess((event as CustomEvent<string>).detail);
    const startSignOut = () => { setSigningOut(true); setSignOutError(false); clear(); };
    const endSignOut = () => { setSigningOut(false); setSignOutError(true); };
    const sessionChangedInAnotherTab = () => { clear(); location.reload(); };
    const invalidate = (event: Event) => {
      const path = (event as CustomEvent<string>).detail;
      const accessChanged = /\/(?:leave|remove|archive|cancel|block)(?:\/|$)/.test(path);
      const families = path.endsWith("/save") ? ["saved"] :
        path.startsWith("/communities") ? ["clubs", "my-clubs", "discover", "host-clubs", "participations", "saved"] :
        path.startsWith("/experiences") ? ["discover", "participations", "saved", "hosted"] :
        ["discover", "clubs", "my-clubs", "participations", "saved", "blocked", "inbox", "notifications"];
      for (const family of families) {
        const queryKey = memberKey(userId, family);
        const isRestricted = (query: Parameters<typeof hasPrivateDiscoveryData>[0]) =>
          Boolean(query.meta?.restricted || hasPrivateDiscoveryData(query));
        if (accessChanged) {
          queryClient.removeQueries({ queryKey, type: "inactive", predicate: isRestricted });
          void queryClient.resetQueries({ queryKey, type: "active", predicate: isRestricted });
        }
        void queryClient.invalidateQueries({ queryKey, predicate: (query) => !accessChanged || !isRestricted(query) }, { cancelRefetch: false });
      }
    };
    window.addEventListener(ACCOUNT_ACCESS_LOST, loseAccess);
    window.addEventListener(AUTH_SESSION_CHANGED, sessionChangedInAnotherTab);
    window.addEventListener(SIGNING_OUT, startSignOut);
    window.addEventListener(SIGN_OUT_FAILED, endSignOut);
    window.addEventListener(MEMBER_ACCESS_CHANGED, invalidate);
    return () => {
      window.removeEventListener(ACCOUNT_ACCESS_LOST, loseAccess);
      window.removeEventListener(AUTH_SESSION_CHANGED, sessionChangedInAnotherTab);
      window.removeEventListener(SIGNING_OUT, startSignOut);
      window.removeEventListener(SIGN_OUT_FAILED, endSignOut);
      window.removeEventListener(MEMBER_ACCESS_CHANGED, invalidate);
    };
  }, [queryClient, userId]);

  useEffect(() => {
    if (!access && !sessionChanged) return;
    queryClient.clear();
    clearBearerToken();
    closeRealtimeClient();
    if (access === "VERIFY_EMAIL") location.replace("/auth/verify");
    else if (sessionChanged) location.reload();
  }, [access, queryClient, sessionChanged]);

  return (
    <QueryClientProvider client={queryClient}>
      <MemberIdentity.Provider value={userId}>
        <MemberAccess.Provider value={access}>
          {signOutError && <p role="alert" className="p-4 text-center text-sm text-[var(--danger)]">Unable to sign out. Try again.</p>}
          {signingOut || sessionChanged ? (
            <p role="status" className="p-4 text-center text-sm text-[var(--ink-secondary)]">{signingOut ? "Signing out…" : "Checking your session…"}</p>
          ) : children}
        </MemberAccess.Provider>
      </MemberIdentity.Provider>
    </QueryClientProvider>
  );
}
