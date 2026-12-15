"use client";

import Image from "next/image";
import { useState } from "react";
import { CalendarBlank, User, UsersThree } from "@phosphor-icons/react";
import { AuthorizedMediaImage } from "@/components/ui/authorized-media-image";
import { resolveApiMediaUrl } from "@/services/experiences";
import type { ConversationType } from "@/types/messaging";

export function ConversationAvatar({
  type,
  title,
  avatarUrl,
  isPrivateContext,
  sizeClass = "h-11 w-11",
}: {
  type: ConversationType;
  title: string;
  avatarUrl: string | null;
  isPrivateContext: boolean;
  sizeClass?: string;
}) {
  const [imgFailed, setImgFailed] = useState(false);

  const fallback = (
    <div className="flex h-full w-full items-center justify-center bg-[var(--surface-tint)] text-[var(--accent)]">
      {type === "COMMUNITY" ? (
        <UsersThree className="h-5 w-5" weight="regular" aria-hidden="true" />
      ) : type === "EXPERIENCE" ? (
        <CalendarBlank className="h-5 w-5" weight="regular" aria-hidden="true" />
      ) : (
        <User className="h-5 w-5 text-[var(--ink-muted)]" weight="regular" aria-hidden="true" />
      )}
    </div>
  );

  const isApiPath = Boolean(avatarUrl && avatarUrl.startsWith("/api/v1/"));
  const resolvedUrl = avatarUrl ? resolveApiMediaUrl(avatarUrl) : null;

  return (
    <div
      className={`relative shrink-0 overflow-hidden rounded-full bg-[var(--surface-tint)] ring-1 ring-inset ring-black/5 dark:ring-white/10 ${sizeClass}`}
    >
      {avatarUrl && isPrivateContext && isApiPath ? (
        <AuthorizedMediaImage apiPath={avatarUrl} alt={title} fallback={fallback} />
      ) : resolvedUrl && !imgFailed ? (
        <Image
          unoptimized
          referrerPolicy="no-referrer"
          src={resolvedUrl}
          alt={title}
          fill
          onError={() => setImgFailed(true)}
          className="object-cover"
        />
      ) : (
        fallback
      )}
    </div>
  );
}
