"use client";

import Image from "next/image";
import Link from "next/link";
import {
  ArrowLeft,
  CalendarBlank,
  CheckCircle,
  Compass,
  Lock,
  MapPin,
  Prohibit,
  User,
  UsersThree,
} from "@phosphor-icons/react";
import {
  ExperienceShareButton,
  LocalScheduleText,
} from "@/components/features/experience-detail-actions";
import { ExperienceParticipationPanel } from "@/components/features/experience-participation-panel";
import { ReportSheet } from "@/components/features/report-sheet";
import { AuthorizedMediaImage } from "@/components/ui/authorized-media-image";
import { resolveApiMediaUrl } from "@/services/experiences";
import type { PublicExperience } from "@/types/experience";

const typeLabels = {
  SPONTANEOUS: "Spontaneous",
  PLANNED: "Planned",
  ORGANIZED: "Organized",
} as const;

export function ExperienceDetailContent({ experience }: { experience: PublicExperience }) {
  const coverUrl = resolveApiMediaUrl(experience.coverImage?.url);
  const hostName =
    experience.host.displayName ||
    (experience.host.username ? `@${experience.host.username}` : "Unplan member");

  const isCancelled = experience.temporalState === "CANCELLED";
  const isCompleted = experience.temporalState === "COMPLETED";
  const isOngoing = experience.temporalState === "ONGOING";
  const isPrivateClub = experience.community?.visibility === "PRIVATE";

  return (
    <main className="mx-auto max-w-5xl px-4 pb-[calc(7rem+var(--safe-area-bottom))] pt-2 sm:px-6 sm:pt-5 lg:pb-20 lg:px-8">
      <div className="mb-2 flex items-center justify-between gap-2">
        <Link
          href={
            experience.community
              ? `/communities/${experience.community.slug}`
              : "/home/discover"
          }
          aria-label={experience.community ? `Back to ${experience.community.name}` : undefined}
          className="inline-flex min-h-11 min-w-0 items-center gap-1.5 text-sm font-semibold text-[var(--ink-secondary)] transition-colors hover:text-[var(--ink)]"
        >
          <ArrowLeft className="size-4 shrink-0" weight="regular" aria-hidden="true" />
          {experience.community ? (
            <>
              <span className="sm:hidden">Club</span>
              <span className="hidden min-w-0 [overflow-wrap:anywhere] sm:inline">{experience.community.name}</span>
            </>
          ) : <span>Discover</span>}
        </Link>

        <div className="flex shrink-0 items-center gap-1.5">
          {!experience.isHost && (
            <ReportSheet
              targetType="EXPERIENCE"
              targetId={experience.id}
              targetLabel="experience"
            />
          )}
          <ExperienceShareButton title={experience.title || "Unplan experience"} />
        </div>
      </div>

      {(isCancelled || isCompleted || isOngoing) && (
        <div
          role="status"
          className={`mb-4 flex items-center gap-2.5 rounded-xl px-4 py-3 text-sm font-semibold ${
            isCancelled
              ? "bg-[var(--danger-soft)] text-[var(--danger)]"
              : isOngoing
                ? "bg-[var(--success-soft)] text-[var(--success)]"
                : "bg-[var(--surface-subtle)] text-[var(--ink-secondary)]"
          }`}
        >
          {isCancelled ? (
            <Prohibit className="h-4 w-4 shrink-0" weight="fill" aria-hidden="true" />
          ) : (
            <CheckCircle className="h-4 w-4 shrink-0" weight="fill" aria-hidden="true" />
          )}
          <span>
            {isCancelled
              ? "Cancelled by host"
              : isOngoing
                ? "Happening right now"
                : "This experience has ended"}
          </span>
        </div>
      )}

      {/* Photography-first Hero Media */}
      <div className="relative -mx-4 aspect-[4/3] overflow-hidden bg-[var(--surface-subtle)] sm:mx-0 sm:aspect-[16/9] sm:rounded-2xl">
        {coverUrl && isPrivateClub ? (
          <AuthorizedMediaImage
            apiPath={experience.coverImage?.url}
            alt={experience.title || "Experience cover"}
            priority
            fallback={
              <div className="flex h-full w-full flex-col items-center justify-center gap-2.5 bg-[var(--surface-tint)] text-[var(--ink-muted)]">
                <Compass className="h-10 w-10 text-[var(--accent)]" weight="regular" aria-hidden="true" />
              </div>
            }
          />
        ) : coverUrl ? (
          <Image
            unoptimized
            src={coverUrl}
            alt={experience.title || "Experience cover"}
            fill
            priority
            className="object-cover"
          />
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center gap-2.5 bg-[var(--surface-tint)] text-[var(--ink-muted)]">
            <Compass className="h-10 w-10 text-[var(--accent)]" weight="regular" aria-hidden="true" />
            <span className="text-sm font-semibold text-[var(--ink-secondary)]">
              {experience.category?.name ?? "Local experience"}
            </span>
          </div>
        )}
      </div>

      <div className="mt-4 grid min-w-0 gap-6 lg:mt-8 lg:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)] lg:items-start lg:gap-12">
        <div className="divide-y divide-[var(--border)]">
          <header className="grid gap-2.5 pb-6">
            <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
              <span className="text-[var(--accent)]">
                {experience.category?.name ?? "Activity"}
              </span>
              <span aria-hidden="true" className="text-[var(--ink-muted)]">
                -
              </span>
              <span className="text-[var(--ink-muted)]">{typeLabels[experience.type]}</span>
            </div>

            <h1 className="text-2xl leading-tight font-bold tracking-tight [overflow-wrap:anywhere] sm:text-4xl">
              {experience.title}
            </h1>

            {experience.community && (
              <Link
                href={`/communities/${experience.community.slug}`}
                className="inline-flex min-h-11 w-fit max-w-full flex-wrap items-center gap-1.5 rounded-lg px-1 py-1.5 [overflow-wrap:anywhere] text-xs font-semibold text-[var(--ink-secondary)] transition-colors hover:text-[var(--accent)]"
              >
                {isPrivateClub ? (
                  <Lock className="h-3.5 w-3.5 text-[var(--accent)]" weight="fill" aria-hidden="true" />
                ) : (
                  <UsersThree className="h-3.5 w-3.5 text-[var(--accent)]" weight="fill" aria-hidden="true" />
                )}
                <span>{experience.community.name}</span>
                {isPrivateClub && <span className="text-[var(--ink-muted)]">· Private club</span>}
              </Link>
            )}

            <div className="mt-1 grid gap-1.5 text-sm text-[var(--ink-secondary)] lg:hidden">
              <p className="inline-flex items-center gap-2 font-medium text-[var(--ink)]">
                <CalendarBlank className="h-4 w-4 shrink-0 text-[var(--accent)]" weight="regular" aria-hidden="true" />
                <LocalScheduleText startsAt={experience.startsAt} endsAt={experience.endsAt} />
              </p>
              <p className="inline-flex items-center gap-2">
                <MapPin className="h-4 w-4 shrink-0 text-[var(--ink-muted)]" weight="regular" aria-hidden="true" />
                <span>
                  {experience.location
                    ? `${experience.location.name}, ${experience.location.district}`
                    : "North Bengal"}
                  {experience.destination ? ` · ${experience.destination}` : ""}
                </span>
              </p>
            </div>
          </header>

          {/* Host Row */}
          <section className="py-5">
            {experience.host.username ? (
              <Link
                href={`/users/${experience.host.username}`}
                className="group inline-flex items-center gap-3.5 rounded-2xl transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
              >
                <div className="relative flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-full bg-[var(--surface-tint)] text-[var(--ink-muted)]">
                  {experience.host.profileImageUrl ? (
                    <Image
                      unoptimized
                      referrerPolicy="no-referrer"
                      src={resolveApiMediaUrl(experience.host.profileImageUrl)!}
                      alt={hostName}
                      fill
                      className="object-cover"
                    />
                  ) : (
                    <User className="h-5 w-5" weight="regular" aria-hidden="true" />
                  )}
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-medium text-[var(--ink-muted)]">Hosted by</p>
                  <p className="text-sm font-bold [overflow-wrap:anywhere] text-[var(--ink)] transition-colors group-hover:text-[var(--accent)] sm:text-base">
                    {hostName}
                  </p>
                  <p className="font-mono text-xs text-[var(--ink-muted)]">
                    @{experience.host.username}
                  </p>
                </div>
              </Link>
            ) : (
              <div className="flex items-center gap-3.5">
                <div className="relative flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-full bg-[var(--surface-tint)] text-[var(--ink-muted)]">
                  {experience.host.profileImageUrl ? (
                    <Image
                      unoptimized
                      referrerPolicy="no-referrer"
                      src={resolveApiMediaUrl(experience.host.profileImageUrl)!}
                      alt={hostName}
                      fill
                      className="object-cover"
                    />
                  ) : (
                    <User className="h-5 w-5" weight="regular" aria-hidden="true" />
                  )}
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-medium text-[var(--ink-muted)]">Hosted by</p>
                  <p className="text-sm font-bold [overflow-wrap:anywhere] text-[var(--ink)] sm:text-base">
                    {hostName}
                  </p>
                </div>
              </div>
            )}
          </section>

          <section className="grid gap-2.5 py-6">
            <h2 className="text-base font-bold text-[var(--ink)]">About this plan</h2>
            <p className="max-w-[62ch] whitespace-pre-line text-[15px] leading-relaxed text-[var(--ink-secondary)] sm:text-base">
              {experience.description}
            </p>
          </section>

          {experience.requirements && (
            <section className="grid gap-2 py-6">
              <h2 className="text-base font-bold text-[var(--ink)]">Good to know</h2>
              <p className="max-w-[62ch] whitespace-pre-line text-[15px] leading-relaxed text-[var(--ink-secondary)]">
                {experience.requirements}
              </p>
            </section>
          )}

          <section className="grid gap-1.5 py-6 text-xs leading-relaxed text-[var(--ink-muted)]">
            <p className="font-semibold text-[var(--ink-secondary)]">Personal safety reminder</p>
            <p>
              Hosts are fellow community members and are not individually verified by Unplan. Always make your own personal safety arrangements when meeting people in person and read our{" "}
              <Link href="/guidelines" className="font-semibold text-[var(--accent)] hover:underline">
                Community & Safety Guidelines
              </Link>
              .
            </p>
          </section>
        </div>

        <ExperienceParticipationPanel experience={experience} />
      </div>
    </main>
  );
}
