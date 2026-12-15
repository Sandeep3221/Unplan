"use client";

import { Modal } from "@/components/ui/modal";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import dynamic from "next/dynamic";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { hasPrivateDiscoveryData, memberKey, restrictedQuery, updateDiscoveryBookmark, useMemberIdentity } from "@/hooks/member-queries";
import {
  ArrowCounterClockwise,
  ArrowSquareOut,
  BookmarkSimple,
  CalendarBlank,
  ChatCircleDots,
  CheckCircle,
  Compass,
  Eye,
  LockOpen,
  MapPin,
  PencilSimple,
  Plus,
  Prohibit,
  Trash,
  Users,
  WarningCircle,
  X,
} from "@phosphor-icons/react";
import { LiveExperienceCard } from "@/components/features/experience-card";
import { AuthorizedMediaImage } from "@/components/ui/authorized-media-image";
import { Button, buttonClasses } from "@/components/ui/button";
import { formatExperienceDate, formatExperienceScheduleRange } from "@/lib/date-time";
import { InterestIcon } from "@/lib/interests";
import {
  cancelExperience,
  deleteDraftExperience,
  leaveExperience,
  listMyExperiences,
  listMyParticipations,
  listSavedExperiences,
  publishExperience,
  resolveApiMediaUrl,
  unsaveExperience,
} from "@/services/experiences";
import { openExperienceConversation } from "@/services/messaging";
import type {
  HostExperience,
  HostLifecycleFilter,
  ParticipationStatus,
  PublicExperience,
  SavedExperiencesResponse,
  TemporalState,
} from "@/types/experience";

const HostParticipantsSheet = dynamic(() => import("./host-participants-sheet").then((module) => module.HostParticipantsSheet), {
  loading: () => <p role="status">Loading participants?</p>,
});

type LoadState = "loading" | "error" | "success";
type ActivitySection = "hosting" | "going" | "requests" | "saved";

const sectionTabs: { id: ActivitySection; label: string }[] = [
  { id: "hosting", label: "Hosting" },
  { id: "going", label: "Going" },
  { id: "requests", label: "Requests" },
  { id: "saved", label: "Saved" },
];

const hostingTabs: { id: HostLifecycleFilter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "draft", label: "Drafts" },
  { id: "upcoming", label: "Upcoming" },
  { id: "ongoing", label: "Ongoing" },
  { id: "past", label: "Past" },
  { id: "cancelled", label: "Cancelled" },
];

const stateMeta: Record<TemporalState, { label: string; classes: string }> = {
  DRAFT: {
    label: "Draft",
    classes: "bg-[var(--surface-tint)] text-[var(--ink-secondary)]",
  },
  UPCOMING: {
    label: "Upcoming",
    classes: "bg-[var(--accent-soft)] text-[var(--accent)]",
  },
  ONGOING: {
    label: "Ongoing",
    classes: "bg-[var(--success-soft)] text-[var(--success)]",
  },
  COMPLETED: {
    label: "Completed",
    classes: "bg-[var(--surface-subtle)] text-[var(--ink-muted)]",
  },
  CANCELLED: {
    label: "Cancelled",
    classes: "bg-[var(--danger-soft)] text-[var(--danger)]",
  },
};

const requestStatusMeta: Record<ParticipationStatus, { label: string; classes: string }> = {
  PENDING: {
    label: "Pending review",
    classes: "bg-[var(--accent-soft)] text-[var(--accent)]",
  },
  CONFIRMED: {
    label: "Confirmed",
    classes: "bg-[var(--success-soft)] text-[var(--success)]",
  },
  REJECTED: {
    label: "Declined",
    classes: "bg-[var(--danger-soft)] text-[var(--danger)]",
  },
  WITHDRAWN: {
    label: "Withdrawn",
    classes: "bg-[var(--surface-subtle)] text-[var(--ink-muted)]",
  },
  REMOVED: {
    label: "Removed",
    classes: "bg-[var(--danger-soft)] text-[var(--danger)]",
  },
};

function matchesHostingTab(exp: HostExperience, tab: HostLifecycleFilter): boolean {
  if (tab === "all") return true;
  if (tab === "draft") return exp.temporalState === "DRAFT";
  if (tab === "upcoming") return exp.temporalState === "UPCOMING";
  if (tab === "ongoing") return exp.temporalState === "ONGOING";
  if (tab === "past") return exp.temporalState === "COMPLETED";
  return exp.temporalState === "CANCELLED";
}

function AuthorizedThumbnail({ experience }: { experience: HostExperience }) {
  const categoryName = experience.category?.name ?? "Activity";
  return (
    <AuthorizedMediaImage
      apiPath={experience.coverImage?.url}
      revision={experience.coverImage?.id}
      alt={experience.title || categoryName}
      fallback={
        <div className="flex h-full w-full items-center justify-center bg-[var(--surface-tint)] text-[var(--accent)]">
          <InterestIcon name={categoryName} className="h-6 w-6" />
        </div>
      }
    />
  );
}

function PublicThumbnail({ experience }: { experience: PublicExperience }) {
  const coverUrl = resolveApiMediaUrl(experience.coverImage?.url);
  const categoryName = experience.category?.name ?? "Activity";

  if (coverUrl && experience.community?.visibility === "PRIVATE") {
    return (
      <AuthorizedMediaImage
        apiPath={experience.coverImage?.url}
        alt={experience.title || categoryName}
        fallback={
          <div className="flex h-full w-full items-center justify-center bg-[var(--surface-tint)] text-[var(--accent)]">
            <InterestIcon name={categoryName} className="h-6 w-6" />
          </div>
        }
      />
    );
  }

  if (coverUrl) {
    return (
      <Image
        unoptimized
        src={coverUrl}
        alt={experience.title || categoryName}
        fill
        className="object-cover"
      />
    );
  }

  return (
    <div className="flex h-full w-full items-center justify-center bg-[var(--surface-tint)] text-[var(--accent)]">
      <InterestIcon name={categoryName} className="h-6 w-6" />
    </div>
  );
}

export function MemberMyActivities() {
  const router = useRouter();
  const [section, setSection] = useState<ActivitySection>("hosting");
  const [mountNowMs] = useState(() => Date.now());
  const [chatOpeningId, setChatOpeningId] = useState<string | null>(null);

  const [hostTab, setHostTab] = useState<HostLifecycleFilter>("all");
  const [unsavingIds, setUnsavingIds] = useState<Record<string, boolean>>({});
  const identity = useMemberIdentity();
  const client = useQueryClient();
  const savedKey = memberKey(identity, "saved", 1);

  const host = useQuery({
    ...restrictedQuery, queryKey: memberKey(identity, "hosted", "all"),
    queryFn: ({ signal }) => listMyExperiences("all", signal), enabled: section === "hosting",
  });
  const going = useQuery({
    ...restrictedQuery, queryKey: memberKey(identity, "participations", "going", 1),
    queryFn: ({ signal }) => listMyParticipations("going", 1, signal), enabled: section === "going",
  });
  const requests = useQuery({
    ...restrictedQuery, queryKey: memberKey(identity, "participations", "requests", 1),
    queryFn: ({ signal }) => listMyParticipations("requests", 1, signal), enabled: section === "requests",
  });
  const saved = useQuery({
    queryKey: savedKey,
    queryFn: ({ signal }) => listSavedExperiences(1, signal), enabled: section === "saved",
    staleTime: 15_000, gcTime: 60_000, meta: { mixedAccess: true },
    refetchOnWindowFocus: (query) => hasPrivateDiscoveryData(query) ? "always" : true,
  });

  function currentState(query: typeof host | typeof going | typeof requests | typeof saved): LoadState {
    if (query.isPending || (query.isFetching && !query.data)) return "loading";
    return query.isError ? "error" : "success";
  }

  const hostItems = host.data ?? [];
  const hostLoadState = currentState(host);
  const hostError = host.error?.message ?? "";
  const goingItems = going.data?.items ?? [];
  const goingLoadState = currentState(going);
  const goingError = going.error?.message ?? "";
  const requestItems = requests.data?.items ?? [];
  const requestsLoadState = currentState(requests);
  const requestsError = requests.error?.message ?? "";
  const savedItems = saved.data?.items ?? [];
  const savedLoadState = currentState(saved);
  const savedError = saved.error?.message ?? "";

  // Shared UI states
  const [actionError, setActionError] = useState("");
  const [notice, setNotice] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [previewItem, setPreviewItem] = useState<HostExperience | null>(null);
  const [participantsTarget, setParticipantsTarget] = useState<HostExperience | null>(null);
  const [confirmAction, setConfirmAction] = useState<{
    kind: "cancel" | "delete" | "leave" | "withdraw";
    experienceId: string;
    title: string;
  } | null>(null);

  function handleSectionChange(next: ActivitySection) {
    if (next === section) return;
    setActionError("");
    setNotice("");
    const target = next === "hosting" ? host : next === "going" ? going : next === "requests" ? requests : saved;
    const savedCache = client.getQueryCache().find({ queryKey: savedKey, exact: true });
    if (target.data && (next !== "saved" || (savedCache && hasPrivateDiscoveryData(savedCache)))) {
      const key = next === "hosting" ? memberKey(identity, "hosted", "all") : next === "saved" ? savedKey : memberKey(identity, "participations", next, 1);
      void client.resetQueries({ queryKey: key, exact: true });
    }
    setSection(next);
  }

  async function handleOpenGroupChat(experienceId: string) {
    if (chatOpeningId) return;
    setChatOpeningId(experienceId);
    setActionError("");
    try {
      const conv = await openExperienceConversation(experienceId);
      router.push(`/messages/${conv.id}`);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Could not open group chat.");
    } finally {
      setChatOpeningId(null);
    }
  }

  async function handlePublish(exp: HostExperience) {
    setBusyId(exp.id);
    setActionError("");
    setNotice("");
    try {
      await publishExperience(exp.id);
      setNotice(`"${exp.title || "Experience"}" is now published.`);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Unable to publish draft.");
    } finally {
      setBusyId(null);
    }
  }

  async function handleUnsave(exp: PublicExperience) {
    if (unsavingIds[exp.id]) return;
    setUnsavingIds((prev) => ({ ...prev, [exp.id]: true }));
    setActionError("");
    await client.cancelQueries({ queryKey: savedKey });
    const original = savedItems.find((item) => item.experience.id === exp.id);
    client.setQueryData<SavedExperiencesResponse>(savedKey, (data) =>
      data && { ...data, items: data.items.filter((item) => item.experience.id !== exp.id) }
    );
    try {
      await unsaveExperience(exp.id);
      updateDiscoveryBookmark(client, identity, exp.id, false);
    } catch (err) {
      if (original) client.setQueryData<SavedExperiencesResponse>(savedKey, (data) =>
        data && { ...data, items: [original, ...data.items.filter((item) => item.experience.id !== exp.id)] }
      );
      setActionError(err instanceof Error ? err.message : "Could not remove saved plan.");
    } finally {
      setUnsavingIds((prev) => {
        const next = { ...prev };
        delete next[exp.id];
        return next;
      });
    }
  }

  async function executeConfirmed() {
    if (!confirmAction) return;
    const { kind, experienceId, title } = confirmAction;
    setBusyId(experienceId);
    setActionError("");
    setNotice("");
    try {
      if (kind === "cancel") {
        await cancelExperience(experienceId);
        setNotice(`"${title}" cancelled.`);
      } else if (kind === "delete") {
        await deleteDraftExperience(experienceId);
        setNotice(`Draft "${title}" deleted.`);
      } else if (kind === "leave") {
        await leaveExperience(experienceId);
        setNotice(`You left "${title}".`);
      } else {
        await leaveExperience(experienceId);
        setNotice(`Withdrew your request for "${title}".`);
      }
      setConfirmAction(null);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Action failed.");
      setConfirmAction(null);
    } finally {
      setBusyId(null);
    }
  }

  const filteredHost = hostItems.filter((item) => matchesHostingTab(item, hostTab));

  function renderLoadingSkeleton() {
    return (
      <div className="divide-y divide-[var(--border)]" role="status" aria-label="Loading activities">
        {[1, 2, 3].map((row) => (
          <div key={row} className="flex items-center gap-4 py-4">
            <div className="h-20 w-24 shrink-0 animate-pulse rounded-xl bg-[var(--surface-subtle)]" />
            <div className="grid min-w-0 flex-1 gap-2">
              <div className="h-3.5 w-20 animate-pulse rounded-full bg-[var(--surface-subtle)]" />
              <div className="h-5 w-48 max-w-full animate-pulse rounded-lg bg-[var(--surface-tint)]" />
              <div className="h-3.5 w-36 max-w-full animate-pulse rounded-lg bg-[var(--surface-subtle)]" />
            </div>
          </div>
        ))}
      </div>
    );
  }

  function renderErrorCard(title: string, message: string, onRetry: () => void) {
    return (
      <div
        role="alert"
        className="flex flex-col items-start justify-between gap-4 rounded-2xl border border-[var(--danger)]/25 bg-[var(--danger-soft)] p-5 sm:flex-row sm:items-center"
      >
        <div className="flex items-start gap-3">
          <WarningCircle className="mt-0.5 h-5 w-5 shrink-0 text-[var(--danger)]" weight="fill" aria-hidden="true" />
          <div>
            <p className="text-sm font-bold text-[var(--ink)]">{title}</p>
            <p className="mt-0.5 text-sm text-[var(--ink-secondary)]">{message}</p>
          </div>
        </div>
        <Button type="button" variant="secondary" size="sm" onClick={onRetry}>
          <ArrowCounterClockwise className="h-3.5 w-3.5" weight="bold" aria-hidden="true" />
          <span>Retry</span>
        </Button>
      </div>
    );
  }

  return (
    <div className="grid min-w-0 gap-4 md:gap-6">
      {/* Compact Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[var(--ink)] sm:text-3xl">
            My Activities
          </h1>
        </div>
        <Link href="/home/host" className={buttonClasses({ variant: "primary", size: "sm" })}>
          <Plus className="h-4 w-4" weight="bold" aria-hidden="true" />
          <span>New plan</span>
        </Link>
      </div>

      {/* Primary Section Navigation: Hosting / Going / Requests / Saved */}
      <div
        role="tablist"
        aria-label="Activity sections"
        className="flex border-b border-[var(--border)]"
      >
        {sectionTabs.map((tab) => {
          const active = section === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => handleSectionChange(tab.id)}
              className={`relative min-h-11 min-w-0 flex-1 px-1 py-2.5 text-center text-sm font-semibold transition-colors sm:flex-initial sm:px-5 ${
                active
                  ? "text-[var(--ink)]"
                  : "text-[var(--ink-muted)] hover:text-[var(--ink-secondary)]"
              }`}
            >
              <span>{tab.label}</span>
              {active && (
                <span
                  aria-hidden="true"
                  className="absolute inset-x-3 bottom-0 h-0.5 rounded-full bg-[var(--accent)]"
                />
              )}
            </button>
          );
        })}
      </div>

      {actionError && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-[var(--danger)]/30 bg-[var(--danger-soft)] px-4 py-3 text-sm font-medium text-[var(--danger)]"
        >
          <WarningCircle className="mt-0.5 h-4 w-4 shrink-0" weight="fill" aria-hidden="true" />
          <span>{actionError}</span>
        </div>
      )}

      {notice && (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-xl border border-[var(--success)]/30 bg-[var(--success-soft)] px-4 py-3 text-sm font-medium text-[var(--success)]"
        >
          <CheckCircle className="mt-0.5 h-4 w-4 shrink-0" weight="fill" aria-hidden="true" />
          <span>{notice}</span>
        </div>
      )}

      {/* SECTION 1: HOSTING */}
      {section === "hosting" && (
        <div className="grid gap-5">
          <div
            role="tablist"
            aria-label="Filter hosted activities"
            className="no-scrollbar -mx-4 flex snap-x scroll-px-4 gap-1 overflow-x-auto px-4 py-1 md:mx-0 md:flex-wrap md:px-0"
          >
            {hostingTabs.map((tab) => {
              const count = hostItems.filter((item) => matchesHostingTab(item, tab.id)).length;
              const active = hostTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setHostTab(tab.id)}
                  className={`inline-flex min-h-11 shrink-0 snap-start items-center gap-1.5 rounded-lg px-2.5 text-sm focus-visible:outline-offset-[-2px] font-semibold transition-colors ${
                    active
                      ? "bg-[var(--ink)] text-[var(--canvas)]"
                      : "bg-[var(--surface-subtle)] text-[var(--ink-secondary)] hover:text-[var(--ink)]"
                  }`}
                >
                  <span>{tab.label}</span>
                  {hostLoadState === "success" && (
                    <span className="font-mono text-[11px] opacity-75">{count}</span>
                  )}
                </button>
              );
            })}
          </div>

          {hostLoadState === "loading" && renderLoadingSkeleton()}

          {hostLoadState === "error" &&
            renderErrorCard("Could not load your hosted plans", hostError, () => {
              void host.refetch();
            })}

          {hostLoadState === "success" && filteredHost.length === 0 && (
            <div className="border-t border-[var(--border)] py-6 sm:py-9">
              <h2 className="text-lg font-bold text-[var(--ink)]">
                {hostTab === "all" ? "No hosted plans yet" : `No ${hostTab} experiences`}
              </h2>
              <p className="mt-1.5 text-sm text-[var(--ink-secondary)] sm:mx-auto sm:max-w-md">
                Start a draft, upload a cover photo, and publish when you are ready to invite people.
              </p>
              <div className="mt-5">
                <Link
                  href="/home/host"
                  className={buttonClasses({ variant: "primary", size: "md" })}
                >
                  Create an experience
                </Link>
              </div>
            </div>
          )}

          {hostLoadState === "success" && filteredHost.length > 0 && (
            <div className="divide-y divide-[var(--border)] border-t border-[var(--border)]">
              {filteredHost.map((exp) => {
                const badge = stateMeta[exp.temporalState];
                const isBusy = busyId === exp.id;
                const confirmed = exp.confirmedCount ?? 0;

                return (
                  <article
                    key={exp.id}
                    className="flex flex-col justify-between gap-4 py-5 sm:flex-row sm:items-center"
                  >
                    <div className="flex min-w-0 items-start gap-3">
                      <div className="relative h-20 w-24 shrink-0 overflow-hidden rounded-xl bg-[var(--surface-subtle)] sm:h-24 sm:w-32">
                        <AuthorizedThumbnail experience={exp} />
                      </div>

                      <div className="grid min-w-0 gap-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${badge.classes}`}
                          >
                            {badge.label}
                          </span>
                          {exp.category && (
                            <span className="text-xs font-medium text-[var(--ink-muted)]">
                              {exp.category.name}
                            </span>
                          )}
                        </div>

                        <h2 className="text-base leading-snug font-bold tracking-tight [overflow-wrap:anywhere] text-[var(--ink)] sm:text-lg">
                          {exp.title || "Untitled draft"}
                        </h2>

                        <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1 text-xs text-[var(--ink-secondary)]">
                          <span className="inline-flex items-center gap-1">
                            <CalendarBlank className="h-3.5 w-3.5 text-[var(--ink-muted)]" weight="regular" aria-hidden="true" />
                            {formatExperienceDate(exp.startsAt)}
                          </span>
                          {exp.location && (
                            <span className="inline-flex items-center gap-1">
                              <MapPin className="h-3.5 w-3.5 text-[var(--ink-muted)]" weight="regular" aria-hidden="true" />
                              {exp.location.name}
                            </span>
                          )}
                          {exp.maxCapacity && (
                            <span className="inline-flex items-center gap-1">
                              <Users className="h-3.5 w-3.5 text-[var(--ink-muted)]" weight="regular" aria-hidden="true" />
                              {exp.status === "PUBLISHED" || exp.status === "CANCELLED"
                                ? `${confirmed}/${exp.maxCapacity} going`
                                : `Max ${exp.maxCapacity}`}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 sm:shrink-0">
                      {exp.status === "DRAFT" && (
                        <>
                          <Link
                            href={`/home/host?id=${exp.id}`}
                            className={buttonClasses({ variant: "secondary", size: "sm" })}
                          >
                            <PencilSimple className="h-3.5 w-3.5" weight="regular" aria-hidden="true" />
                            <span>Resume</span>
                          </Link>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => setPreviewItem(exp)}
                          >
                            <Eye className="h-3.5 w-3.5" weight="regular" aria-hidden="true" />
                            <span>Preview</span>
                          </Button>
                          <Button
                            type="button"
                            variant="primary"
                            size="sm"
                            busy={isBusy}
                            onClick={() => handlePublish(exp)}
                          >
                            Publish
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            aria-label="Delete draft"
                            disabled={isBusy}
                            onClick={() =>
                              setConfirmAction({
                                kind: "delete",
                                experienceId: exp.id,
                                title: exp.title || "Untitled draft",
                              })
                            }
                            className="text-[var(--danger)] hover:bg-[var(--danger-soft)] hover:text-[var(--danger)]"
                          >
                            <Trash className="h-4 w-4" weight="regular" aria-hidden="true" />
                          </Button>
                        </>
                      )}

                      {exp.status === "PUBLISHED" && (
                        <>
                          <Button
                            type="button"
                            variant="primary"
                            size="sm"
                            onClick={() => setParticipantsTarget(exp)}
                          >
                            <Users className="h-3.5 w-3.5" weight="regular" aria-hidden="true" />
                            <span>Participants</span>
                          </Button>
                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            busy={chatOpeningId === exp.id}
                            onClick={() => void handleOpenGroupChat(exp.id)}
                          >
                            <ChatCircleDots className="h-3.5 w-3.5" weight="regular" aria-hidden="true" />
                            <span>Chat</span>
                          </Button>
                          <Link
                            href={`/experiences/${exp.slug}`}
                            className={buttonClasses({ variant: "secondary", size: "sm" })}
                          >
                            <ArrowSquareOut className="h-3.5 w-3.5" weight="regular" aria-hidden="true" />
                            <span>View</span>
                          </Link>
                          {exp.temporalState !== "COMPLETED" && (
                            <>
                              <Link
                                href={`/home/host?id=${exp.id}`}
                                className={buttonClasses({ variant: "ghost", size: "sm" })}
                              >
                                <PencilSimple className="h-3.5 w-3.5" weight="regular" aria-hidden="true" />
                                <span>Edit</span>
                              </Link>
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                disabled={isBusy}
                                onClick={() =>
                                  setConfirmAction({
                                    kind: "cancel",
                                    experienceId: exp.id,
                                    title: exp.title || "Experience",
                                  })
                                }
                                className="text-[var(--danger)] hover:bg-[var(--danger-soft)] hover:text-[var(--danger)]"
                              >
                                <Prohibit className="h-3.5 w-3.5" weight="regular" aria-hidden="true" />
                                <span>Cancel</span>
                              </Button>
                            </>
                          )}
                        </>
                      )}

                      {exp.status === "CANCELLED" && (
                        <>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => setParticipantsTarget(exp)}
                          >
                            <Users className="h-3.5 w-3.5" weight="regular" aria-hidden="true" />
                            <span>Participants</span>
                          </Button>
                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            busy={chatOpeningId === exp.id}
                            onClick={() => void handleOpenGroupChat(exp.id)}
                          >
                            <ChatCircleDots className="h-3.5 w-3.5" weight="regular" aria-hidden="true" />
                            <span>Chat</span>
                          </Button>
                          <Link
                            href={`/experiences/${exp.slug}`}
                            className={buttonClasses({ variant: "secondary", size: "sm" })}
                          >
                            <ArrowSquareOut className="h-3.5 w-3.5" weight="regular" aria-hidden="true" />
                            <span>View notice</span>
                          </Link>
                        </>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* SECTION 2: GOING */}
      {section === "going" && (
        <div className="grid gap-5">
          {goingLoadState === "loading" && renderLoadingSkeleton()}

          {goingLoadState === "error" &&
            renderErrorCard("Could not load plans you are going to", goingError, () => {
              void going.refetch();
            })}

          {goingLoadState === "success" && goingItems.length === 0 && (
            <div className="flex flex-col items-start gap-3 border-t border-[var(--border)] py-10 sm:items-center sm:py-14 sm:text-center">
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[var(--surface-subtle)] text-[var(--ink-muted)]">
                <Compass className="h-5 w-5" weight="regular" aria-hidden="true" />
              </div>
              <div>
                <h2 className="text-lg font-bold text-[var(--ink)]">No confirmed plans yet</h2>
                <p className="mt-1 max-w-md text-sm text-[var(--ink-secondary)]">
                  Join an activity in Discover to see your upcoming meetup schedule and meeting
                  details here.
                </p>
              </div>
              <Link
                href="/home/discover"
                className={buttonClasses({ variant: "primary", size: "md" })}
              >
                Explore Discover
              </Link>
            </div>
          )}

          {goingLoadState === "success" && goingItems.length > 0 && (
            <div className="divide-y divide-[var(--border)] border-t border-[var(--border)]">
              {goingItems.map((item) => {
                const exp = item.experience;
                const isCancelled = exp.temporalState === "CANCELLED";
                const isCompleted = exp.temporalState === "COMPLETED";
                const isOngoing = exp.temporalState === "ONGOING";
                const startsAtMs = exp.startsAt ? new Date(exp.startsAt).getTime() : null;
                const hasStarted =
                  isOngoing || isCompleted || (startsAtMs !== null && startsAtMs <= mountNowMs);
                const badge = stateMeta[exp.temporalState];

                return (
                  <article
                    key={item.participation.id}
                    className="flex flex-col justify-between gap-4 py-5 sm:flex-row sm:items-center"
                  >
                    <div className="flex min-w-0 items-start gap-3">
                      <Link
                        href={`/experiences/${exp.slug}`}
                        className="relative h-20 w-24 shrink-0 overflow-hidden rounded-xl bg-[var(--surface-subtle)] sm:h-24 sm:w-32"
                      >
                        <PublicThumbnail experience={exp} />
                      </Link>

                      <div className="grid min-w-0 gap-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                              isCancelled
                                ? badge.classes
                                : isCompleted
                                  ? badge.classes
                                  : "bg-[var(--success-soft)] text-[var(--success)]"
                            }`}
                          >
                            {isCancelled
                              ? "Cancelled by host"
                              : isCompleted
                                ? "Ended"
                                : isOngoing
                                  ? "Ongoing"
                                  : "Going"}
                          </span>
                          {exp.category && (
                            <span className="text-xs font-medium text-[var(--ink-muted)]">
                              {exp.category.name}
                            </span>
                          )}
                        </div>

                        <Link
                          href={`/experiences/${exp.slug}`}
                          className="text-base leading-snug font-bold tracking-tight [overflow-wrap:anywhere] text-[var(--ink)] hover:text-[var(--accent)] sm:text-lg"
                        >
                          {exp.title || "Experience"}
                        </Link>

                        <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1 text-xs text-[var(--ink-secondary)]">
                          <span className="inline-flex items-center gap-1">
                            <CalendarBlank className="h-3.5 w-3.5 text-[var(--ink-muted)]" weight="regular" aria-hidden="true" />
                            {formatExperienceDate(exp.startsAt)}
                          </span>
                          {exp.location && (
                            <span className="inline-flex items-center gap-1">
                              <MapPin className="h-3.5 w-3.5 text-[var(--ink-muted)]" weight="regular" aria-hidden="true" />
                              {exp.location.name}
                            </span>
                          )}
                        </div>

                        {!isCancelled && item.privateDetails?.meetingPoint && (
                          <p className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--ink)]">
                            <LockOpen className="h-3.5 w-3.5 shrink-0 text-[var(--success)]" weight="fill" aria-hidden="true" />
                            <span className="truncate">
                              Meet at: {item.privateDetails.meetingPoint}
                            </span>
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 sm:shrink-0">
                      <Button
                        type="button"
                        variant="primary"
                        size="sm"
                        busy={chatOpeningId === exp.id}
                        onClick={() => void handleOpenGroupChat(exp.id)}
                      >
                        <ChatCircleDots className="h-3.5 w-3.5" weight="regular" aria-hidden="true" />
                        <span>Group chat</span>
                      </Button>
                      <Link
                        href={`/experiences/${exp.slug}`}
                        className={buttonClasses({ variant: "secondary", size: "sm" })}
                      >
                        <ArrowSquareOut className="h-3.5 w-3.5" weight="regular" aria-hidden="true" />
                        <span>View</span>
                      </Link>
                      {!isCancelled && !hasStarted && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          disabled={busyId === exp.id}
                          onClick={() =>
                            setConfirmAction({
                              kind: "leave",
                              experienceId: exp.id,
                              title: exp.title || "this experience",
                            })
                          }
                          className="text-[var(--danger)] hover:bg-[var(--danger-soft)] hover:text-[var(--danger)]"
                        >
                          Leave
                        </Button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* SECTION 3: REQUESTS */}
      {section === "requests" && (
        <div className="grid gap-5">
          {requestsLoadState === "loading" && renderLoadingSkeleton()}

          {requestsLoadState === "error" &&
            renderErrorCard("Could not load your requests", requestsError, () => {
              void requests.refetch();
            })}

          {requestsLoadState === "success" && requestItems.length === 0 && (
            <div className="flex flex-col items-start gap-3 border-t border-[var(--border)] py-10 sm:items-center sm:py-14 sm:text-center">
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[var(--surface-subtle)] text-[var(--ink-muted)]">
                <Users className="h-5 w-5" weight="regular" aria-hidden="true" />
              </div>
              <div>
                <h2 className="text-lg font-bold text-[var(--ink)]">No join requests yet</h2>
                <p className="mt-1 max-w-md text-sm text-[var(--ink-secondary)]">
                  Requests you send to approval-based experiences and past status updates appear
                  here.
                </p>
              </div>
              <Link
                href="/home/explore"
                className={buttonClasses({ variant: "primary", size: "md" })}
              >
                Browse Explore
              </Link>
            </div>
          )}

          {requestsLoadState === "success" && requestItems.length > 0 && (
            <div className="divide-y divide-[var(--border)] border-t border-[var(--border)]">
              {requestItems.map((item) => {
                const exp = item.experience;
                const p = item.participation;
                const isCancelled = exp.temporalState === "CANCELLED";
                const startsAtMs = exp.startsAt ? new Date(exp.startsAt).getTime() : null;
                const hasStarted =
                  exp.temporalState === "ONGOING" ||
                  exp.temporalState === "COMPLETED" ||
                  (startsAtMs !== null && startsAtMs <= mountNowMs);
                const badge = isCancelled
                  ? { label: "Cancelled by host", classes: stateMeta.CANCELLED.classes }
                  : requestStatusMeta[p.status];

                return (
                  <article
                    key={p.id}
                    className="flex flex-col justify-between gap-4 py-5 sm:flex-row sm:items-center"
                  >
                    <div className="flex min-w-0 items-start gap-3">
                      <Link
                        href={`/experiences/${exp.slug}`}
                        className="relative h-20 w-24 shrink-0 overflow-hidden rounded-xl bg-[var(--surface-subtle)] sm:h-24 sm:w-32"
                      >
                        <PublicThumbnail experience={exp} />
                      </Link>

                      <div className="grid min-w-0 gap-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${badge.classes}`}
                          >
                            {badge.label}
                          </span>
                          {exp.category && (
                            <span className="text-xs font-medium text-[var(--ink-muted)]">
                              {exp.category.name}
                            </span>
                          )}
                        </div>

                        <Link
                          href={`/experiences/${exp.slug}`}
                          className="text-base leading-snug font-bold tracking-tight [overflow-wrap:anywhere] text-[var(--ink)] hover:text-[var(--accent)] sm:text-lg"
                        >
                          {exp.title || "Experience"}
                        </Link>

                        <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1 text-xs text-[var(--ink-secondary)]">
                          <span className="inline-flex items-center gap-1">
                            <CalendarBlank className="h-3.5 w-3.5 text-[var(--ink-muted)]" weight="regular" aria-hidden="true" />
                            {formatExperienceDate(exp.startsAt)}
                          </span>
                          {exp.location && (
                            <span className="inline-flex items-center gap-1">
                              <MapPin className="h-3.5 w-3.5 text-[var(--ink-muted)]" weight="regular" aria-hidden="true" />
                              {exp.location.name}
                            </span>
                          )}
                        </div>

                        {p.message && (
                          <p className="line-clamp-2 text-xs text-[var(--ink-muted)]">
                            Note: {p.message}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 sm:shrink-0">
                      <Button
                        type="button"
                        variant="primary"
                        size="sm"
                        busy={chatOpeningId === exp.id}
                        onClick={() => void handleOpenGroupChat(exp.id)}
                      >
                        <ChatCircleDots className="h-3.5 w-3.5" weight="regular" aria-hidden="true" />
                        <span>Group chat</span>
                      </Button>
                      <Link
                        href={`/experiences/${exp.slug}`}
                        className={buttonClasses({ variant: "secondary", size: "sm" })}
                      >
                        <ArrowSquareOut className="h-3.5 w-3.5" weight="regular" aria-hidden="true" />
                        <span>View</span>
                      </Link>
                      {p.status === "PENDING" && !isCancelled && !hasStarted && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          disabled={busyId === exp.id}
                          onClick={() =>
                            setConfirmAction({
                              kind: "withdraw",
                              experienceId: exp.id,
                              title: exp.title || "this experience",
                            })
                          }
                          className="text-[var(--danger)] hover:bg-[var(--danger-soft)] hover:text-[var(--danger)]"
                        >
                          Withdraw
                        </Button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* SECTION 4: SAVED */}
      {section === "saved" && (
        <div className="grid gap-5">
          {savedLoadState === "loading" && renderLoadingSkeleton()}

          {savedLoadState === "error" &&
            renderErrorCard("Could not load saved experiences", savedError, () => {
              void saved.refetch();
            })}

          {savedLoadState === "success" && savedItems.length === 0 && (
            <div className="flex flex-col items-start gap-3 border-t border-[var(--border)] py-10 sm:items-center sm:py-14 sm:text-center">
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[var(--surface-subtle)] text-[var(--ink-muted)]">
                <BookmarkSimple className="h-5 w-5" weight="regular" aria-hidden="true" />
              </div>
              <div>
                <h2 className="text-lg font-bold text-[var(--ink)]">No saved plans yet</h2>
                <p className="mt-1 max-w-md text-sm text-[var(--ink-secondary)]">
                  Tap the bookmark icon on any experience you want to keep track of.
                </p>
              </div>
              <Link
                href="/home/discover"
                className={buttonClasses({ variant: "primary", size: "md" })}
              >
                Explore Discover
              </Link>
            </div>
          )}

          {savedLoadState === "success" && savedItems.length > 0 && (
            <div className="grid grid-cols-1 gap-x-6 gap-y-8 border-t border-[var(--border)] pt-6 sm:grid-cols-2 lg:grid-cols-3">
              {savedItems.map((saved) => (
                <div key={saved.experience.id} className="grid gap-2">
                  <LiveExperienceCard
                    experience={{ ...saved.experience, isSaved: true }}
                    saving={Boolean(unsavingIds[saved.experience.id])}
                    onToggleSave={handleUnsave}
                  />
                  {saved.experience.temporalState === "CANCELLED" && (
                    <p className="text-xs font-semibold text-[var(--danger)]">
                      Cancelled by host
                    </p>
                  )}
                  {saved.experience.temporalState === "COMPLETED" && (
                    <p className="text-xs font-medium text-[var(--ink-muted)]">
                      This experience has ended
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Host Participants Sheet */}
      <HostParticipantsSheet
        experience={participantsTarget}
        onClose={() => setParticipantsTarget(null)}
        onChanged={() => {
          void host.refetch();
        }}
      />

      {/* Draft preview modal / bottom sheet */}
      {previewItem && (
        <Modal
          onDismiss={() => setPreviewItem(null)}
          aria-labelledby="draft-preview-title"
          className="flex items-end justify-center bg-black/50 sm:items-center sm:p-4"
        >
          <div className="max-h-[85dvh] w-full max-w-lg overflow-y-auto rounded-t-3xl border border-[var(--border)] bg-[var(--surface)] p-6 shadow-[var(--shadow-elevated)] sm:rounded-2xl">
            <div className="flex items-start justify-between gap-4 border-b border-[var(--border)] pb-4">
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-[var(--accent)]">
                  Draft preview
                </p>
                <h3 id="draft-preview-title" className="mt-1 text-xl font-bold text-[var(--ink)]">
                  {previewItem.title || "Untitled draft"}
                </h3>
              </div>
              <button
                type="button"
                aria-label="Close preview"
                onClick={() => setPreviewItem(null)}
                className="flex h-9 w-9 items-center justify-center rounded-full bg-[var(--surface-subtle)] text-[var(--ink)]"
              >
                <X className="h-4 w-4" weight="bold" aria-hidden="true" />
              </button>
            </div>

            <div className="mt-4 grid gap-3 text-sm text-[var(--ink-secondary)]">
              <p>{previewItem.description || "No description added yet."}</p>
              <p>
                <strong className="text-[var(--ink)]">Category:</strong>{" "}
                {previewItem.category?.name ?? "Not selected"}
              </p>
              <p>
                <strong className="text-[var(--ink)]">Town:</strong>{" "}
                {previewItem.location?.name ?? "Not selected"}
              </p>
              <p>
                <strong className="text-[var(--ink)]">Meeting point (private):</strong>{" "}
                {previewItem.meetingPoint || "Not set"}
              </p>
              {previewItem.destination && (
                <p>
                  <strong className="text-[var(--ink)]">Destination:</strong>{" "}
                  {previewItem.destination}
                </p>
              )}
              <p>
                <strong className="text-[var(--ink)]">Schedule:</strong>{" "}
                {formatExperienceScheduleRange(previewItem.startsAt, previewItem.endsAt)}
              </p>
              <p>
                <strong className="text-[var(--ink)]">Capacity:</strong>{" "}
                {previewItem.maxCapacity ?? "Not set"}
              </p>
            </div>

            <div className="mt-6 flex justify-end gap-2 border-t border-[var(--border)] pt-4">
              <Button type="button" variant="secondary" size="sm" onClick={() => setPreviewItem(null)}>
                Close
              </Button>
              <Link
                href={`/home/host?id=${previewItem.id}`}
                className={buttonClasses({ variant: "primary", size: "sm" })}
              >
                Continue editing
              </Link>
            </div>
          </div>
        </Modal>
      )}

      {/* Confirmation bottom sheet / modal */}
      {confirmAction && (
        <Modal
          onDismiss={() => busyId !== confirmAction.experienceId && setConfirmAction(null)}
          aria-labelledby="confirm-action-title"
          className="flex items-end justify-center bg-black/50 sm:items-center sm:p-4"
        >
          <div className="max-h-[90dvh] overflow-y-auto overscroll-contain w-full max-w-md rounded-t-3xl border border-[var(--border)] bg-[var(--surface)] p-6 shadow-[var(--shadow-elevated)] sm:rounded-2xl">
            <h3 id="confirm-action-title" className="text-lg font-bold text-[var(--ink)]">
              {confirmAction.kind === "delete"
                ? "Delete this draft permanently?"
                : confirmAction.kind === "cancel"
                  ? "Cancel this experience?"
                  : confirmAction.kind === "withdraw"
                    ? "Withdraw your request?"
                    : "Leave this experience?"}
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-[var(--ink-secondary)]">
              {confirmAction.kind === "delete"
                ? `This permanently deletes "${confirmAction.title}" and any uploaded cover image.`
                : confirmAction.kind === "cancel"
                  ? `Cancelling "${confirmAction.title}" removes it from upcoming discovery and marks its link as cancelled.`
                  : confirmAction.kind === "withdraw"
                    ? `Your pending request for "${confirmAction.title}" will be withdrawn.`
                    : `Your confirmed spot in "${confirmAction.title}" will be released.`}
            </p>
            <div className="mt-6 flex flex-wrap justify-end gap-2.5 pb-[env(safe-area-inset-bottom)] sm:pb-0">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={busyId === confirmAction.experienceId}
                onClick={() => setConfirmAction(null)}
              >
                Keep it
              </Button>
              <Button
                type="button"
                variant="danger"
                size="sm"
                busy={busyId === confirmAction.experienceId}
                onClick={executeConfirmed}
              >
                {confirmAction.kind === "delete"
                  ? "Delete draft"
                  : confirmAction.kind === "cancel"
                    ? "Confirm cancel"
                    : confirmAction.kind === "withdraw"
                      ? "Withdraw request"
                      : "Leave experience"}
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
