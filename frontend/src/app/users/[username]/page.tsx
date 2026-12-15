import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import { ArrowLeft, CalendarBlank, MapPin, User, UsersThree } from "@phosphor-icons/react/ssr";
import { LiveExperienceCard } from "@/components/features/experience-card";
import { PublicProfileActions } from "@/components/features/public-profile-actions";
import { PublicNav } from "@/components/features/landing/public-nav";
import { Brand } from "@/components/layout/brand";
import { apiBaseUrl, resolveApiMediaUrl } from "@/lib/api";
import { InterestIcon } from "@/lib/interests";
import type { PublicUserProfile } from "@/types/experience";

const fetchPublicProfile = cache(async (username: string): Promise<PublicUserProfile | null> => {
  try {
    const response = await fetch(`${apiBaseUrl}/users/${encodeURIComponent(username)}`, {
      cache: "no-store",
    });
    if (!response.ok) return null;
    const json = (await response.json()) as { success: boolean; data?: PublicUserProfile };
    return json.success && json.data ? json.data : null;
  } catch {
    return null;
  }
});

export async function generateMetadata({
  params,
}: {
  params: Promise<{ username: string }>;
}): Promise<Metadata> {
  const { username } = await params;
  const profile = await fetchPublicProfile(username);
  if (!profile) {
    return {
      title: "Member not found - Unplan", robots: { index: false },
    };
  }
  const name = profile.displayName || `@${profile.username}`;
  const locationText = profile.location ? ` in ${profile.location.name}` : "";
  const description =
    profile.bio?.trim() || `${name}${locationText} hosts local real-world experiences on Unplan.`;

  return {
    title: `${name} (@${profile.username}) - Unplan`,
    description,
    alternates: { canonical: "/users/" + encodeURIComponent(profile.username) },
    openGraph: {
      url: "/users/" + encodeURIComponent(profile.username),
      title: `${name} on Unplan`,
      description,
      images: profile.profileImageUrl ? [{ url: profile.profileImageUrl }] : undefined,
    },
  };
}

export default async function PublicUserProfilePage({
  params,
}: {
  params: Promise<{ username: string }>;
}) {
  const { username } = await params;
  const profile = await fetchPublicProfile(username);
  if (!profile) {
    notFound();
  }

  const displayName = profile.displayName || `@${profile.username}`;

  return (
    <div className="min-h-[100dvh] bg-[var(--canvas)] text-[var(--ink)]">
      <PublicNav />

      <main className="mx-auto max-w-5xl px-4 pt-6 pb-20 sm:px-6 lg:px-8">
        <div className="mb-6">
          <Link
            href="/home/discover"
            className="inline-flex h-10 items-center gap-2 rounded-full border border-[var(--border)] bg-[var(--surface)] px-4 text-sm font-semibold text-[var(--ink)] transition-colors hover:border-[var(--border-strong)]"
          >
            <ArrowLeft className="h-4 w-4" weight="regular" aria-hidden="true" />
            <span>Explore plans</span>
          </Link>
        </div>

        {/* Profile identity header */}
        <section className="flex flex-col gap-6 border-b border-[var(--border)] pb-8 sm:flex-row sm:items-start sm:gap-8">
          <div className="relative flex h-24 w-24 shrink-0 items-center justify-center overflow-hidden rounded-full bg-[var(--surface-tint)] ring-1 ring-inset ring-black/5 sm:h-28 sm:w-28 dark:ring-white/10">
            {profile.profileImageUrl ? (
              <Image
                unoptimized
                referrerPolicy="no-referrer"
                src={profile.profileImageUrl}
                alt={displayName}
                fill
                className="object-cover"
              />
            ) : (
              <User className="h-10 w-10 text-[var(--ink-muted)]" weight="regular" aria-hidden="true" />
            )}
          </div>

          <div className="min-w-0 flex-1 space-y-3">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <h1 className="text-2xl leading-tight font-bold tracking-tight [overflow-wrap:anywhere] text-[var(--ink)] sm:text-3xl">
                  {displayName}
                </h1>
                <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-[var(--ink-muted)]">
                  <span>@{profile.username}</span>
                  {profile.location && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1 text-[var(--ink-secondary)]">
                        <MapPin className="h-4 w-4 shrink-0" weight="regular" aria-hidden="true" />
                        <span>
                          {profile.location.name}, {profile.location.state}
                        </span>
                      </span>
                    </>
                  )}
                </div>
              </div>

              <PublicProfileActions username={profile.username} />
            </div>

            {profile.bio && (
              <p className="max-w-2xl text-sm leading-relaxed text-[var(--ink-secondary)] sm:text-base">
                {profile.bio}
              </p>
            )}

            {profile.interests.length > 0 && (
              <div className="flex flex-wrap gap-2 pt-1">
                {profile.interests.map((interest) => (
                  <span
                    key={interest.id}
                    className="inline-flex items-center gap-1.5 rounded-full bg-[var(--surface-subtle)] px-3 py-1.5 text-xs font-medium text-[var(--ink-secondary)]"
                  >
                    <InterestIcon
                      name={interest.name}
                      className="h-3.5 w-3.5 text-[var(--accent)]"
                    />
                    <span>{interest.name}</span>
                  </span>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* Hosted published experiences */}
        <section className="pt-8">
          <div className="mb-5 flex items-baseline justify-between gap-4">
            <h2 className="text-lg font-bold tracking-[-0.02em] text-[var(--ink)] sm:text-xl">
              Hosted experiences
            </h2>
            <span className="text-xs font-medium text-[var(--ink-muted)]">
              {profile.hostedExperiences.length}{" "}
              {profile.hostedExperiences.length === 1 ? "upcoming plan" : "upcoming plans"}
            </span>
          </div>

          {profile.hostedExperiences.length === 0 ? (
            <div className="flex flex-col items-start gap-2 rounded-2xl border border-dashed border-[var(--border)] bg-[var(--surface)] px-5 py-8">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--surface-tint)] text-[var(--ink-muted)]">
                <CalendarBlank className="h-5 w-5" weight="regular" aria-hidden="true" />
              </div>
              <p className="text-sm font-semibold text-[var(--ink)]">
                No upcoming hosted plans right now
              </p>
              <p className="text-xs text-[var(--ink-muted)]">
                Check back soon or discover other activities happening across North Bengal.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-x-6 gap-y-8 sm:grid-cols-2 lg:grid-cols-3">
              {profile.hostedExperiences.map((exp) => (
                <LiveExperienceCard key={exp.id} experience={exp} />
              ))}
            </div>
          )}
        </section>

        {/* Public communities */}
        {profile.publicCommunities && profile.publicCommunities.length > 0 && (
          <section className="border-t border-[var(--border)] pt-8">
            <div className="mb-5 flex items-baseline justify-between gap-4">
              <h2 className="text-lg font-bold tracking-[-0.02em] text-[var(--ink)] sm:text-xl">
                Public communities
              </h2>
              <span className="text-xs font-medium text-[var(--ink-muted)]">
                {profile.publicCommunities.length}{" "}
                {profile.publicCommunities.length === 1 ? "club" : "clubs"}
              </span>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {profile.publicCommunities.map((club) => {
                const avatarSrc = resolveApiMediaUrl(club.avatarUrl);
                return (
                  <Link
                    key={club.id}
                    href={`/communities/${club.slug}`}
                    className="flex items-center gap-3.5 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 transition-colors hover:border-[var(--border-strong)]"
                  >
                    <div className="relative flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-full bg-[var(--surface-tint)]">
                      {avatarSrc ? (
                        <Image unoptimized src={avatarSrc} alt={club.name} fill className="object-cover" />
                      ) : (
                        <UsersThree className="h-5 w-5 text-[var(--accent)]" weight="regular" aria-hidden="true" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="[overflow-wrap:anywhere] text-sm font-bold text-[var(--ink)]">{club.name}</p>
                      <p className="mt-0.5 truncate text-xs text-[var(--ink-muted)]">
                        {club.location.name} · {club.activeMemberCount}{" "}
                        {club.activeMemberCount === 1 ? "member" : "members"}
                      </p>
                    </div>
                  </Link>
                );
              })}
            </div>
          </section>
        )}
      </main>

      <footer className="border-t border-[var(--border)] bg-[var(--surface)] py-8">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <Brand />
          <p className="text-xs text-[var(--ink-muted)]">
            Real-world social experiences across North Bengal.
          </p>
        </div>
      </footer>
    </div>
  );
}
