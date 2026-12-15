"use client";

import { useSyncExternalStore, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { ChatCircleDots } from "@phosphor-icons/react";
import { MessagingInbox } from "@/components/features/messaging-inbox";

const desktopQuery = "(min-width: 768px)";

function subscribeToDesktop(change: () => void) {
  const media = window.matchMedia(desktopQuery);
  media.addEventListener("change", change);
  return () => media.removeEventListener("change", change);
}

export function MessagingWorkspace({ children }: { children: ReactNode }) {
  const id = usePathname().split("/")[2];
  const desktop = useSyncExternalStore(subscribeToDesktop, () => window.matchMedia(desktopQuery).matches, () => false);
  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] md:grid md:grid-cols-[minmax(14rem,1fr)_minmax(0,2fr)] md:rounded-2xl md:border md:border-[var(--border)] md:bg-[var(--surface)] md:px-0 lg:grid-cols-[20rem_minmax(0,1fr)]">
      {(!id || desktop) && (
        <div className="min-h-0 min-w-0 flex-1 overflow-hidden md:border-r md:border-[var(--border)]">
          <MessagingInbox activeConversationId={id} />
        </div>
      )}
      {id ? (
        <div className="min-h-0 min-w-0 flex-1 overflow-hidden">{children}</div>
      ) : (
        <div className="hidden min-h-0 flex-col items-center justify-center gap-2 p-6 text-center md:flex">
          <ChatCircleDots className="size-7 text-[var(--ink-muted)]" aria-hidden="true" />
          <h2 className="text-base font-bold">Select a conversation</h2>
        </div>
      )}
    </div>
  );
}
