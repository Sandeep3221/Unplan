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
  if (!conversationId) {
    return (
      <div className="h-[calc(100dvh-3.5rem)] overflow-hidden md:grid md:h-[calc(100dvh-7.5rem)] md:grid-cols-[340px_1fr] md:rounded-2xl md:border md:border-[var(--border)] md:bg-[var(--surface)] md:shadow-[var(--shadow-card)]">
        <div className="h-full overflow-hidden md:border-r md:border-[var(--border)]">
          <MessagingInbox />
        </div>
        <div className="hidden h-full flex-col items-center justify-center px-8 text-center md:flex">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--surface-subtle)] text-[var(--ink-muted)]">
            <ChatCircleDots className="h-7 w-7" weight="regular" aria-hidden="true" />
          </div>
          <h2 className="mt-4 text-lg font-bold tracking-[-0.02em] text-[var(--ink)]">
            Select a conversation
          </h2>
          <p className="mt-1.5 max-w-xs text-sm text-[var(--ink-muted)]">
            Choose a direct chat, experience group, or club room on the left to read and reply.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="h-[calc(100dvh-3.5rem)] overflow-hidden md:grid md:h-[calc(100dvh-7.5rem)] md:grid-cols-[340px_1fr] md:rounded-2xl md:border md:border-[var(--border)] md:bg-[var(--surface)] md:shadow-[var(--shadow-card)]">
      <div className="hidden h-full overflow-hidden md:block md:border-r md:border-[var(--border)]">
        <MessagingInbox activeConversationId={conversationId} />
      </div>
      <div className="h-full overflow-hidden">
        <MessagingThread
          key={conversationId}
          conversationId={conversationId}
          currentUsername={profile.username}
        />
      </div>
    </div>
  );
}
