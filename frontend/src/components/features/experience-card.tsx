"use client";

import Image, { type StaticImageData } from "next/image";
import Link from "next/link";
import { useState } from "react";
import { BookmarkSimple, Lock, MapPin, UsersThree } from "@phosphor-icons/react";
import { AuthorizedMediaImage } from "@/components/ui/authorized-media-image";
import { formatExperienceDate } from "@/lib/date-time";
import { InterestIcon } from "@/lib/interests";
import { cardImagePath, resolveApiMediaUrl } from "@/services/experiences";
import type { PublicExperience } from "@/types/experience";

export interface ExperienceItem {
  id: string;
  title: string;
  category: string;
  town: string;
  description: string;
  image: StaticImageData | string;
  imageAlt: string;
  isPreview?: boolean;
}

export function ExperienceCard({
  item,
  aspectClass = "aspect-[4/3]",
  className = "",
  priority = false,
}: {
  item: ExperienceItem;
  aspectClass?: string;
  className?: string;
  priority?: boolean;
}) {
  return (
    <article
      className={`group flex flex-col overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)] transition-[border-color,box-shadow,transform] duration-300 ease-out hover:border-[var(--border-strong)] hover:shadow-[var(--shadow-card)] ${className}`}
    >
      <div className={`relative w-full overflow-hidden bg-[var(--surface-subtle)] ${aspectClass}`}>
        <Image
          src={item.image}
          alt={item.imageAlt}
          fill
          priority={priority}
          sizes="(max-width: 768px) 100vw, (max-width: 1200px) 50vw, 45vw"
          className="object-cover transition-transform duration-500 ease-out group-hover:scale-[1.03]"
        />
      </div>
      <div className="flex flex-1 flex-col justify-between gap-3 p-4 sm:p-6">
        <div className="grid gap-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-medium text-[var(--ink-muted)]">
            <span className="inline-flex items-center gap-1.5 text-[var(--ink-secondary)]">
              <InterestIcon name={item.category} className="h-3.5 w-3.5 text-[var(--accent)]" />
              {item.category}
            </span>
            <span className="inline-flex items-center gap-1">
              <MapPin className="h-3.5 w-3.5" weight="regular" aria-hidden="true" />
              {item.town}
            </span>
          </div>
          <h3 className="text-base leading-snug font-bold tracking-tight sm:text-xl">
            {item.title}
          </h3>
          <p className="text-sm leading-relaxed text-[var(--ink-secondary)]">
            {item.description}
          </p>
        </div>
        {item.isPreview && (
          <p className="border-t border-[var(--border)] pt-3 text-xs font-medium text-[var(--ink-muted)]">
            Illustrative preview
          </p>
        )}
      </div>
    </article>
  );
}

export function LiveExperienceCard({
  experience,
  className = "",
  onToggleSave,
  saving = false,
  eager = false,
}: {
  experience: PublicExperience;
  className?: string;
  onToggleSave?: (experience: PublicExperience) => void;
  saving?: boolean;
  eager?: boolean;
}) {
  const coverPath = cardImagePath(experience.coverImage?.url);
  const coverUrl = resolveApiMediaUrl(coverPath);
  const [failedCover, setFailedCover] = useState<string | null>(null);
  const categoryName = experience.category?.name ?? "Activity";
  const townName = experience.location?.name ?? "North Bengal";
  const title = experience.title || "Untitled experience";
  const hostName = experience.host.displayName ||
    (experience.host.username ? `@${experience.host.username}` : "Local host");
  const experienceHref = `/experiences/${experience.slug}`;
  const hostHref = experience.host.username ? `/users/${experience.host.username}` : null;
  const confirmedCount = experience.confirmedCount;
  const attendeePhotos = (experience.confirmedAvatars ?? []).filter((person) => person.profileImageUrl).slice(0, 3);
  const isFull = experience.remainingSpots === 0 ||
    (experience.maxCapacity !== null && confirmedCount !== undefined && confirmedCount >= experience.maxCapacity);

  let status: string | null = null;
  if (experience.isHost) status = "Hosting";
  else if (experience.myParticipationStatus === "CONFIRMED") status = "Going";
  else if (experience.myParticipationStatus === "PENDING") status = "Requested";
  else if (isFull) status = "Full";
  else if (experience.remainingSpots != null) {
    status = `${experience.remainingSpots} ${experience.remainingSpots === 1 ? "spot" : "spots"} left`;
  } else if (experience.maxCapacity && confirmedCount === 0) {
    status = `${experience.maxCapacity} spots`;
  }
  const fallback = (
    <div className="grid h-full place-items-center bg-[var(--surface-subtle)]" aria-hidden="true">
      <InterestIcon name={categoryName} className="size-8 text-[var(--ink-muted)]" />
    </div>
  );

  return (
    <article className={`flex min-w-0 flex-col gap-1 ${className}`}>
      <Link href={experienceHref} prefetch={false} className="group block min-w-0 rounded-xl">
        <div className="relative aspect-[4/3] w-full overflow-hidden rounded-xl bg-[var(--surface-subtle)] md:rounded-2xl">
          {coverUrl && experience.community?.visibility === "PRIVATE" ? (
            <AuthorizedMediaImage
              apiPath={coverPath}
              revision={experience.coverImage?.id}
              priority={eager}
              alt=""
              sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
              className="object-cover"
              fallback={fallback}
            />
          ) : coverUrl && coverUrl !== failedCover ? (
            <Image
              unoptimized
              src={coverUrl}
              alt=""
              loading={eager ? "eager" : "lazy"}
              fill
              sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
              className="object-cover transition-transform duration-200 group-hover:scale-[1.015]"
              onError={() => setFailedCover(coverUrl)}
            />
          ) : fallback}
        </div>
        <div className="grid gap-1 pt-2.5">
          <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs font-semibold leading-normal text-[var(--ink-secondary)]">
            <span>{formatExperienceDate(experience.startsAt)}</span>
            {experience.category && <span className="min-w-0 text-[var(--ink-muted)] [overflow-wrap:anywhere]">{categoryName}</span>}
          </p>
          <h3 className="text-[1.0625rem] leading-snug font-bold tracking-tight text-[var(--ink)] [overflow-wrap:anywhere] group-hover:text-[var(--accent)]">
            {title}
          </h3>
          <p className="flex items-start gap-1 text-xs leading-normal text-[var(--ink-secondary)]">
            <MapPin className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
            <span className="min-w-0 [overflow-wrap:anywhere]">{townName}</span>
          </p>
        </div>
      </Link>

      <div className="flex min-w-0 items-start justify-between gap-2">
        <div className="grid min-w-0 gap-1 text-xs leading-normal text-[var(--ink-secondary)]">
          <div className="flex min-w-0 items-stretch gap-x-2">
            {hostHref ? (
              <Link href={hostHref} prefetch={false} className="inline-flex min-h-11 min-w-0 items-center rounded-sm py-1.5 font-semibold [overflow-wrap:anywhere] hover:text-[var(--accent)]">
                {hostName}
              </Link>
            ) : <span className="min-w-0 self-center py-1.5 font-semibold [overflow-wrap:anywhere]">{hostName}</span>}
            {experience.community && (
              <Link href={`/communities/${experience.community.slug}`} prefetch={false}
                className="inline-flex min-h-11 min-w-0 items-center gap-1 rounded-sm py-1.5 [overflow-wrap:anywhere] hover:text-[var(--accent)]">
                {experience.community.visibility === "PRIVATE"
                  ? <Lock className="size-3.5 shrink-0" aria-label="Private club" />
                  : <UsersThree className="size-3.5 shrink-0" aria-hidden="true" />}
                <span className="min-w-0">{experience.community.name}</span>
              </Link>
            )}
          </div>
          {(Boolean(confirmedCount) || status) && (
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
              {attendeePhotos.length > 0 && (
                <span className="flex -space-x-1.5" aria-hidden="true">
                  {attendeePhotos.map((person, index) => (
                    <span key={person.username ?? index} className="relative size-4 overflow-hidden rounded-full ring-1 ring-[var(--canvas)]">
                      <Image unoptimized referrerPolicy="no-referrer" src={resolveApiMediaUrl(person.profileImageUrl)!} alt="" fill className="object-cover" />
                    </span>
                  ))}
                </span>
              )}
              {Boolean(confirmedCount) && <span>{confirmedCount} going</span>}
              {status && <span className={experience.myParticipationStatus === "CONFIRMED" ? "font-semibold text-[var(--accent)]" : "font-semibold"}>{status}</span>}
            </div>
          )}
        </div>
        {onToggleSave && (
          <button type="button" disabled={saving} aria-pressed={Boolean(experience.isSaved)}
            aria-label={`Save experience: ${title}`}
            onClick={() => onToggleSave(experience)}
            className={`flex size-11 shrink-0 items-center justify-center rounded-lg transition-colors hover:bg-[var(--surface-subtle)] active:bg-[var(--surface-tint)] disabled:opacity-60 ${
              experience.isSaved ? "text-[var(--accent)]" : "text-[var(--ink-secondary)]"
            }`}>
            <BookmarkSimple className="size-5" weight={experience.isSaved ? "fill" : "regular"} aria-hidden="true" />
          </button>
        )}
      </div>
    </article>
  );
}
