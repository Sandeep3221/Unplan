"use client";

import Image from "next/image";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { ArrowLeft, Camera, CheckCircle, MapPin, User, WarningCircle } from "@phosphor-icons/react";
import { account } from "@/services/account";
import { resolveApiMediaUrl } from "@/lib/api";
import { shrinkPhoto } from "@/lib/shrink-photo";
import { Button } from "@/components/ui/button";
import { Field, inputBaseClasses } from "@/components/ui/field";
import { InterestIcon } from "@/lib/interests";
import { useProfileOptions } from "@/hooks/member-queries";
import type { Profile } from "@/types/profile";

const maxPhotoBytes = 5 * 1024 * 1024;

export function ProfileEditor({
  profile,
  onSave,
  onCancel,
}: {
  profile: Profile;
  onSave: (profile: Profile) => void;
  onCancel?: () => void;
}) {
  const [name, setName] = useState(profile.displayName ?? "");
  const [username, setUsername] = useState(profile.username ?? "");
  const [locationId, setLocationId] = useState(profile.location?.id ?? "");
  const [interestIds, setInterestIds] = useState<string[]>(
    profile.interests.map((row) => row.interest.id)
  );
  const [bio, setBio] = useState(profile.bio ?? "");
  // Undefined keeps the current photo and null removes it.
  const [photo, setPhoto] = useState<{ file: File; preview: string } | null>();
  const [previewBroken, setPreviewBroken] = useState(false);
  const photoInput = useRef<HTMLInputElement>(null);
  const options = useProfileOptions();
  const choices = options.data;
  const [formMessage, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const message = formMessage || (options.isError ? "Unable to load profile options." : "");

  useEffect(() => () => {
    if (photo) URL.revokeObjectURL(photo.preview);
  }, [photo]);

  async function choosePhoto(file: File | undefined) {
    if (photoInput.current) photoInput.current.value = "";
    if (!file) return;
    setMessage("");
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setMessage("Choose a JPEG, PNG, or WebP photo.");
      return;
    }
    const smaller = await shrinkPhoto(file, 1024);
    if (smaller.size > maxPhotoBytes) {
      setMessage("Choose a photo of 5 MB or less.");
      return;
    }
    setPreviewBroken(false);
    setPhoto({ file: smaller, preview: URL.createObjectURL(smaller) });
  }

  function toggleInterest(id: string, checked: boolean) {
    setMessage("");
    if (checked) {
      if (interestIds.length >= 12) {
        setMessage("You can choose up to 12 interests.");
        return;
      }
      setInterestIds([...interestIds, id]);
    } else {
      setInterestIds(interestIds.filter((item) => item !== id));
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setMessage("");

    try {
      const result = await account<{ available: boolean }>(
        "/username?username=" + encodeURIComponent(username)
      );
      if (!result.available) throw Error("That username is already taken.");
      if (!interestIds.length) throw Error("Choose at least one interest.");

      let saved = await account<Profile>("/me", {
        method: "PATCH",
        body: JSON.stringify({
          displayName: name,
          username,
          locationId,
          interestIds,
          bio: bio || null,
        }),
      });
      if (photo) {
        const body = new FormData();
        body.append("image", photo.file);
        saved = await account<Profile>("/avatar", { method: "PUT", body });
      } else if (photo === null && profile.profileImageUrl) {
        saved = await account<Profile>("/avatar", { method: "DELETE" });
      }
      onSave(saved);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Unable to save your profile.");
    } finally {
      setBusy(false);
    }
  }

  const optionsReady = Boolean(choices?.locations.length && choices?.interests.length);
  const photoUrl = previewBroken ? null : photo ? photo.preview : photo === null ? null : resolveApiMediaUrl(profile.profileImageUrl);

  return (
    <form
      onSubmit={submit}
      className="mx-auto max-w-2xl pb-6 sm:rounded-2xl sm:border sm:border-[var(--border)] sm:bg-[var(--surface)] sm:p-7"
    >
      <div className="flex items-center justify-between gap-4 border-b border-[var(--border)] pb-4">
        <h1 className="text-2xl font-bold tracking-tight text-[var(--ink)] sm:text-3xl">
          Edit profile
        </h1>
        {onCancel && (
          <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
            <ArrowLeft className="h-4 w-4" weight="regular" aria-hidden="true" />
            <span>Back</span>
          </Button>
        )}
      </div>

      <div className="mt-6 grid gap-6">
        <div className="flex items-center gap-4">
          <div className="relative flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-full bg-[var(--surface-tint)] text-[var(--ink-muted)] ring-1 ring-[var(--border)]">
            {photoUrl ? (
              <Image
                unoptimized
                referrerPolicy="no-referrer"
                src={photoUrl}
                alt="Profile photo"
                fill
                onError={() => setPreviewBroken(true)}
                className="object-cover"
              />
            ) : (
              <User className="h-7 w-7" weight="regular" aria-hidden="true" />
            )}
          </div>
          <div className="grid min-w-0 gap-1">
            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={photoInput}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                aria-label="Profile photo file"
                className="hidden"
                onChange={(e) => void choosePhoto(e.target.files?.[0])}
              />
              <Button type="button" variant="secondary" size="sm" disabled={busy} onClick={() => photoInput.current?.click()}>
                <Camera className="size-4" weight="regular" aria-hidden="true" />
                <span>{photoUrl ? "Change photo" : "Upload photo"}</span>
              </Button>
              {photoUrl && (
                <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={() => setPhoto(null)}>
                  Remove
                </Button>
              )}
            </div>
            <p className="text-xs text-[var(--ink-muted)]">JPEG, PNG, or WebP. Saved when you save your profile.</p>
          </div>
        </div>

        <div className="grid gap-5 sm:grid-cols-2">
          <Field
            label="Display name"
            required
            maxLength={80}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <Field
            label="Username"
            required
            pattern="[a-z0-9_]{3,30}"
            minLength={3}
            maxLength={30}
            value={username}
            onChange={(e) => setUsername(e.target.value.toLowerCase())}
            helperText="3-30 lowercase letters, numbers, or underscores."
          />
        </div>

        <div className="grid gap-1.5">
          <label htmlFor="profile-location" className="text-sm font-semibold text-[var(--ink)]">
            Home town
          </label>
          <div className="relative">
            <MapPin
              className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--ink-muted)]"
              weight="regular"
              aria-hidden="true"
            />
            <select
              id="profile-location"
              required
              value={locationId}
              onChange={(e) => setLocationId(e.target.value)}
              className={`${inputBaseClasses} pl-10`}
            >
              <option value="">Choose your town</option>
              {choices?.locations.map((item) => (
                <option value={item.id} key={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid gap-1.5">
          <div className="flex items-center justify-between">
            <label htmlFor="profile-bio" className="text-sm font-semibold text-[var(--ink)]">
              Bio
            </label>
            <span className="font-mono text-xs text-[var(--ink-muted)]">{bio.length}/300</span>
          </div>
          <textarea
            id="profile-bio"
            maxLength={300}
            rows={3}
            placeholder="Tell neighbours what you enjoy doing outdoors."
            value={bio}
            onChange={(e) => setBio(e.target.value)}
            className={`${inputBaseClasses} min-h-[92px] resize-y`}
          />
        </div>

        <fieldset className="grid gap-3">
          <div className="flex items-center justify-between text-xs font-medium text-[var(--ink-muted)]">
            <legend className="text-sm font-semibold text-[var(--ink)]">Interests</legend>
            <span>{interestIds.length} of 12 selected</span>
          </div>
          {!choices ? (
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {[1, 2, 3, 4, 5, 6].map((skeleton) => (
                <div
                  key={skeleton}
                  className="h-11 animate-pulse rounded-xl bg-[var(--surface-subtle)]"
                />
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {choices.interests.map((item) => {
                const selected = interestIds.includes(item.id);
                const atLimit = interestIds.length >= 12 && !selected;
                return (
                  <label
                    key={item.id}
                    className={`flex min-h-[44px] items-center gap-2 rounded-xl border px-3 py-2 text-[13px] font-semibold transition-all duration-150 ${
                      atLimit
                        ? "cursor-not-allowed border-[var(--border)] bg-[var(--surface-subtle)] opacity-50"
                        : selected
                        ? "cursor-pointer border-[var(--ink)] bg-[var(--ink)] text-[var(--canvas)]"
                        : "cursor-pointer border-[var(--border)] bg-[var(--surface)] text-[var(--ink-secondary)] hover:border-[var(--border-strong)]"
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={selected}
                      disabled={atLimit}
                      onChange={(e) => toggleInterest(item.id, e.target.checked)}
                      className="sr-only"
                    />
                    <InterestIcon
                      name={item.name}
                      className={`h-4 w-4 ${
                        selected ? "text-[var(--accent)]" : "text-[var(--ink-muted)]"
                      }`}
                    />
                    <span className="truncate">{item.name}</span>
                    {selected && (
                      <CheckCircle
                        className="ml-auto h-3.5 w-3.5 shrink-0 text-[var(--accent)]"
                        weight="fill"
                        aria-hidden="true"
                      />
                    )}
                  </label>
                );
              })}
            </div>
          )}
        </fieldset>

        {message && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-xl border border-[var(--danger)]/30 bg-[var(--danger-soft)] px-3.5 py-3 text-sm font-medium text-[var(--danger)]"
          >
            <WarningCircle className="mt-0.5 h-4 w-4 shrink-0" weight="fill" aria-hidden="true" />
            <span>{message}</span>
          </div>
        )}

        {!choices && message && (
          <div>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => {
                setMessage("");
                void options.refetch();
              }}
            >
              Retry loading options
            </Button>
          </div>
        )}

        <div className="sticky bottom-(--member-nav-height) -mx-4 mt-5 flex flex-wrap items-center justify-end gap-1.5 border-t border-[var(--border)] bg-[var(--canvas)] px-4 py-2 md:static md:mx-0 md:bg-transparent md:px-0 md:pb-0 md:pt-5 [@media(max-height:32rem)]:static">
          {onCancel && (
            <Button type="button" variant="secondary" size="md" disabled={busy} onClick={onCancel}>
              Cancel
            </Button>
          )}
          <Button type="submit" variant="primary" size="md" busy={busy} disabled={!optionsReady}>
            {busy ? "Saving..." : "Save profile"}
          </Button>
        </div>
      </div>
    </form>
  );
}
