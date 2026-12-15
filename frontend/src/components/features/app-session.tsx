"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { QueryClientProvider } from "@tanstack/react-query";
import { ACCOUNT_ACCESS_LOST, MEMBER_ACCESS_CHANGED } from "@/lib/api-client";
import {
  AUTH_SESSION_CHANGED,
  clearBearerToken,
  setBearerIdentity,
} from "@/lib/auth/token";
import { closeRealtimeClient } from "@/lib/realtime/client";
import {
  createMemberQueryClient,
  hasPrivateDiscoveryData,
  MemberAccess,
  MemberIdentity,
  memberKey,
  useMemberProfile,
} from "@/hooks/member-queries";
import { MemberRealtime, useMemberRealtime } from "@/hooks/member-realtime";

export const SIGNING_OUT_EVENT = "unplan:signing-out";
export const SIGN_OUT_FAILED_EVENT = "unplan:sign-out-failed";

interface SessionBinding {
  userId: string;
  sessionId: string;
}

interface AppSessionControls {
  syncMemberSession: (userId: string, sessionId: string) => void;
  clearSession: () => void;
  setMemberBoundaryMounted: (mounted: boolean) => void;
  signingOut: boolean;
  signOutError: boolean;
}

const AppSessionContext = createContext<AppSessionControls | null>(null);

export function useAppSessionControls() {
  const ctx = useContext(AppSessionContext);
  if (!ctx) {
    throw new Error("useAppSessionControls must be used inside AppSessionProvider.");
  }
  return ctx;
}

function AppRealtimeBridge({
  enabled,
  children,
}: {
  enabled: boolean;
  children: ReactNode;
}) {
  const profileQuery = useMemberProfile(enabled);
  const realtime = useMemberRealtime(Boolean(enabled && profileQuery.data?.onboardingComplete));
  return <MemberRealtime.Provider value={realtime}>{children}</MemberRealtime.Provider>;
}

export function AppSessionProvider({ children }: { children: ReactNode }) {
  const [binding, setBinding] = useState<SessionBinding | null>(null);
  const [access, setAccess] = useState<string | null>(null);
  const [signingOut, setSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState(false);
  const bindingRef = useRef<SessionBinding | null>(null);
  const memberMountedRef = useRef(false);

  const [queryClient] = useState(() =>
    createMemberQueryClient(() => {
      setAccess((previous) => previous ?? "UNAUTHORIZED");
    })
  );

  const resetAuthenticatedState = useCallback(() => {
    clearBearerToken();
    closeRealtimeClient();
    queryClient.clear();
  }, [queryClient]);

  const clearSession = useCallback(() => {
    bindingRef.current = null;
    setBinding(null);
    setBearerIdentity(undefined);
    resetAuthenticatedState();
  }, [resetAuthenticatedState]);

  const syncMemberSession = useCallback(
    (userId: string, sessionId: string) => {
      const previous = bindingRef.current;
      if (previous && previous.userId === userId && previous.sessionId === sessionId) {
        setBearerIdentity(userId);
        return;
      }
      if (previous && (previous.userId !== userId || previous.sessionId !== sessionId)) {
        resetAuthenticatedState();
      }
      setBearerIdentity(userId);
      const next = { userId, sessionId };
      bindingRef.current = next;
      setBinding(next);
      setAccess(null);
      setSigningOut(false);
      setSignOutError(false);
    },
    [resetAuthenticatedState]
  );

  const setMemberBoundaryMounted = useCallback((mounted: boolean) => {
    memberMountedRef.current = mounted;
  }, []);

  useLayoutEffect(() => {
    return () => {
      queryClient.clear();
      setBearerIdentity(undefined);
      closeRealtimeClient();
    };
  }, [queryClient]);

  useEffect(() => {
    const loseAccess = (event: Event) => {
      setAccess((event as CustomEvent<string>).detail);
    };
    const startSignOut = () => {
      setSigningOut(true);
      setSignOutError(false);
      clearSession();
    };
    const endSignOut = () => {
      setSigningOut(false);
      setSignOutError(true);
    };
    const sessionChangedInAnotherTab = () => {
      clearSession();
      if (memberMountedRef.current) {
        location.reload();
      }
    };
    const invalidate = (event: Event) => {
      const activeUserId = bindingRef.current?.userId;
      if (!activeUserId) return;
      const path = (event as CustomEvent<string>).detail;
      const accessChanged = /\/(?:leave|remove|archive|cancel|block)(?:\/|$)/.test(path);
      const families = path.endsWith("/save")
        ? ["saved"]
        : path.startsWith("/communities")
          ? ["clubs", "my-clubs", "discover", "host-clubs", "participations", "saved", "community-detail", "community-feed", "community-experiences", "community-members"]
          : path.startsWith("/experiences")
            ? ["discover", "participations", "saved", "hosted", "experience-participation", "experience-participants"]
            : ["discover", "clubs", "my-clubs", "participations", "saved", "blocked", "inbox", "notifications"];
      for (const family of families) {
        const queryKey = memberKey(activeUserId, family);
        const isRestricted = (query: Parameters<typeof hasPrivateDiscoveryData>[0]) =>
          Boolean(query.meta?.restricted || hasPrivateDiscoveryData(query));
        if (accessChanged) {
          queryClient.removeQueries({ queryKey, type: "inactive", predicate: isRestricted });
          void queryClient.resetQueries({ queryKey, type: "active", predicate: isRestricted });
        }
        void queryClient.invalidateQueries(
          { queryKey, predicate: (query) => !accessChanged || !isRestricted(query) },
          { cancelRefetch: false }
        );
      }
    };

    window.addEventListener(ACCOUNT_ACCESS_LOST, loseAccess);
    window.addEventListener(AUTH_SESSION_CHANGED, sessionChangedInAnotherTab);
    window.addEventListener(SIGNING_OUT_EVENT, startSignOut);
    window.addEventListener(SIGN_OUT_FAILED_EVENT, endSignOut);
    window.addEventListener(MEMBER_ACCESS_CHANGED, invalidate);
    return () => {
      window.removeEventListener(ACCOUNT_ACCESS_LOST, loseAccess);
      window.removeEventListener(AUTH_SESSION_CHANGED, sessionChangedInAnotherTab);
      window.removeEventListener(SIGNING_OUT_EVENT, startSignOut);
      window.removeEventListener(SIGN_OUT_FAILED_EVENT, endSignOut);
      window.removeEventListener(MEMBER_ACCESS_CHANGED, invalidate);
    };
  }, [clearSession, queryClient]);

  useEffect(() => {
    if (!access) return;
    resetAuthenticatedState();
    if (access === "VERIFY_EMAIL" && memberMountedRef.current) {
      location.replace("/auth/verify");
    }
  }, [access, resetAuthenticatedState]);

  const controls = useMemo<AppSessionControls>(
    () => ({
      syncMemberSession,
      clearSession,
      setMemberBoundaryMounted,
      signingOut,
      signOutError,
    }),
    [clearSession, setMemberBoundaryMounted, signOutError, signingOut, syncMemberSession]
  );

  const userId = binding?.userId ?? "";

  return (
    <AppSessionContext.Provider value={controls}>
      <QueryClientProvider client={queryClient}>
        <MemberIdentity.Provider value={userId}>
          <MemberAccess.Provider value={access}>
            <AppRealtimeBridge enabled={Boolean(binding && !access)}>
              {children}
            </AppRealtimeBridge>
          </MemberAccess.Provider>
        </MemberIdentity.Provider>
      </QueryClientProvider>
    </AppSessionContext.Provider>
  );
}
