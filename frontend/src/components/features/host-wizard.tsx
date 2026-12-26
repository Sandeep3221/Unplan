"use client";

import { useQuery } from "@tanstack/react-query";
import { categoriesQuery, locationsQuery, memberKey, memberListQuery, useMemberIdentity } from "@/hooks/member-queries";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState, type DragEvent } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  ArrowLeft,
  ArrowRight,
  CalendarBlank,
  CheckCircle,
  Copy,
  Image as ImageIcon,
  MapPin,
  ShareNetwork,
  Trash,
  UploadSimple,
  Users,
  WarningCircle,
} from "@phosphor-icons/react";
import { shrinkPhoto } from "@/lib/shrink-photo";
import { Button, buttonClasses } from "@/components/ui/button";
import { Field, inputBaseClasses } from "@/components/ui/field";
import {
  formatExperienceScheduleRange,
  fromLocalInputValue,
  toLocalInputValue,
} from "@/lib/date-time";
import { InterestIcon } from "@/lib/interests";
import { listMyCommunities } from "@/services/communities";
import {
  createDraftExperience,
  fetchAuthorizedCoverBlobUrl,
  getMyExperience,
  publishExperience,
  removeExperienceCover,
  updateExperience,
  uploadExperienceCover,
} from "@/services/experiences";
import type {
  ExperiencePayload,
  ExperienceType,
  HostExperience,
  JoiningMethod,
} from "@/types/experience";
import type { Profile } from "@/types/profile";

const stepTitles = [
  "What are you planning?",
  "Where and when?",
  "Who can join?",
  "Add a cover photo",
  "Review and publish",
];

const experienceTypeOptions: { value: ExperienceType; title: string; subtitle: string }[] = [
  {
    value: "SPONTANEOUS",
    title: "Spontaneous",
    subtitle: "Casual meetup happening soon.",
  },
  {
    value: "PLANNED",
    title: "Planned",
    subtitle: "Scheduled ahead with a clear route and time.",
  },
  {
    value: "ORGANIZED",
    title: "Organized",
    subtitle: "Structured session, workshop, or group outing.",
  },
];

const joiningMethodOptions: { value: JoiningMethod; title: string; subtitle: string }[] = [
  {
    value: "INSTANT",
    title: "Instant join",
    subtitle: "Anyone within capacity can claim a spot right away.",
  },
  {
    value: "APPROVAL_REQUIRED",
    title: "Host approval",
    subtitle: "Approve people before confirming their spot.",
  },
];

const ALLOWED_IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const MAX_COVER_BYTES = 5 * 1024 * 1024;

function buildQuickPreset(daysAhead: number, startHour: number, durationHours: number) {
  const start = new Date();
  start.setDate(start.getDate() + daysAhead);
  start.setHours(startHour, 0, 0, 0);
  const end = new Date(start.getTime() + durationHours * 3600 * 1000);
  return {
    start: toLocalInputValue(start.toISOString()),
    end: toLocalInputValue(end.toISOString()),
  };
}

function nextWeekdayPreset(targetDay: number, startHour: number, durationHours: number) {
  const now = new Date();
  const delta = (targetDay - now.getDay() + 7) % 7 || 7;
  return buildQuickPreset(delta, startHour, durationHours);
}

export function HostWizard({
  profile,
  editId,
  initialCommunityId,
}: {
  profile: Profile;
  editId?: string;
  initialCommunityId?: string;
}) {
  const reduce = useReducedMotion();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const alive = useRef(false);

  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; };
  }, []);

  const [step, setStep] = useState(1);
  const [loadingInitial, setLoadingInitial] = useState(Boolean(editId));
  const categoriesResult = useQuery(categoriesQuery);
  const locationsResult = useQuery(locationsQuery);
  const categories = categoriesResult.data ?? [];
  const locations = locationsResult.data ?? [];
  const identity = useMemberIdentity();
  const clubs = useQuery({
    ...memberListQuery,
    queryKey: memberKey(identity, "host-clubs", "moderating"),
    queryFn: ({ signal }) => listMyCommunities("moderating", signal),
  });
  const manageableCommunities = (clubs.data ?? []).filter((club) => club.status === "ACTIVE");

  const [communityId, setCommunityId] = useState<string>(initialCommunityId ?? "");

  const [experienceId, setExperienceId] = useState<string | null>(editId ?? null);
  const [experienceStatus, setExperienceStatus] = useState<"DRAFT" | "PUBLISHED" | "CANCELLED">("DRAFT");
  const [publishedResult, setPublishedResult] = useState<HostExperience | null>(null);

  const [title, setTitle] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [type, setType] = useState<ExperienceType>("PLANNED");
  const [description, setDescription] = useState("");

  const [locationId, setLocationId] = useState(profile.location?.id ?? "");
  const [meetingPoint, setMeetingPoint] = useState("");
  const [destination, setDestination] = useState("");
  const [startsAtLocal, setStartsAtLocal] = useState("");
  const [endsAtLocal, setEndsAtLocal] = useState("");

  const [maxCapacity, setMaxCapacity] = useState("10");
  const [joiningMethod, setJoiningMethod] = useState<JoiningMethod>("INSTANT");
  const [requirements, setRequirements] = useState("");

  const [hasCover, setHasCover] = useState(false);
  const [coverPreviewUrl, setCoverPreviewUrl] = useState<string | null>(null);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [dragging, setDragging] = useState(false);

  const [busy, setBusy] = useState(false);
  const [savingDraft, setSavingDraft] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [copiedLink, setCopiedLink] = useState(false);

  useEffect(() => {
    if (!editId) return;
    const controller = new AbortController();
    const { signal } = controller;
    void getMyExperience(editId, signal)
      .then((existing) => {
        if (signal.aborted) return;
        setExperienceId(existing.id);
        setExperienceStatus(existing.status);
        setTitle(existing.title ?? "");
        setCategoryId(existing.category?.id ?? "");
        setCommunityId(existing.community?.id ?? "");
        setType(existing.type);
        setDescription(existing.description ?? "");
        setLocationId(existing.location?.id ?? profile.location?.id ?? "");
        setMeetingPoint(existing.meetingPoint ?? "");
        setDestination(existing.destination ?? "");
        setStartsAtLocal(toLocalInputValue(existing.startsAt));
        setEndsAtLocal(toLocalInputValue(existing.endsAt));
        setMaxCapacity(existing.maxCapacity ? String(existing.maxCapacity) : "10");
        setJoiningMethod(existing.joiningMethod);
        setRequirements(existing.requirements ?? "");
        setHasCover(Boolean(existing.coverImage));
        setLoadingInitial(false);
        if (existing.coverImage) {
          void fetchAuthorizedCoverBlobUrl(existing.id, signal).then((url) => {
            if (signal.aborted) URL.revokeObjectURL(url);
            else setCoverPreviewUrl((prev) => {
              if (!prev) return url;
              URL.revokeObjectURL(url);
              return prev;
            });
          }).catch(() => {});
        }
      })
      .catch((err: unknown) => {
        if (signal.aborted) return;
        setError(err instanceof Error ? err.message : "Unable to load hosting setup.");
        setLoadingInitial(false);
      });
    return () => controller.abort();
  }, [editId, profile.location?.id]);

  useEffect(() => {
    return () => {
      if (coverPreviewUrl) URL.revokeObjectURL(coverPreviewUrl);
    };
  }, [coverPreviewUrl]);

  function buildPayload(): ExperiencePayload {
    const parsedCapacity = Number.parseInt(maxCapacity, 10);
    return {
      title: title.trim() || null,
      categoryId: categoryId || null,
      communityId: communityId || null,
      type,
      description: description.trim() || null,
      locationId: locationId || null,
      meetingPoint: meetingPoint.trim() || null,
      destination: destination.trim() || null,
      startsAt: fromLocalInputValue(startsAtLocal),
      endsAt: fromLocalInputValue(endsAtLocal),
      maxCapacity: Number.isFinite(parsedCapacity) ? parsedCapacity : null,
      joiningMethod,
      requirements: requirements.trim() || null,
    };
  }

  async function persistExperience(asDraftOnly = false): Promise<HostExperience> {
    const payload = buildPayload();
    if (
      payload.startsAt &&
      payload.endsAt &&
      new Date(payload.endsAt).getTime() <= new Date(payload.startsAt).getTime()
    ) {
      throw Error("End date and time must be later than start date and time.");
    }

    if (!experienceId) {
      const created = await createDraftExperience(payload);
      setExperienceId(created.id);
      setExperienceStatus(created.status);
      return created;
    }

    if (asDraftOnly && experienceStatus === "PUBLISHED") {
      throw Error("Published experiences cannot be saved back as drafts.");
    }

    const updated = await updateExperience(experienceId, payload);
    setExperienceStatus(updated.status);
    return updated;
  }

  function validateStep(targetStep: number): string | null {
    if (targetStep === 1) {
      if (title.trim().length < 3) return "Enter an experience title (at least 3 characters).";
      if (!categoryId) return "Choose a category for this experience.";
      if (description.trim().length < 10) {
        return "Write a brief description (at least 10 characters).";
      }
    }
    if (targetStep === 2) {
      if (!locationId) return "Choose a town or location.";
      if (meetingPoint.trim().length < 3) {
        return "Enter a meeting point (at least 3 characters).";
      }
      if (!startsAtLocal || !endsAtLocal) {
        return "Choose both start and end date and time.";
      }
      const start = new Date(startsAtLocal);
      const end = new Date(endsAtLocal);
      if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
        return "Provide valid start and end times.";
      }
      if (end.getTime() <= start.getTime()) {
        return "End date and time must be later than start date and time.";
      }
      if (experienceStatus === "DRAFT" && start.getTime() <= Date.now()) {
        return "Start time must be in the future.";
      }
    }
    if (targetStep === 3) {
      const cap = Number.parseInt(maxCapacity, 10);
      if (!Number.isFinite(cap) || cap < 1 || cap > 500) {
        return "Maximum capacity must be between 1 and 500.";
      }
    }
    return null;
  }

  async function handleNext() {
    setError("");
    setNotice("");
    const issue = validateStep(step);
    if (issue) {
      setError(issue);
      return;
    }

    if (step === 1 && !experienceId && experienceStatus === "DRAFT") {
      setBusy(true);
      try {
        await persistExperience();
      } catch (err) {
        setError(err instanceof Error ? err.message : "Unable to save draft.");
        setBusy(false);
        return;
      }
      setBusy(false);
    }

    setStep((prev) => Math.min(5, prev + 1));
  }

  async function handleSaveDraft() {
    setError("");
    setNotice("");
    setSavingDraft(true);
    try {
      await persistExperience(true);
      setNotice("Draft saved. Resume anytime from My Activities.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to save draft.");
    } finally {
      setSavingDraft(false);
    }
  }

  async function handleFileSelected(file: File | undefined) {
    if (!file) return;
    setError("");
    setNotice("");

    if (!ALLOWED_IMAGE_TYPES.has(file.type)) {
      setError("Upload a JPEG, PNG, or WebP image.");
      return;
    }

    setBusy(true);
    setUploadProgress(0);
    try {
      const photo = await shrinkPhoto(file, 1920);
      if (photo.size > MAX_COVER_BYTES) throw new Error("Cover image must be 5 MB or smaller.");
      let targetId = experienceId;
      if (!targetId) {
        const created = await persistExperience();
        targetId = created.id;
      }

      const updated = await uploadExperienceCover(targetId, photo, (pct) => {
        setUploadProgress(pct);
      });
      if (!alive.current) return;
      setHasCover(Boolean(updated.coverImage));
      setCoverPreviewUrl(URL.createObjectURL(photo));
      setNotice("Cover photo uploaded.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to upload cover image.");
    } finally {
      setBusy(false);
      setUploadProgress(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  async function handleRemoveCover() {
    if (!experienceId) return;
    setError("");
    setNotice("");
    setBusy(true);
    try {
      await removeExperienceCover(experienceId);
      setHasCover(false);
      setCoverPreviewUrl(null);
      setNotice("Cover photo removed.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to remove cover image.");
    } finally {
      setBusy(false);
    }
  }

  async function handlePublishOrSaveChanges() {
    setError("");
    setNotice("");
    for (const checkStep of [1, 2, 3]) {
      const issue = validateStep(checkStep);
      if (issue) {
        setError(issue);
        setStep(checkStep);
        return;
      }
    }

    setBusy(true);
    try {
      const saved = await persistExperience();
      if (experienceStatus === "PUBLISHED") {
        setPublishedResult(saved);
        return;
      }
      const published = await publishExperience(saved.id);
      setExperienceStatus("PUBLISHED");
      setPublishedResult(published);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to publish experience.");
    } finally {
      setBusy(false);
    }
  }

  async function handleSharePublished() {
    if (!publishedResult) return;
    const shareUrl = `${window.location.origin}/experiences/${publishedResult.slug}`;
    if (navigator.share) {
      try {
        await navigator.share({
          title: publishedResult.title || "Unplan experience",
          url: shareUrl,
        });
        return;
      } catch {
        // Fallback to clipboard
      }
    }
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2500);
    } catch {
      setError("Copy failed. Open the public page link directly.");
    }
  }

  if (loadingInitial) {
    return (
      <div className="mx-auto max-w-2xl space-y-5 py-2" role="status" aria-label="Loading editor">
        <div className="h-7 w-48 animate-pulse rounded-lg bg-[var(--surface-tint)]" />
        <div className="h-72 animate-pulse rounded-2xl bg-[var(--surface-subtle)]" />
      </div>
    );
  }

  if (publishedResult) {
    const publicPath = `/experiences/${publishedResult.slug}`;
    return (
      <div className="mx-auto max-w-xl py-6">
        <div className="grid gap-5">
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[var(--success-soft)] text-[var(--success)]">
            <CheckCircle className="h-7 w-7" weight="fill" aria-hidden="true" />
          </div>
          <div className="grid gap-2">
            <h1 className="text-2xl font-bold tracking-tight md:text-3xl">
              {editId && experienceStatus === "PUBLISHED"
                ? "Changes saved."
                : "Your plan is live."}
            </h1>
            <p className="text-sm leading-relaxed text-[var(--ink-secondary)] sm:text-base">
              <strong className="font-semibold text-[var(--ink)]">{publishedResult.title}</strong>{" "}
              is published in {publishedResult.location?.name ?? "North Bengal"}.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-2">
            <Link href={publicPath} className={buttonClasses({ variant: "primary", size: "md" })}>
              <span>Open public page</span>
              <ArrowRight className="h-4 w-4" weight="bold" aria-hidden="true" />
            </Link>
            <Button type="button" variant="secondary" size="md" onClick={handleSharePublished}>
              {copiedLink ? (
                <>
                  <Copy className="h-4 w-4 text-[var(--success)]" weight="regular" aria-hidden="true" />
                  <span>Link copied</span>
                </>
              ) : (
                <>
                  <ShareNetwork className="h-4 w-4" weight="regular" aria-hidden="true" />
                  <span>Share</span>
                </>
              )}
            </Button>
            <Link
              href="/home/my-activities"
              className={buttonClasses({ variant: "ghost", size: "md" })}
            >
              My Activities
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const selectedCategory = categories.find((c) => c.id === categoryId);
  const selectedLocation = locations.find((l) => l.id === locationId);

  return (
    <div className="mx-auto min-w-0 max-w-2xl">
      {/* Compact Header & Thin Progress Track */}
      <div className="grid gap-1 pb-5">
        <div className="flex items-center justify-between text-xs font-semibold text-[var(--ink-muted)]">
          <span>{experienceStatus === "PUBLISHED" ? "Editing plan" : "New experience"}</span>
          <span className="tabular-nums">Step {step} of 5</span>
        </div>

        <div
          className="grid grid-cols-5 gap-1.5"
          role="group"
          aria-label={`Hosting steps, step ${step} of 5`}
        >
          {[1, 2, 3, 4, 5].map((index) => (
            <button
              key={index}
              type="button"
              onClick={() => {
                if (index < step) {
                  setError("");
                  setStep(index);
                }
              }}
              aria-label={`Step ${index}: ${stepTitles[index - 1]}`}
              aria-current={index === step ? "step" : undefined}
              disabled={index >= step}
              className="flex min-h-11 items-center rounded-sm"
            >
              <span
                className={`block h-1 w-full rounded-full transition-colors duration-200 ${
                  index <= step ? "bg-[var(--accent)]" : "bg-[var(--surface-tint)]"
                }`}
              />
            </button>
          ))}
        </div>

        <h1 className="text-2xl font-extrabold tracking-[-0.03em] text-[var(--ink)] sm:text-3xl">
          {stepTitles[step - 1]}
        </h1>
      </div>

      {/* Main Form Body (borderless on mobile, subtle container on sm+) */}
      <div className="min-w-0 md:rounded-2xl md:border md:border-[var(--border)] md:bg-[var(--surface)] md:p-6">
        <AnimatePresence mode="wait">
          <motion.div
            key={step}
            initial={reduce ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={reduce ? undefined : { opacity: 0 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            className="grid gap-6"
          >
            {step === 1 && (
              <>
                {manageableCommunities.length > 0 && (
                  <div className="grid gap-1.5">
                    <label
                      htmlFor="host-community-select"
                      className="text-sm font-semibold text-[var(--ink)]"
                    >
                      Host on behalf of
                    </label>
                    <select
                      id="host-community-select"
                      disabled={experienceStatus === "PUBLISHED"}
                      value={communityId}
                      onChange={(e) => setCommunityId(e.target.value)}
                      className={inputBaseClasses}
                    >
                      <option value="">Personal plan (public)</option>
                      {manageableCommunities.map((club) => (
                        <option key={club.id} value={club.id}>
                          {club.name} ({club.visibility === "PRIVATE" ? "Private club" : "Public club"})
                        </option>
                      ))}
                    </select>
                    {manageableCommunities.find((c) => c.id === communityId)?.visibility ===
                      "PRIVATE" && (
                      <p className="text-xs text-[var(--ink-secondary)]">
                        Private club activity: only active members of this community can view and
                        join it.
                      </p>
                    )}
                  </div>
                )}

                <Field
                  label="Title"
                  required
                  maxLength={120}
                  placeholder="Sunrise ridge walk to Tiger Hill"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                />

                <fieldset className="grid min-w-0 gap-2.5">
                  <legend className="text-sm font-semibold text-[var(--ink)]">Category</legend>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                    {categories.map((cat) => {
                      const selected = categoryId === cat.id;
                      return (
                        <label
                          key={cat.id}
                          className={`flex min-h-11 min-w-0 cursor-pointer items-center gap-2 rounded-xl border px-2.5 py-2 text-sm font-semibold focus-within:outline-2 focus-within:outline-[var(--accent)] transition-colors active:scale-[0.98] ${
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
                            className={`size-4 shrink-0 ${
                              selected ? "text-[var(--accent)]" : "text-[var(--ink-muted)]"
                            }`}
                          />
                          <span className="min-w-0 [overflow-wrap:anywhere]">{cat.name}</span>
                        </label>
                      );
                    })}
                  </div>
                </fieldset>

                <fieldset className="grid min-w-0 gap-2.5">
                  <legend className="text-sm font-semibold text-[var(--ink)]">Format</legend>
                  <div className="grid gap-2 sm:grid-cols-3">
                    {experienceTypeOptions.map((opt) => {
                      const selected = type === opt.value;
                      return (
                        <label
                          key={opt.value}
                          className={`flex cursor-pointer flex-col gap-0.5 rounded-xl border p-3 focus-within:outline-2 focus-within:outline-[var(--accent)] transition-colors ${
                            selected
                              ? "border-[var(--accent)] bg-[var(--accent-soft)]"
                              : "border-[var(--border)] bg-[var(--surface)] hover:border-[var(--border-strong)]"
                          }`}
                        >
                          <input
                            type="radio"
                            name="experienceType"
                            value={opt.value}
                            checked={selected}
                            onChange={() => setType(opt.value)}
                            className="sr-only"
                          />
                          <span className="text-sm font-bold text-[var(--ink)]">{opt.title}</span>
                          <span className="text-xs text-[var(--ink-secondary)]">{opt.subtitle}</span>
                        </label>
                      );
                    })}
                  </div>
                </fieldset>

                <div className="grid gap-1.5">
                  <div className="flex items-center justify-between">
                    <label
                      htmlFor="experience-description"
                      className="text-sm font-semibold text-[var(--ink)]"
                    >
                      Description
                    </label>
                    <span className="font-mono text-xs text-[var(--ink-muted)]">
                      {description.length}/2000
                    </span>
                  </div>
                  <textarea
                    id="experience-description"
                    rows={4}
                    maxLength={2000}
                    placeholder="What will people do, what is the pace, and what makes it worth joining?"
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    className={`${inputBaseClasses} min-h-[112px] resize-y`}
                  />
                </div>
              </>
            )}

            {step === 2 && (
              <>
                <div className="grid gap-1.5">
                  <label
                    htmlFor="experience-location"
                    className="text-sm font-semibold text-[var(--ink)]"
                  >
                    Town
                  </label>
                  <div className="relative">
                    <MapPin
                      className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--ink-muted)]"
                      weight="regular"
                      aria-hidden="true"
                    />
                    <select
                      id="experience-location"
                      value={locationId}
                      onChange={(e) => setLocationId(e.target.value)}
                      className={`${inputBaseClasses} pl-10`}
                    >
                      <option value="">Choose a town</option>
                      {locations.map((loc) => (
                        <option key={loc.id} value={loc.id}>
                          {loc.name} ({loc.district})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <Field
                  label="Meeting point"
                  maxLength={200}
                  placeholder="Chowrasta clock tower steps"
                  value={meetingPoint}
                  onChange={(e) => setMeetingPoint(e.target.value)}
                  helperText="Private to you until participant access opens."
                />

                <Field
                  label="Destination (optional)"
                  maxLength={200}
                  placeholder="Senchal lake ridge trail"
                  value={destination}
                  onChange={(e) => setDestination(e.target.value)}
                />

                <div className="grid gap-2">
                  <span className="text-xs font-semibold text-[var(--ink-muted)]">
                    Quick schedule presets
                  </span>
                  <div className="flex flex-wrap gap-2">
                    {[
                      { label: "Tomorrow 7 AM", preset: () => buildQuickPreset(1, 7, 2) },
                      { label: "Saturday 8 AM", preset: () => nextWeekdayPreset(6, 8, 3) },
                      { label: "Sunday 4 PM", preset: () => nextWeekdayPreset(0, 16, 2) },
                    ].map((item) => (
                      <button
                        key={item.label}
                        type="button"
                        onClick={() => {
                          const { start, end } = item.preset();
                          setStartsAtLocal(start);
                          setEndsAtLocal(end);
                        }}
                        className="min-h-11 rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] px-3 py-1.5 text-xs font-semibold text-[var(--ink-secondary)] transition-colors hover:text-[var(--ink)]"
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <Field
                    label="Starts"
                    type="datetime-local"
                    value={startsAtLocal}
                    onChange={(e) => setStartsAtLocal(e.target.value)}
                  />
                  <Field
                    label="Ends"
                    type="datetime-local"
                    value={endsAtLocal}
                    onChange={(e) => setEndsAtLocal(e.target.value)}
                  />
                </div>
              </>
            )}

            {step === 3 && (
              <>
                <Field
                  label="Maximum participants"
                  type="number"
                  min={1}
                  max={500}
                  value={maxCapacity}
                  onChange={(e) => setMaxCapacity(e.target.value)}
                  helperText="Between 1 and 500 participants."
                />

                <fieldset className="grid min-w-0 gap-2.5">
                  <legend className="text-sm font-semibold text-[var(--ink)]">
                    Joining method
                  </legend>
                  <div className="grid gap-2.5 sm:grid-cols-2">
                    {joiningMethodOptions.map((opt) => {
                      const selected = joiningMethod === opt.value;
                      return (
                        <label
                          key={opt.value}
                          className={`flex cursor-pointer flex-col gap-1 rounded-xl border p-3 focus-within:outline-2 focus-within:outline-[var(--accent)] transition-colors ${
                            selected
                              ? "border-[var(--accent)] bg-[var(--accent-soft)]"
                              : "border-[var(--border)] bg-[var(--surface)] hover:border-[var(--border-strong)]"
                          }`}
                        >
                          <input
                            type="radio"
                            name="joiningMethod"
                            value={opt.value}
                            checked={selected}
                            onChange={() => setJoiningMethod(opt.value)}
                            className="sr-only"
                          />
                          <span className="text-sm font-bold text-[var(--ink)]">{opt.title}</span>
                          <span className="text-xs text-[var(--ink-secondary)]">{opt.subtitle}</span>
                        </label>
                      );
                    })}
                  </div>
                </fieldset>

                <div className="grid gap-1.5">
                  <div className="flex items-center justify-between">
                    <label
                      htmlFor="experience-requirements"
                      className="text-sm font-semibold text-[var(--ink)]"
                    >
                      What to bring or know (optional)
                    </label>
                    <span className="font-mono text-xs text-[var(--ink-muted)]">
                      {requirements.length}/500
                    </span>
                  </div>
                  <textarea
                    id="experience-requirements"
                    rows={3}
                    maxLength={500}
                    placeholder="Helmet, warm layer, water bottle, or comfortable shoes."
                    value={requirements}
                    onChange={(e) => setRequirements(e.target.value)}
                    className={`${inputBaseClasses} min-h-[88px] resize-y`}
                  />
                </div>
              </>
            )}

            {step === 4 && (
              <div className="grid gap-4">
                <p className="text-sm text-[var(--ink-secondary)]">
                  Upload a landscape cover photo (JPEG, PNG, or WebP, max 5 MB). Sensitive metadata
                  is stripped automatically.
                </p>

                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="sr-only"
                  onChange={(e) => handleFileSelected(e.target.files?.[0])}
                />

                {coverPreviewUrl || hasCover ? (
                  <div className="grid gap-3">
                    <div className="relative aspect-[4/3] w-full overflow-hidden rounded-2xl bg-[var(--surface-subtle)] sm:aspect-[16/10]">
                      {coverPreviewUrl ? (
                        <Image
                          unoptimized
                          src={coverPreviewUrl}
                          alt="Uploaded cover preview"
                          fill
                          className="object-cover"
                        />
                      ) : (
                        <div className="flex h-full items-center justify-center gap-2 text-sm text-[var(--ink-muted)]">
                          <ImageIcon className="h-5 w-5" weight="regular" aria-hidden="true" />
                          <span>Cover image attached</span>
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        disabled={busy}
                        onClick={() => fileInputRef.current?.click()}
                      >
                        <UploadSimple className="h-4 w-4" weight="regular" aria-hidden="true" />
                        <span>Replace photo</span>
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        disabled={busy}
                        onClick={handleRemoveCover}
                        className="text-[var(--danger)] hover:bg-[var(--danger-soft)] hover:text-[var(--danger)]"
                      >
                        <Trash className="h-4 w-4" weight="regular" aria-hidden="true" />
                        <span>Remove</span>
                      </Button>
                    </div>
                  </div>
                ) : (
                  <div
                    role="button"
                    tabIndex={0}
                    onClick={() => !busy && fileInputRef.current?.click()}
                    onKeyDown={(e) => {
                      if ((e.key === "Enter" || e.key === " ") && !busy) {
                        e.preventDefault();
                        fileInputRef.current?.click();
                      }
                    }}
                    onDragOver={(e: DragEvent<HTMLDivElement>) => {
                      e.preventDefault();
                      setDragging(true);
                    }}
                    onDragLeave={() => setDragging(false)}
                    onDrop={(e: DragEvent<HTMLDivElement>) => {
                      e.preventDefault();
                      setDragging(false);
                      handleFileSelected(e.dataTransfer.files?.[0]);
                    }}
                    className={`flex min-h-[200px] cursor-pointer flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed p-6 text-center transition-colors ${
                      dragging
                        ? "border-[var(--accent)] bg-[var(--accent-soft)]"
                        : "border-[var(--border-strong)] bg-[var(--surface-subtle)] hover:border-[var(--accent)]"
                    }`}
                  >
                    <div className="flex h-11 w-11 items-center justify-center rounded-full bg-[var(--surface)] text-[var(--ink)] shadow-xs">
                      <UploadSimple className="h-5 w-5" weight="regular" aria-hidden="true" />
                    </div>
                    <div className="grid gap-1">
                      <p className="text-sm font-bold text-[var(--ink)]">
                        Tap to choose or drop a photo
                      </p>
                      <p className="text-xs text-[var(--ink-muted)]">JPEG, PNG, or WebP up to 5 MB</p>
                    </div>
                  </div>
                )}

                {uploadProgress !== null && (
                  <div className="grid gap-1.5" role="status">
                    <div className="flex justify-between text-xs font-semibold text-[var(--ink-secondary)]">
                      <span>Uploading...</span>
                      <span>{uploadProgress}%</span>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-[var(--surface-tint)]">
                      <div
                        className="h-full rounded-full bg-[var(--accent)] transition-all duration-150"
                        style={{ width: `${uploadProgress}%` }}
                      />
                    </div>
                  </div>
                )}
              </div>
            )}

            {step === 5 && (
              <div className="grid gap-5">
                {coverPreviewUrl && (
                  <div className="relative aspect-[16/10] w-full overflow-hidden rounded-2xl bg-[var(--surface-subtle)]">
                    <Image
                      unoptimized
                      src={coverPreviewUrl}
                      alt={title || "Experience cover"}
                      fill
                      className="object-cover"
                    />
                  </div>
                )}

                <div className="divide-y divide-[var(--border)]">
                  <div className="flex items-start justify-between gap-4 pb-4">
                    <div className="grid gap-1">
                      <span className="text-xs font-semibold text-[var(--accent)]">
                        {selectedCategory?.name ?? "Category"} - {type.toLowerCase()}
                      </span>
                      <h2 className="text-xl font-bold text-[var(--ink)]">
                        {title || "Untitled experience"}
                      </h2>
                      <p className="mt-1 text-sm leading-relaxed text-[var(--ink-secondary)]">
                        {description || "No description"}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setStep(1)}
                      className="shrink-0 text-xs font-semibold text-[var(--ink-muted)] underline underline-offset-4 hover:text-[var(--ink)]"
                    >
                      Edit
                    </button>
                  </div>

                  <div className="flex items-start justify-between gap-4 py-4">
                    <div className="grid gap-1.5 text-sm text-[var(--ink-secondary)]">
                      <p className="inline-flex items-center gap-2 font-semibold text-[var(--ink)]">
                        <MapPin className="h-4 w-4 text-[var(--accent)]" weight="regular" aria-hidden="true" />
                        {selectedLocation?.name ?? "No town"}
                      </p>
                      <p className="inline-flex items-center gap-2">
                        <CalendarBlank className="h-4 w-4 text-[var(--ink-muted)]" weight="regular" aria-hidden="true" />
                        <span>
                          {formatExperienceScheduleRange(
                            fromLocalInputValue(startsAtLocal),
                            fromLocalInputValue(endsAtLocal)
                          )}
                        </span>
                      </p>
                      <p className="text-xs text-[var(--ink-muted)]">
                        Meeting point (private): {meetingPoint || "Not set"}
                        {destination ? ` · Destination: ${destination}` : ""}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setStep(2)}
                      className="shrink-0 text-xs font-semibold text-[var(--ink-muted)] underline underline-offset-4 hover:text-[var(--ink)]"
                    >
                      Edit
                    </button>
                  </div>

                  <div className="flex items-start justify-between gap-4 pt-4">
                    <div className="grid gap-1 text-sm text-[var(--ink-secondary)]">
                      <p className="inline-flex items-center gap-2 font-semibold text-[var(--ink)]">
                        <Users className="h-4 w-4 text-[var(--accent)]" weight="regular" aria-hidden="true" />
                        Up to {maxCapacity || "0"} participants
                      </p>
                      <p className="text-xs text-[var(--ink-muted)]">
                        {joiningMethod === "INSTANT" ? "Instant join" : "Host approval required"}
                        {requirements ? ` · ${requirements}` : ""}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setStep(3)}
                      className="shrink-0 text-xs font-semibold text-[var(--ink-muted)] underline underline-offset-4 hover:text-[var(--ink)]"
                    >
                      Edit
                    </button>
                  </div>
                </div>
              </div>
            )}
          </motion.div>
        </AnimatePresence>

        {(error || categoriesResult.isError || locationsResult.isError) && (
          <div
            role="alert"
            className="mt-5 flex items-start gap-2.5 rounded-xl border border-[var(--danger)]/30 bg-[var(--danger-soft)] px-3.5 py-3 text-sm font-medium text-[var(--danger)]"
          >
            <WarningCircle className="mt-0.5 h-4 w-4 shrink-0" weight="fill" aria-hidden="true" />
            <span>{error || "Could not load hosting options."}</span>
          </div>
        )}

        {notice && (
          <div
            role="status"
            className="mt-5 flex items-start gap-2.5 rounded-xl border border-[var(--success)]/30 bg-[var(--success-soft)] px-3.5 py-3 text-sm font-medium text-[var(--success)]"
          >
            <CheckCircle className="mt-0.5 h-4 w-4 shrink-0" weight="fill" aria-hidden="true" />
            <span>{notice}</span>
          </div>
        )}

        {/* Sticky Mobile Action Bar / Desktop Footer */}
        <div className="sticky bottom-(--member-nav-height) -mx-4 mt-5 flex flex-wrap items-center justify-between gap-1.5 border-t border-[var(--border)] bg-[var(--canvas)] px-4 py-2 md:static md:mx-0 md:bg-transparent md:px-0 md:pb-0 md:pt-5 [@media(max-height:32rem)]:static">
          <div className="flex items-center gap-1.5">
            {step > 1 && (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={busy || savingDraft}
                onClick={() => {
                  setError("");
                  setNotice("");
                  setStep((prev) => prev - 1);
                }}
              >
                <ArrowLeft className="h-4 w-4" weight="regular" aria-hidden="true" />
                <span className="sr-only sm:not-sr-only">Back</span>
              </Button>
            )}
            {experienceStatus === "DRAFT" && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                busy={savingDraft}
                disabled={busy}
                onClick={handleSaveDraft}
              >
                {savingDraft ? "Saving..." : "Save draft"}
              </Button>
            )}
          </div>

          {step < 5 ? (
            <Button
              type="button"
              variant="primary"
              size="md"
              busy={busy}
              disabled={savingDraft}
              onClick={handleNext}
            >
              <span>Continue</span>
              <ArrowRight className="h-4 w-4" weight="bold" aria-hidden="true" />
            </Button>
          ) : (
            <Button
              type="button"
              variant="primary"
              size="md"
              busy={busy}
              disabled={savingDraft}
              onClick={handlePublishOrSaveChanges}
            >
              <span>
                {busy
                  ? "Saving..."
                  : experienceStatus === "PUBLISHED"
                  ? "Save changes"
                  : "Publish"}
              </span>
              {!busy && <ArrowRight className="h-4 w-4" weight="bold" aria-hidden="true" />}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
