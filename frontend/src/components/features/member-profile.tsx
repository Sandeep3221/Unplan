"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import {
  Bell,
  EnvelopeSimple,
  MapPin,
  PencilSimple,
  ShieldWarning,
  SignOut,
  SlidersHorizontal,
  User,
} from "@phosphor-icons/react";
import { Button, buttonClasses } from "@/components/ui/button";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { InterestIcon } from "@/lib/interests";
import { notifyMessagesUpdated } from "@/lib/realtime/client";
import { listBlockedUsers, unblockUser } from "@/services/messaging";
import type { BlockedUserItem } from "@/types/messaging";
import type { Profile } from "@/types/profile";

export function MemberProfile({
  profile,
  onEdit,
  signingOut,
  onLogout,
}: {
  profile: Profile;
  onEdit: () => void;
  signingOut: boolean;
  onLogout: () => void;
}) {
  const [imgFailed, setImgFailed] = useState(false);
  const [blockedState, setBlockedState] = useState<"loading" | "error" | "success">("loading");
  const [blockedError, setBlockedError] = useState("");
  const [blockedUsers, setBlockedUsers] = useState<BlockedUserItem[]>([]);
  const [unblockingId, setUnblockingId] = useState<string | null>(null);
  const [blockedReload, setBlockedReload] = useState(0);

  useEffect(() => {
    let active = true;
    listBlockedUsers()
      .then((items) => {
        if (!active) return;
        setBlockedUsers(items);
        setBlockedError("");
        setBlockedState("success");
      })
      .catch((err) => {
        if (!active) return;
        setBlockedUsers([]);
        setBlockedError(err instanceof Error ? err.message : "Unable to load blocked accounts.");
        setBlockedState("error");
      });
    return () => {
      active = false;
    };
  }, [blockedReload]);

  async function handleUnblock(userId: string) {
    if (unblockingId) return;
    setUnblockingId(userId);
    setBlockedError("");
    try {
      await unblockUser(userId);
      setBlockedUsers((prev) => prev.filter((item) => item.user.id !== userId));
      notifyMessagesUpdated();
    } catch (err) {
      setBlockedError(err instanceof Error ? err.message : "Could not unblock user.");
    } finally {
      setUnblockingId(null);
    }
  }

  return (
    <article className="mx-auto max-w-2xl">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-5">
        <div className="flex min-w-0 items-center gap-3">
          <div className="relative flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-full bg-[var(--surface-tint)] text-[var(--ink-muted)] sm:size-16">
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
              <User className="size-6" weight="regular" aria-hidden="true" />
            )}
          </div>

          <div className="grid min-w-0 gap-1">
            <h1 className="text-xl leading-tight font-bold tracking-tight [overflow-wrap:anywhere] sm:text-2xl">
              {profile.displayName || "Unplan member"}
            </h1>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-[var(--ink-secondary)]">
              {profile.username && (
                <span className="text-xs text-[var(--ink-muted)] [overflow-wrap:anywhere]">
                  @{profile.username}
                </span>
              )}
              {profile.location?.name && (
                <span className="inline-flex items-center gap-1">
                  <MapPin className="size-3.5 shrink-0 text-[var(--accent)]" weight="fill" aria-hidden="true" />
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
        <section className="grid gap-2 py-4">
          <h2 className="text-sm font-semibold">
            About
          </h2>
          <p className="max-w-[58ch] text-sm leading-relaxed text-[var(--ink-secondary)] [overflow-wrap:anywhere]">
            {profile.bio || "Add a short bio to let neighbours know what you enjoy doing."}
          </p>
        </section>

        <section className="grid gap-3 py-4">
          <h2 className="text-sm font-semibold">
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

        <section className="grid gap-2 py-4">
          <h2 className="text-sm font-semibold">
            Account email
          </h2>
          <p className="inline-flex items-center gap-2 text-sm text-[var(--ink-secondary)]">
            <EnvelopeSimple className="size-4 shrink-0 text-[var(--ink-muted)]" weight="regular" aria-hidden="true" />
            <span className="min-w-0 [overflow-wrap:anywhere]">{profile.email}</span>
          </p>
        </section>

        <section className="flex flex-wrap items-center justify-between gap-3 py-4">
          <div>
            <h2 className="text-sm font-semibold">
              Notifications
            </h2>
          </div>
          <Link
            href="/notifications/settings"
            className={buttonClasses({ variant: "secondary", size: "sm" })}
          >
            <Bell className="h-4 w-4" weight="regular" aria-hidden="true" />
            <span>Preferences</span>
          </Link>
        </section>

        <section className="flex flex-wrap items-center justify-between gap-3 py-4">
          <div>
            <h2 className="text-sm font-semibold">
              Trust & safety
            </h2>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/safety"
              className={buttonClasses({ variant: "secondary", size: "sm" })}
            >
              <ShieldWarning className="h-4 w-4" weight="regular" aria-hidden="true" />
              <span>Safety & appeals</span>
            </Link>
            <Link
              href="/guidelines"
              className={buttonClasses({ variant: "ghost", size: "sm" })}
            >
              <span>Guidelines</span>
            </Link>
          </div>
        </section>

        <section className="grid gap-1 py-4" aria-label="Account settings">
          <h2 className="text-sm font-semibold">Account settings</h2>
          <ThemeToggle showLabel className="w-fit px-2" />
          {profile.role && profile.role !== "USER" && (
            <Link href="/admin" className="inline-flex min-h-11 w-fit items-center gap-2.5 rounded-lg px-2 text-sm font-medium text-[var(--ink-secondary)] hover:bg-[var(--surface-subtle)]">
              <SlidersHorizontal className="size-4" aria-hidden="true" />
              Admin console
            </Link>
          )}
          <button type="button" onClick={onLogout} disabled={signingOut}
            className="inline-flex min-h-11 w-fit items-center gap-2.5 rounded-lg px-2 text-sm font-semibold text-[var(--danger)] hover:bg-[var(--danger-soft)] disabled:opacity-50">
            <SignOut className="size-4" aria-hidden="true" />
            {signingOut ? "Signing out..." : "Sign out"}
          </button>
        </section>

        <section className="grid gap-3 py-4">
          <h2 className="text-sm font-semibold">
            Blocked accounts
          </h2>

          {blockedState === "loading" && (
            <div className="h-12 w-full animate-pulse rounded-xl bg-[var(--surface-subtle)]" />
          )}

          {blockedState === "error" && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[var(--danger-soft)] px-3.5 py-2.5 text-xs text-[var(--danger)]">
              <span>{blockedError}</span>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => {
                  setBlockedState("loading");
                  setBlockedReload((n) => n + 1);
                }}
              >
                Retry
              </Button>
            </div>
          )}

          {blockedState === "success" && blockedError && (
            <p role="alert" className="text-xs font-medium text-[var(--danger)]">
              {blockedError}
            </p>
          )}

          {blockedState === "success" && blockedUsers.length === 0 && (
            <p className="text-sm text-[var(--ink-muted)]">
              You have not blocked anyone.
            </p>
          )}

          {blockedState === "success" && blockedUsers.length > 0 && (
            <div className="divide-y divide-[var(--border)] rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-4">
              {blockedUsers.map((entry) => {
                const name =
                  entry.user.displayName ||
                  (entry.user.username ? `@${entry.user.username}` : "Member");
                return (
                  <div
                    key={entry.user.id}
                    className="flex items-center justify-between gap-3 py-3"
                  >
                    <div className="min-w-0">
                      {entry.user.username ? (
                        <Link
                          href={`/users/${entry.user.username}`}
                          className="block truncate text-sm font-bold text-[var(--ink)] hover:text-[var(--accent)]"
                        >
                          {name}
                        </Link>
                      ) : (
                        <p className="truncate text-sm font-bold text-[var(--ink)]">{name}</p>
                      )}
                      {entry.user.username && (
                        <p className="truncate font-mono text-xs text-[var(--ink-muted)]">
                          @{entry.user.username}
                        </p>
                      )}
                    </div>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      busy={unblockingId === entry.user.id}
                      onClick={() => void handleUnblock(entry.user.id)}
                    >
                      <ShieldWarning className="h-3.5 w-3.5" weight="regular" aria-hidden="true" />
                      <span>Unblock</span>
                    </Button>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </article>
  );
}
