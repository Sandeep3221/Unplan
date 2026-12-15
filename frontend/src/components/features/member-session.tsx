"use client";

import { useContext, useEffect, useLayoutEffect, type ReactNode } from "react";
import { authClient } from "@/lib/auth/client";
import { announceAuthSessionChange, clearBearerToken, setBearerIdentity } from "@/lib/auth/token";
import { closeRealtimeClient } from "@/lib/realtime/client";
import { MemberAccess, MemberIdentity } from "@/hooks/member-queries";
import {
  SIGN_OUT_FAILED_EVENT,
  SIGNING_OUT_EVENT,
  useAppSessionControls,
} from "./app-session";

export async function signOutMember() {
  window.dispatchEvent(new Event(SIGNING_OUT_EVENT));
  clearBearerToken();
  closeRealtimeClient();
  try {
    const result = await authClient.signOut();
    if (result.error) throw Error(result.error.message);
    announceAuthSessionChange();
    location.replace("/");
  } catch {
    window.dispatchEvent(new Event(SIGN_OUT_FAILED_EVENT));
    throw Error("Unable to sign out. Try again.");
  }
}

export function MemberSession({
  userId,
  sessionId,
  children,
}: {
  userId: string;
  sessionId: string;
  children: ReactNode;
}) {
  const session = authClient.useSession();
  const access = useContext(MemberAccess);
  const {
    syncMemberSession,
    clearSession,
    setMemberBoundaryMounted,
    signingOut,
    signOutError,
  } = useAppSessionControls();

  const sessionChanged =
    !session.isPending &&
    !session.isRefetching &&
    !session.error &&
    (session.data?.user.id !== userId ||
      session.data.session.id !== sessionId ||
      !session.data.user.emailVerified);

  useLayoutEffect(() => {
    setBearerIdentity(userId);
    setMemberBoundaryMounted(true);
    syncMemberSession(userId, sessionId);
    return () => {
      setMemberBoundaryMounted(false);
    };
  }, [sessionId, setMemberBoundaryMounted, syncMemberSession, userId]);

  useEffect(() => {
    if (!access && !sessionChanged) return;
    if (access === "VERIFY_EMAIL") {
      clearSession();
      location.replace("/auth/verify");
    } else if (sessionChanged) {
      clearSession();
      location.reload();
    }
  }, [access, clearSession, sessionChanged]);

  return (
    <MemberIdentity.Provider value={userId}>
      {signOutError && (
        <p role="alert" className="p-4 text-center text-sm text-[var(--danger)]">
          Unable to sign out. Try again.
        </p>
      )}
      {signingOut || sessionChanged ? (
        <p role="status" className="p-4 text-center text-sm text-[var(--ink-secondary)]">
          {signingOut ? "Signing out…" : "Checking your session…"}
        </p>
      ) : (
        children
      )}
    </MemberIdentity.Provider>
  );
}
