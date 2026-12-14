"use client";

import Image from "next/image";
import { useState } from "react";
import { EnvelopeSimple, MapPin, PencilSimple, User } from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import { InterestIcon } from "@/lib/interests";
import type { Profile } from "@/types/profile";

export function MemberProfile({
  profile,
  onEdit,
}: {
  profile: Profile;
  onEdit: () => void;
}) {
  const [imgFailed, setImgFailed] = useState(false);

  return (
    <article className="mx-auto max-w-2xl">
      <div className="flex flex-col gap-5 pb-7 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-4">
          <div className="relative flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-full bg-[var(--surface-tint)] text-[var(--ink-muted)] ring-1 ring-[var(--border)]">
            {profile.profileImageUrl && !imgFailed ? (
              <Image
                unoptimized
                referrerPolicy="no-referrer"
                src={profile.profileImageUrl}
                alt={profile.displayName || "Profile avatar"}
                fill
                onError={() => setImgFailed(true)}
                className="object-cover"
              />
            ) : (
              <User className="h-9 w-9" weight="regular" aria-hidden="true" />
            )}
          </div>

          <div className="grid min-w-0 gap-1">
            <h1 className="truncate text-2xl font-extrabold tracking-[-0.03em] text-[var(--ink)] sm:text-3xl">
              {profile.displayName || "Unplan member"}
            </h1>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-[var(--ink-secondary)]">
              {profile.username && (
                <span className="font-mono text-xs text-[var(--ink-muted)]">
                  @{profile.username}
                </span>
              )}
              {profile.location?.name && (
                <span className="inline-flex items-center gap-1">
                  <MapPin className="h-3.5 w-3.5 text-[var(--accent)]" weight="fill" aria-hidden="true" />
                  {profile.location.name}
                </span>
              )}
            </div>
          </div>
        </div>

        <Button type="button" variant="secondary" size="sm" onClick={onEdit} className="self-start sm:self-center">
          <PencilSimple className="h-4 w-4" weight="regular" aria-hidden="true" />
          <span>Edit profile</span>
        </Button>
      </div>

      <div className="divide-y divide-[var(--border)] border-t border-[var(--border)]">
        <section className="grid gap-2 py-6">
          <h2 className="text-xs font-bold uppercase tracking-wider text-[var(--ink-muted)]">
            About
          </h2>
          <p className="max-w-[58ch] text-[15px] leading-relaxed text-[var(--ink-secondary)]">
            {profile.bio || "Add a short bio to let neighbours know what you enjoy doing."}
          </p>
        </section>

        <section className="grid gap-3 py-6">
          <h2 className="text-xs font-bold uppercase tracking-wider text-[var(--ink-muted)]">
            Interests
          </h2>
          {profile.interests.length > 0 ? (
            <div className="flex flex-wrap gap-2">
              {profile.interests.map((row) => (
                <span
                  key={row.interest.id}
                  className="inline-flex items-center gap-2 rounded-full bg-[var(--surface-subtle)] px-3.5 py-1.5 text-sm font-semibold text-[var(--ink)]"
                >
                  <InterestIcon name={row.interest.name} className="h-4 w-4 text-[var(--accent)]" />
                  <span>{row.interest.name}</span>
                </span>
              ))}
            </div>
          ) : (
            <p className="text-sm text-[var(--ink-muted)]">No interests selected yet.</p>
          )}
        </section>

        <section className="grid gap-2 py-6">
          <h2 className="text-xs font-bold uppercase tracking-wider text-[var(--ink-muted)]">
            Account email
          </h2>
          <p className="inline-flex items-center gap-2 text-sm text-[var(--ink-secondary)]">
            <EnvelopeSimple className="h-4 w-4 text-[var(--ink-muted)]" weight="regular" aria-hidden="true" />
            <span>{profile.email}</span>
          </p>
        </section>
      </div>
    </article>
  );
}
