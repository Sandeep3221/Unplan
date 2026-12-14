"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import {
  ArrowLeft,
  CheckCircle,
  Globe,
  Image as ImageIcon,
  Lock,
  UploadSimple,
  UsersThree,
  WarningCircle,
} from "@phosphor-icons/react";
import { Button, buttonClasses } from "@/components/ui/button";
import { Field, inputBaseClasses } from "@/components/ui/field";
import { InterestIcon } from "@/lib/interests";
import { createCommunity, uploadCommunityImage } from "@/services/communities";
import { getCategories, getPublicLocations } from "@/services/experiences";
import type { CommunityDetail, CommunityVisibility } from "@/types/community";
import type { CategoryOption, LocationOption } from "@/types/experience";
import type { Profile } from "@/types/profile";

const ALLOWED_IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

export function CommunityCreateForm({ profile }: { profile: Profile }) {
  const [categories, setCategories] = useState<CategoryOption[]>([]);
  const [locations, setLocations] = useState<LocationOption[]>([]);
  const [loadingCatalog, setLoadingCatalog] = useState(true);

  const [name, setName] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [locationId, setLocationId] = useState(profile.location?.id ?? "");
  const [visibility, setVisibility] = useState<CommunityVisibility>("PUBLIC");
  const [description, setDescription] = useState("");
  const [guidelines, setGuidelines] = useState("");

  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [avatarPreview, setAvatarPreview] = useState<string | null>(null);
  const [coverFile, setCoverFile] = useState<File | null>(null);
  const [coverPreview, setCoverPreview] = useState<string | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [statusNote, setStatusNote] = useState("");
  const [error, setError] = useState("");
  const [createdClub, setCreatedClub] = useState<CommunityDetail | null>(null);

  useEffect(() => {
    let active = true;
    Promise.all([getCategories(), getPublicLocations()])
      .then(([cats, locs]) => {
        if (!active) return;
        setCategories(cats);
        setLocations(locs);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : "Could not load options.");
      })
      .finally(() => {
        if (active) setLoadingCatalog(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    return () => {
      if (avatarPreview) URL.revokeObjectURL(avatarPreview);
    };
  }, [avatarPreview]);

  useEffect(() => {
    return () => {
      if (coverPreview) URL.revokeObjectURL(coverPreview);
    };
  }, [coverPreview]);

  function handleSelectImage(kind: "avatar" | "cover", file: File | null) {
    if (!file) return;
    if (!ALLOWED_IMAGE_TYPES.has(file.type)) {
      setError("Images must be JPEG, PNG, or WebP files.");
      return;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      setError("Each image must be 5 MB or smaller.");
      return;
    }
    setError("");
    const preview = URL.createObjectURL(file);
    if (kind === "avatar") {
      setAvatarFile(file);
      setAvatarPreview(preview);
    } else {
      setCoverFile(file);
      setCoverPreview(preview);
    }
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (submitting) return;
    setError("");

    if (name.trim().length < 3) {
      setError("Community name must be at least 3 characters.");
      return;
    }
    if (!categoryId) {
      setError("Choose a primary category.");
      return;
    }
    if (!locationId) {
      setError("Select a home town.");
      return;
    }
    if (description.trim().length < 10) {
      setError("Description must be at least 10 characters.");
      return;
    }

    setSubmitting(true);
    setStatusNote("Creating community...");
    try {
      let club = await createCommunity({
        name: name.trim(),
        description: description.trim(),
        categoryId,
        locationId,
        visibility,
        guidelines: guidelines.trim() || null,
      });

      if (avatarFile) {
        setStatusNote("Uploading club avatar...");
        club = await uploadCommunityImage(club.id, "avatar", avatarFile);
      }
      if (coverFile) {
        setStatusNote("Uploading cover photo...");
        club = await uploadCommunityImage(club.id, "cover", coverFile);
      }

      setCreatedClub(club);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create community.");
    } finally {
      setSubmitting(false);
      setStatusNote("");
    }
  }

  if (createdClub) {
    return (
      <div className="mx-auto max-w-lg py-6 sm:py-10">
        <div className="rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-6 text-center shadow-[var(--shadow-card)] sm:p-8">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--success-soft)] text-[var(--success)]">
            <CheckCircle className="h-7 w-7" weight="fill" aria-hidden="true" />
          </div>
          <h1 className="mt-4 text-2xl font-extrabold tracking-[-0.03em] text-[var(--ink)]">
            {createdClub.name} is live
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-[var(--ink-secondary)]">
            {createdClub.visibility === "PRIVATE"
              ? "Your private club is ready. Members can request to join and you can approve them inside the club."
              : "Your public club is discoverable across Unplan and ready for posts and plans."}
          </p>
          <div className="mt-7 flex flex-col gap-2.5 sm:flex-row sm:justify-center">
            <Link
              href={`/communities/${createdClub.slug}`}
              className={buttonClasses({ variant: "primary", size: "md" })}
            >
              Open community
            </Link>
            <Link
              href={`/home/host?communityId=${createdClub.id}`}
              className={buttonClasses({ variant: "secondary", size: "md" })}
            >
              Host first experience
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-2xl pb-12">
      <div className="mb-5">
        <Link
          href="/home/communities"
          className="inline-flex min-h-[40px] items-center gap-1.5 text-sm font-semibold text-[var(--ink-secondary)] hover:text-[var(--ink)]"
        >
          <ArrowLeft className="h-4 w-4" weight="regular" aria-hidden="true" />
          <span>Communities</span>
        </Link>
        <h1 className="mt-2 text-2xl font-extrabold tracking-[-0.03em] text-[var(--ink)] sm:text-3xl">
          Start a local club
        </h1>
        <p className="mt-1 text-sm text-[var(--ink-secondary)]">
          Bring people around your town together for recurring rides, walks, jams, or workshops.
        </p>
      </div>

      {error && (
        <div
          role="alert"
          className="mb-5 flex items-start gap-2.5 rounded-2xl border border-[var(--danger)]/30 bg-[var(--danger-soft)] px-4 py-3 text-sm font-medium text-[var(--danger)]"
        >
          <WarningCircle className="mt-0.5 h-4 w-4 shrink-0" weight="fill" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {loadingCatalog ? (
        <div className="grid gap-4 py-4">
          <div className="h-12 animate-pulse rounded-xl bg-[var(--surface-subtle)]" />
          <div className="h-32 animate-pulse rounded-xl bg-[var(--surface-subtle)]" />
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="grid gap-6">
          <Field
            label="Club name"
            required
            maxLength={100}
            placeholder="Darjeeling Acoustic Circle"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />

          {/* Category grid */}
          <fieldset className="grid gap-2">
            <legend className="text-sm font-semibold text-[var(--ink)]">Primary category</legend>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {categories.map((cat) => {
                const selected = categoryId === cat.id;
                return (
                  <label
                    key={cat.id}
                    className={`flex min-h-[44px] cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 text-[13px] font-semibold transition-all ${
                      selected
                        ? "border-[var(--ink)] bg-[var(--ink)] text-[var(--canvas)]"
                        : "border-[var(--border)] bg-[var(--surface)] text-[var(--ink-secondary)] hover:border-[var(--border-strong)]"
                    }`}
                  >
                    <input
                      type="radio"
                      name="categoryId"
                      value={cat.id}
                      checked={selected}
                      onChange={() => setCategoryId(cat.id)}
                      className="sr-only"
                    />
                    <InterestIcon
                      name={cat.name}
                      className={`h-4 w-4 ${selected ? "text-[var(--accent)]" : "text-[var(--ink-muted)]"}`}
                    />
                    <span className="truncate">{cat.name}</span>
                  </label>
                );
              })}
            </div>
          </fieldset>

          {/* Town */}
          <div className="grid gap-1.5">
            <label htmlFor="comm-location" className="text-sm font-semibold text-[var(--ink)]">
              Town
            </label>
            <select
              id="comm-location"
              required
              value={locationId}
              onChange={(e) => setLocationId(e.target.value)}
              className={inputBaseClasses}
            >
              <option value="">Select a town</option>
              {locations.map((loc) => (
                <option key={loc.id} value={loc.id}>
                  {loc.name}, {loc.district}
                </option>
              ))}
            </select>
          </div>

          {/* Visibility */}
          <fieldset className="grid gap-2.5">
            <legend className="text-sm font-semibold text-[var(--ink)]">Visibility</legend>
            <div className="grid gap-2.5 sm:grid-cols-2">
              <label
                className={`flex cursor-pointer items-start gap-3 rounded-2xl border p-4 transition-all ${
                  visibility === "PUBLIC"
                    ? "border-[var(--accent)] bg-[var(--accent-soft)]"
                    : "border-[var(--border)] bg-[var(--surface)] hover:border-[var(--border-strong)]"
                }`}
              >
                <input
                  type="radio"
                  name="visibility"
                  value="PUBLIC"
                  checked={visibility === "PUBLIC"}
                  onChange={() => setVisibility("PUBLIC")}
                  className="sr-only"
                />
                <Globe className="mt-0.5 h-5 w-5 shrink-0 text-[var(--accent)]" weight="regular" aria-hidden="true" />
                <div>
                  <p className="text-sm font-bold text-[var(--ink)]">Public club</p>
                  <p className="mt-0.5 text-xs leading-relaxed text-[var(--ink-secondary)]">
                    Anyone can view posts and join immediately. Community experiences appear in
                    discovery.
                  </p>
                </div>
              </label>

              <label
                className={`flex cursor-pointer items-start gap-3 rounded-2xl border p-4 transition-all ${
                  visibility === "PRIVATE"
                    ? "border-[var(--accent)] bg-[var(--accent-soft)]"
                    : "border-[var(--border)] bg-[var(--surface)] hover:border-[var(--border-strong)]"
                }`}
              >
                <input
                  type="radio"
                  name="visibility"
                  value="PRIVATE"
                  checked={visibility === "PRIVATE"}
                  onChange={() => setVisibility("PRIVATE")}
                  className="sr-only"
                />
                <Lock className="mt-0.5 h-5 w-5 shrink-0 text-[var(--accent)]" weight="regular" aria-hidden="true" />
                <div>
                  <p className="text-sm font-bold text-[var(--ink)]">Private club</p>
                  <p className="mt-0.5 text-xs leading-relaxed text-[var(--ink-secondary)]">
                    Approval required to join. Posts, member list, photos, and club plans stay
                    hidden from non-members.
                  </p>
                </div>
              </label>
            </div>
          </fieldset>

          {/* Description & Guidelines */}
          <div className="grid gap-1.5">
            <label htmlFor="comm-description" className="text-sm font-semibold text-[var(--ink)]">
              Description
            </label>
            <textarea
              id="comm-description"
              required
              rows={4}
              maxLength={1500}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="What brings this club together, typical meetups, and who is welcome."
              className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2.5 text-sm text-[var(--ink)] placeholder:text-[var(--ink-muted)] focus:border-[var(--accent)] focus:outline-none"
            />
          </div>

          <div className="grid gap-1.5">
            <label htmlFor="comm-guidelines" className="text-sm font-semibold text-[var(--ink)]">
              Club guidelines (optional)
            </label>
            <textarea
              id="comm-guidelines"
              rows={3}
              maxLength={1500}
              value={guidelines}
              onChange={(e) => setGuidelines(e.target.value)}
              placeholder="Ground rules, safety gear expectations, or meetup etiquette."
              className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2.5 text-sm text-[var(--ink)] placeholder:text-[var(--ink-muted)] focus:border-[var(--accent)] focus:outline-none"
            />
          </div>

          {/* Avatar & Cover Photos */}
          <div className="grid gap-4 sm:grid-cols-[auto_1fr]">
            <div className="grid gap-2">
              <span className="text-sm font-semibold text-[var(--ink)]">Avatar (optional)</span>
              <label className="group relative flex h-24 w-24 cursor-pointer items-center justify-center overflow-hidden rounded-full border border-dashed border-[var(--border-strong)] bg-[var(--surface-subtle)]">
                {avatarPreview ? (
                  <Image unoptimized src={avatarPreview} alt="Avatar preview" fill className="object-cover" />
                ) : (
                  <UsersThree className="h-7 w-7 text-[var(--ink-muted)]" weight="regular" aria-hidden="true" />
                )}
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={(e) => handleSelectImage("avatar", e.target.files?.[0] ?? null)}
                  className="sr-only"
                />
              </label>
            </div>

            <div className="grid gap-2">
              <span className="text-sm font-semibold text-[var(--ink)]">Cover photo (optional)</span>
              <label className="relative flex aspect-[16/9] max-h-36 w-full cursor-pointer flex-col items-center justify-center gap-1.5 overflow-hidden rounded-2xl border border-dashed border-[var(--border-strong)] bg-[var(--surface-subtle)]">
                {coverPreview ? (
                  <Image unoptimized src={coverPreview} alt="Cover preview" fill className="object-cover" />
                ) : (
                  <>
                    <ImageIcon className="h-6 w-6 text-[var(--ink-muted)]" weight="regular" aria-hidden="true" />
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--ink-secondary)]">
                      <UploadSimple className="h-3.5 w-3.5" weight="bold" aria-hidden="true" />
                      <span>Upload JPEG, PNG, or WebP</span>
                    </span>
                  </>
                )}
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={(e) => handleSelectImage("cover", e.target.files?.[0] ?? null)}
                  className="sr-only"
                />
              </label>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-3 border-t border-[var(--border)] pt-5">
            <Link
              href="/home/communities"
              className={buttonClasses({ variant: "secondary", size: "md" })}
            >
              Cancel
            </Link>
            <Button type="submit" variant="primary" size="md" busy={submitting}>
              {submitting ? statusNote || "Creating..." : "Create community"}
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}
