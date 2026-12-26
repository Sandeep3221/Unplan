"use client";

import Image from "next/image";
import { AuthorizedMediaImage } from "@/components/ui/authorized-media-image";
import Link from "next/link";
import { Lock, MapPin, UsersThree } from "@phosphor-icons/react";
import { InterestIcon } from "@/lib/interests";
import { cardImagePath, resolveApiMediaUrl } from "@/services/experiences";
import type { CommunitySummary } from "@/types/community";

export function CommunityCard({
  community,
  className = "",
}: {
  community: CommunitySummary;
  className?: string;
}) {
  const coverPath = cardImagePath(community.coverUrl);
  const coverUrl = resolveApiMediaUrl(coverPath);
  const avatarUrl = resolveApiMediaUrl(community.avatarUrl);
  const href = `/communities/${community.slug}`;

  let membershipLabel: string | null = null;
  if (community.myMembershipStatus === "ACTIVE") {
    membershipLabel =
      community.myRole === "OWNER"
        ? "Owner"
        : community.myRole === "MODERATOR"
          ? "Moderator"
          : "Member";
  } else if (community.myMembershipStatus === "PENDING") {
    membershipLabel = "Pending";
  }

  return (
    <article className={`group flex min-w-0 flex-col gap-2 rounded-xl ${className}`}>
      <Link
        href={href}
        prefetch={false}
        className="block rounded-2xl transition-transform duration-200 active:scale-[0.985] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
      >
        <div className="relative aspect-[16/10] w-full overflow-hidden rounded-xl bg-[var(--surface-subtle)]">
          {coverUrl && community.visibility === "PRIVATE" ? (
            <AuthorizedMediaImage apiPath={coverPath} alt={community.name} />
          ) : coverUrl ? (
            <Image
              unoptimized
              src={coverUrl}
              alt={community.name}
              fill
              sizes="(max-width: 768px) 100vw, (max-width: 1200px) 50vw, 33vw"
              className="object-cover transition-transform duration-500 ease-out group-hover:scale-[1.03]"
            />
          ) : (
            <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-[var(--surface-tint)] text-[var(--ink-muted)]">
              <InterestIcon name={community.category.name} className="h-8 w-8 text-[var(--accent)]" />
              <span className="text-xs font-semibold text-[var(--ink-secondary)]">
                {community.category.name}
              </span>
            </div>
          )}
        </div>
      </Link>

      <div className="grid min-w-0 gap-1.5">
        <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-xs font-medium text-[var(--ink-secondary)]">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <span className="inline-flex min-w-0 items-center gap-1 text-[var(--ink-secondary)] [overflow-wrap:anywhere]">
              <InterestIcon
                name={community.category.name}
                className="h-3.5 w-3.5 text-[var(--accent)]"
              />
              <span>{community.category.name}</span>
            </span>
            <span aria-hidden="true" className="text-[var(--ink-muted)]">
              ·
            </span>
            <span className="inline-flex items-center gap-1 text-[var(--ink-muted)]">
              {community.visibility === "PRIVATE" && (
                <Lock className="h-3 w-3 shrink-0" weight="regular" aria-hidden="true" />
              )}
              <span>{community.visibility === "PRIVATE" ? "Private" : "Public"}</span>
            </span>
          </div>

          {membershipLabel && (
            <span
              className={`shrink-0 text-xs font-semibold ${
                community.myMembershipStatus === "ACTIVE"
                  ? "text-[var(--accent)]"
                  : "text-[var(--ink-muted)]"
              }`}
            >
              {membershipLabel}
            </span>
          )}
        </div>

        <Link
          href={href}
          prefetch={false}
          className="flex items-center gap-2.5 rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
        >
          <span className="relative flex h-7 w-7 shrink-0 items-center justify-center overflow-hidden rounded-full bg-[var(--surface-tint)] text-[var(--ink-muted)] ring-1 ring-[var(--border)]">
            {avatarUrl && community.visibility === "PRIVATE" ? (
              <AuthorizedMediaImage apiPath={community.avatarUrl} alt="" />
            ) : avatarUrl ? (
              <Image unoptimized src={avatarUrl} alt="" fill className="object-cover" />
            ) : (
              <UsersThree className="h-3.5 w-3.5" weight="regular" aria-hidden="true" />
            )}
          </span>
          <h3 className="min-w-0 text-[17px] [overflow-wrap:anywhere] font-bold tracking-[-0.02em] leading-snug text-[var(--ink)] transition-colors group-hover:text-[var(--accent)]">
            {community.name}
          </h3>
        </Link>

        <p className="line-clamp-2 text-xs leading-relaxed text-[var(--ink-secondary)]">
          {community.description}
        </p>

        <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-[var(--ink-muted)]">
          <span className="inline-flex min-w-0 items-center gap-1">
            <MapPin className="h-3.5 w-3.5 shrink-0" weight="regular" aria-hidden="true" />
            <span className="min-w-0 [overflow-wrap:anywhere]">{community.location.name}</span>
          </span>
          <span aria-hidden="true">·</span>
          <span className="inline-flex shrink-0 items-center gap-1">
            <UsersThree className="h-3.5 w-3.5" weight="regular" aria-hidden="true" />
            <span>
              {community.activeMemberCount}{" "}
              {community.activeMemberCount === 1 ? "member" : "members"}
            </span>
          </span>
        </div>
      </div>
    </article>
  );
}
