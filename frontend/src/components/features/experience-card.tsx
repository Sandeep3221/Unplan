"use client";

import Image, { type StaticImageData } from "next/image";
import Link from "next/link";
import { BookmarkSimple, Lock, MapPin, User, UsersThree } from "@phosphor-icons/react";
import { AuthorizedMediaImage } from "@/components/ui/authorized-media-image";
import { formatExperienceDate } from "@/lib/date-time";
import { InterestIcon } from "@/lib/interests";
import { resolveApiMediaUrl } from "@/services/experiences";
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
      <div className="flex flex-1 flex-col justify-between gap-3 p-5 sm:p-6">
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
          <h3 className="text-lg font-bold tracking-[-0.02em] text-[var(--ink)] sm:text-xl">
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
}: {
  experience: PublicExperience;
  className?: string;
  onToggleSave?: (experience: PublicExperience) => void;
  saving?: boolean;
}) {
  const coverUrl = resolveApiMediaUrl(experience.coverImage?.url);
  const categoryName = experience.category?.name ?? "Activity";
  const townName = experience.location?.name ?? "North Bengal";
  const hostName =
    experience.host.displayName ||
    (experience.host.username ? `@${experience.host.username}` : "Local host");
  const experienceHref = `/experiences/${experience.slug}`;
  const hostHref = experience.host.username ? `/users/${experience.host.username}` : null;
  const confirmedCount = experience.confirmedCount ?? 0;
  const confirmedAvatars = experience.confirmedAvatars ?? [];
  const isFull =
    experience.remainingSpots === 0 ||
    (experience.maxCapacity !== null && confirmedCount >= experience.maxCapacity);

  let statusHint: string | null = null;
  let statusAccent = false;
  if (experience.isHost) {
    statusHint = "Hosting";
  } else if (experience.myParticipationStatus === "CONFIRMED") {
    statusHint = "Going";
    statusAccent = true;
  } else if (experience.myParticipationStatus === "PENDING") {
    statusHint = "Requested";
  } else if (isFull) {
    statusHint = "Full";
  } else if (confirmedCount > 0) {
    statusHint = experience.maxCapacity
      ? `${confirmedCount}/${experience.maxCapacity} going`
      : `${confirmedCount} going`;
  } else if (experience.maxCapacity) {
    statusHint = `${experience.maxCapacity} spots`;
  }

  return (
    <article className={`group flex flex-col gap-3 rounded-2xl ${className}`}>
      <Link
        href={experienceHref}
        className="block rounded-2xl transition-transform duration-200 active:scale-[0.985] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
      >
        <div className="relative aspect-[4/3] w-full overflow-hidden rounded-2xl bg-[var(--surface-subtle)] ring-1 ring-inset ring-black/5 dark:ring-white/10">
          {coverUrl && experience.community?.visibility === "PRIVATE" ? (
            <AuthorizedMediaImage
              apiPath={experience.coverImage?.url}
              alt={experience.title || categoryName}
              sizes="(max-width: 768px) 100vw, (max-width: 1200px) 50vw, 33vw"
              className="object-cover transition-transform duration-500 ease-out group-hover:scale-[1.03]"
              fallback={
                <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-[var(--surface-tint)] text-[var(--ink-muted)]">
                  <InterestIcon name={categoryName} className="h-8 w-8 text-[var(--accent)]" />
                  <span className="text-xs font-semibold text-[var(--ink-secondary)]">
                    {categoryName}
                  </span>
                </div>
              }
            />
          ) : coverUrl ? (
            <Image
              unoptimized
              src={coverUrl}
              alt={experience.title || categoryName}
              fill
              sizes="(max-width: 768px) 100vw, (max-width: 1200px) 50vw, 33vw"
              className="object-cover transition-transform duration-500 ease-out group-hover:scale-[1.03]"
            />
          ) : (
            <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-[var(--surface-tint)] text-[var(--ink-muted)]">
              <InterestIcon name={categoryName} className="h-8 w-8 text-[var(--accent)]" />
              <span className="text-xs font-semibold text-[var(--ink-secondary)]">
                {categoryName}
              </span>
            </div>
          )}
        </div>
      </Link>

      <div className="grid gap-1.5 px-0.5">
        <div className="flex items-center justify-between gap-2 text-xs font-medium text-[var(--ink-secondary)]">
          <div className="flex min-w-0 items-center gap-2">
            <span className="truncate">{formatExperienceDate(experience.startsAt)}</span>
            <span aria-hidden="true" className="text-[var(--ink-muted)]">
              ·
            </span>
            <span className="inline-flex shrink-0 items-center gap-1 text-[var(--ink-muted)]">
              <InterestIcon name={categoryName} className="h-3.5 w-3.5 text-[var(--accent)]" />
              <span>{categoryName}</span>
            </span>
          </div>

          {onToggleSave && (
            <button
              type="button"
              disabled={saving}
              aria-pressed={Boolean(experience.isSaved)}
              aria-label={experience.isSaved ? "Remove saved experience" : "Save experience"}
              onClick={() => onToggleSave(experience)}
              className={`-mr-1.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] ${
                experience.isSaved
                  ? "text-[var(--accent)] hover:bg-[var(--surface-subtle)]"
                  : "text-[var(--ink-muted)] hover:bg-[var(--surface-subtle)] hover:text-[var(--ink)]"
              }`}
            >
              <BookmarkSimple
                className="h-4 w-4"
                weight={experience.isSaved ? "fill" : "regular"}
                aria-hidden="true"
              />
            </button>
          )}
        </div>

        <Link
          href={experienceHref}
          className="block rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
        >
          <h3 className="line-clamp-2 text-[17px] font-bold tracking-[-0.02em] leading-snug text-[var(--ink)] transition-colors group-hover:text-[var(--accent)]">
            {experience.title || "Untitled experience"}
          </h3>
        </Link>

        {experience.community && (
          <Link
            href={`/communities/${experience.community.slug}`}
            className="inline-flex w-fit max-w-full items-center gap-1.5 text-xs font-semibold text-[var(--ink-secondary)] transition-colors hover:text-[var(--accent)]"
          >
            {experience.community.visibility === "PRIVATE" ? (
              <Lock className="h-3.5 w-3.5 shrink-0 text-[var(--ink-muted)]" weight="regular" aria-hidden="true" />
            ) : (
              <UsersThree className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]" weight="regular" aria-hidden="true" />
            )}
            <span className="truncate">{experience.community.name}</span>
          </Link>
        )}

        <div className="mt-0.5 flex items-center justify-between gap-3 text-xs text-[var(--ink-muted)]">
          <div className="flex min-w-0 items-center gap-2">
            <span className="inline-flex items-center gap-1 truncate">
              <MapPin className="h-3.5 w-3.5 shrink-0" weight="regular" aria-hidden="true" />
              <span className="truncate">{townName}</span>
            </span>
            {statusHint && (
              <>
                <span aria-hidden="true">·</span>
                <span className="inline-flex shrink-0 items-center gap-1.5">
                  {confirmedAvatars.length > 0 && (
                    <span className="flex -space-x-1.5" aria-hidden="true">
                      {confirmedAvatars.slice(0, 3).map((person, index) => (
                        <span
                          key={person.username ?? `${experience.id}-avatar-${index}`}
                          className="relative flex h-4 w-4 items-center justify-center overflow-hidden rounded-full bg-[var(--surface-tint)] ring-1 ring-[var(--surface)]"
                        >
                          {person.profileImageUrl ? (
                            <Image
                              unoptimized
                              referrerPolicy="no-referrer"
                              src={person.profileImageUrl}
                              alt=""
                              fill
                              className="object-cover"
                            />
                          ) : (
                            <User className="h-2.5 w-2.5" weight="regular" />
                          )}
                        </span>
                      ))}
                    </span>
                  )}
                  <span
                    className={
                      statusAccent
                        ? "font-semibold text-[var(--accent)]"
                        : isFull
                          ? "font-semibold text-[var(--ink-secondary)]"
                          : "font-medium text-[var(--ink-secondary)]"
                    }
                  >
                    {statusHint}
                  </span>
                </span>
              </>
            )}
          </div>

          {hostHref ? (
            <Link
              href={hostHref}
              className="inline-flex min-w-0 items-center gap-1.5 rounded-full py-0.5 transition-colors hover:text-[var(--ink)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
            >
              <span className="relative flex h-4 w-4 shrink-0 items-center justify-center overflow-hidden rounded-full bg-[var(--surface-tint)]">
                {experience.host.profileImageUrl ? (
                  <Image
                    unoptimized
                    referrerPolicy="no-referrer"
                    src={experience.host.profileImageUrl}
                    alt=""
                    fill
                    className="object-cover"
                  />
                ) : (
                  <User className="h-2.5 w-2.5" weight="regular" aria-hidden="true" />
                )}
              </span>
              <span className="truncate">{hostName}</span>
            </Link>
          ) : (
            <span className="inline-flex min-w-0 items-center gap-1.5">
              <span className="relative flex h-4 w-4 shrink-0 items-center justify-center overflow-hidden rounded-full bg-[var(--surface-tint)]">
                {experience.host.profileImageUrl ? (
                  <Image
                    unoptimized
                    referrerPolicy="no-referrer"
                    src={experience.host.profileImageUrl}
                    alt=""
                    fill
                    className="object-cover"
                  />
                ) : (
                  <User className="h-2.5 w-2.5" weight="regular" aria-hidden="true" />
                )}
              </span>
              <span className="truncate">{hostName}</span>
            </span>
          )}
        </div>
      </div>
    </article>
  );
}
