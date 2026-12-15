"use client";

import { ChatCircleDots } from "@phosphor-icons/react";
import { MessagingInbox } from "@/components/features/messaging-inbox";
import { MessagingThread } from "@/components/features/messaging-thread";
import type { Profile } from "@/types/profile";

export function MessagingWorkspace({
  profile,
  conversationId,
}: {
  profile: Profile;
  conversationId?: string;
}) {
  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] md:grid md:grid-cols-[minmax(14rem,1fr)_minmax(0,2fr)] md:rounded-2xl md:border md:border-[var(--border)] md:bg-[var(--surface)] md:px-0 lg:grid-cols-[20rem_minmax(0,1fr)]">
      <div className={`min-h-0 min-w-0 flex-1 overflow-hidden md:border-r md:border-[var(--border)] ${conversationId ? "hidden md:block" : ""}`}>
        <MessagingInbox activeConversationId={conversationId} />
      </div>
      {conversationId ? (
        <div className="min-h-0 min-w-0 flex-1 overflow-hidden">
          <MessagingThread key={conversationId} conversationId={conversationId} currentUsername={profile.username} />
        </div>
      ) : (
        <div className="hidden min-h-0 flex-col items-center justify-center gap-2 p-6 text-center md:flex">
          <ChatCircleDots className="size-7 text-[var(--ink-muted)]" aria-hidden="true" />
          <h2 className="text-base font-bold">Select a conversation</h2>
        </div>
      )}
    </div>
  );
}
