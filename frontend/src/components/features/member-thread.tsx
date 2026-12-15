"use client";

import { useMemberProfile } from "@/hooks/member-queries";
import { MessagingThread } from "./messaging-thread";

export function MemberThread({ id }: { id: string }) {
  const { data: profile } = useMemberProfile();
  return profile ? <MessagingThread conversationId={id} currentUsername={profile.username} /> : null;
}
