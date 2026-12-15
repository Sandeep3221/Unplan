"use client";

import { Modal } from "@/components/ui/modal";
import Image from "next/image";
import { AuthorizedMediaImage } from "@/components/ui/authorized-media-image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  Archive,
  ArrowLeft,
  CalendarBlank,
  ChatCircleDots,
  Check,
  Crown,
  Globe,
  Lock,
  MapPin,
  Plus,
  Prohibit,
  ShieldCheck,
  User,
  UserMinus,
  UsersThree,
  WarningCircle,
  X,
} from "@phosphor-icons/react";
import { CommunityFeed } from "@/components/features/community-feed";
import { LiveExperienceCard } from "@/components/features/experience-card";
import { ExperienceShareButton } from "@/components/features/experience-detail-actions";
import { ReportSheet } from "@/components/features/report-sheet";
import { Button, buttonClasses } from "@/components/ui/button";
import { Field, inputBaseClasses } from "@/components/ui/field";
import { InterestIcon } from "@/lib/interests";
import { AUTH_SESSION_CHANGED } from "@/lib/auth/token";
import {
  approveCommunityMember,
  archiveCommunity,
  getCommunityBySlug,
  joinCommunity,
  leaveCommunity,
  listCommunityMembers,
  rejectCommunityMember,
  removeCommunityMember,
  updateCommunity,
  updateCommunityMemberRole,
  uploadCommunityImage,
} from "@/services/communities";
import {
  getCategories,
  getPublicLocations,
  listPublicExperiences,
  resolveApiMediaUrl,
  saveExperience,
  tryGetBearerToken,
  unsaveExperience,
} from "@/services/experiences";
import { openCommunityConversation } from "@/services/messaging";
import type {
  CommunityDetail,
  CommunityMemberItem,
  CommunityVisibility,
} from "@/types/community";
import type { CategoryOption, LocationOption, PublicExperience } from "@/types/experience";

type TabId = "feed" | "experiences" | "members" | "about";
type LoadState = "loading" | "error" | "success";

export function CommunityDetailClient({
  slug,
  initialCommunity,
}: {
  slug: string;
  initialCommunity: CommunityDetail;
}) {
  const reduce = useReducedMotion();
  const router = useRouter();

  const [community, setCommunity] = useState<CommunityDetail>(initialCommunity);
  const [chatBusy, setChatBusy] = useState(false);
  const [signedIn, setSignedIn] = useState(false);
  const [authResolved, setAuthResolved] = useState(false);
  const [tab, setTab] = useState<TabId>("feed");

  // Join / Leave sheets
  const [requestSheetOpen, setRequestSheetOpen] = useState(false);
  const [requestMessage, setRequestMessage] = useState("");
  const [leaveConfirmOpen, setLeaveConfirmOpen] = useState(false);
  const [archiveConfirmOpen, setArchiveConfirmOpen] = useState(false);
  const [membershipBusy, setMembershipBusy] = useState(false);
  const [actionError, setActionError] = useState("");

  // Experiences tab
  const [expItems, setExpItems] = useState<PublicExperience[]>([]);
  const [expState, setExpState] = useState<LoadState>("loading");
  const [expError, setExpError] = useState("");
  const [expTick, setExpTick] = useState(0);
  const [savingExpIds, setSavingExpIds] = useState<Record<string, boolean>>({});

  // Members tab
  const [membersView, setMembersView] = useState<"ACTIVE" | "PENDING">("ACTIVE");
  const [members, setMembers] = useState<CommunityMemberItem[]>([]);
  const [membersState, setMembersState] = useState<LoadState>("loading");
  const [membersError, setMembersError] = useState("");
  const [memberBusyId, setMemberBusyId] = useState<string | null>(null);
  const [membersTick, setMembersTick] = useState(0);

  // Settings (About tab, owner only)
  const [categories, setCategories] = useState<CategoryOption[]>([]);
  const [locations, setLocations] = useState<LocationOption[]>([]);
  const [editingSettings, setEditingSettings] = useState(false);
  const [editName, setEditName] = useState(initialCommunity.name);
  const [editDesc, setEditDesc] = useState(initialCommunity.description);
  const [editGuidelines, setEditGuidelines] = useState(initialCommunity.guidelines ?? "");
  const [editCategoryId, setEditCategoryId] = useState(initialCommunity.category.id);
  const [editLocationId, setEditLocationId] = useState(initialCommunity.location.id);
  const [editVisibility, setEditVisibility] = useState<CommunityVisibility>(
    initialCommunity.visibility
  );
  const [settingsBusy, setSettingsBusy] = useState(false);

  // Hydrate authenticated view on mount
  useEffect(() => {
    let pending: AbortController | undefined;
    function discardPrivateState() {
      setCommunity(initialCommunity);
      setExpItems([]);
      setMembers([]);
      setExpState("loading");
      setMembersState("loading");
      setEditingSettings(false);
    }

    function revalidate(initial: boolean) {
      pending?.abort();
      pending = new AbortController();
      const { signal } = pending;
      void tryGetBearerToken()
        .then((token) => {
          if (signal.aborted) return null;
          if (!token) {
            setSignedIn(false);
            setAuthResolved(true);
            discardPrivateState();
            return null;
          }
          setSignedIn(true);
          return getCommunityBySlug(slug, true, signal);
        })
        .then((fresh) => {
          if (signal.aborted || !fresh) return;
          setCommunity(fresh);
          if (fresh.isPreviewOnly) {
            setExpItems([]);
            setMembers([]);
            setExpState("loading");
            setMembersState("loading");
            setEditingSettings(false);
          }
          if (initial) {
            setEditName(fresh.name);
            setEditDesc(fresh.description);
            setEditGuidelines(fresh.guidelines ?? "");
            setEditCategoryId(fresh.category.id);
            setEditLocationId(fresh.location.id);
            setEditVisibility(fresh.visibility);
          }
          setAuthResolved(true);
        })
        .catch(() => {
          if (signal.aborted) return;
          if (initialCommunity.visibility === "PRIVATE") discardPrivateState();
          setAuthResolved(true);
        });
    }

    function onVisibility() {
      if (initialCommunity.visibility === "PRIVATE" && document.visibilityState === "visible") revalidate(false);
    }
    function onSessionChange() {
      discardPrivateState();
      revalidate(true);
    }
    revalidate(true);
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener(AUTH_SESSION_CHANGED, onSessionChange);
    return () => {
      pending?.abort();
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener(AUTH_SESSION_CHANGED, onSessionChange);
    };
  }, [initialCommunity, slug]);

  // Fetch experiences when tab === "experiences"
  useEffect(() => {
    if (tab !== "experiences" || community.isPreviewOnly) return;
    let active = true;
    listPublicExperiences({ communityId: community.id, timeframe: "upcoming", limit: 24 }, true)
      .then((res) => {
        if (!active) return;
        setExpItems(res.items);
        setExpError("");
        setExpState("success");
      })
      .catch((err) => {
        if (!active) return;
        setExpItems([]);
        setExpError(err instanceof Error ? err.message : "Could not load community experiences.");
        setExpState("error");
      });
    return () => {
      active = false;
    };
  }, [tab, community.id, community.isPreviewOnly, expTick]);

  // Fetch members when tab === "members"
  useEffect(() => {
    if (tab !== "members" || community.isPreviewOnly) return;
    let active = true;
    listCommunityMembers(community.id, membersView, 1)
      .then((res) => {
        if (!active) return;
        setMembers(res.items);
        setMembersError("");
        setMembersState("success");
      })
      .catch((err) => {
        if (!active) return;
        setMembers([]);
        setMembersError(err instanceof Error ? err.message : "Could not load members.");
        setMembersState("error");
      });
    return () => {
      active = false;
    };
  }, [tab, community.id, community.isPreviewOnly, membersView, membersTick]);

  // Fetch categories/locations if owner opens settings
  useEffect(() => {
    if (!editingSettings || categories.length > 0) return;
    Promise.all([getCategories(), getPublicLocations()])
      .then(([cats, locs]) => {
        setCategories(cats);
        setLocations(locs);
      })
      .catch(() => {});
  }, [editingSettings, categories.length]);

  const loginUrl = `/auth/login?next=${encodeURIComponent(`/communities/${community.slug}`)}`;
  const coverUrl = resolveApiMediaUrl(community.coverUrl);
  const avatarUrl = resolveApiMediaUrl(community.avatarUrl);
  const isArchived = community.status === "ARCHIVED";

  async function refreshCommunity() {
    const fresh = await getCommunityBySlug(slug, signedIn);
    setCommunity(fresh);
  }

  async function handleJoinAction() {
    if (membershipBusy) return;
    if (community.visibility === "PRIVATE" && !requestSheetOpen) {
      setActionError("");
      setRequestSheetOpen(true);
      return;
    }
    setMembershipBusy(true);
    setActionError("");
    try {
      const res = await joinCommunity(
        community.id,
        community.visibility === "PRIVATE" ? requestMessage.trim() || null : null
      );
      setCommunity(res.community);
      setRequestMessage("");
      setRequestSheetOpen(false);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Unable to update membership.");
      setRequestSheetOpen(false);
    } finally {
      setMembershipBusy(false);
    }
  }

  async function handleLeaveAction() {
    if (membershipBusy) return;
    setMembershipBusy(true);
    setActionError("");
    try {
      await leaveCommunity(community.id);
      setLeaveConfirmOpen(false);
      await refreshCommunity();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Unable to leave community.");
      setLeaveConfirmOpen(false);
    } finally {
      setMembershipBusy(false);
    }
  }

  async function handleSaveSettings(event: React.FormEvent) {
    event.preventDefault();
    if (settingsBusy) return;
    setSettingsBusy(true);
    setActionError("");
    try {
      const updated = await updateCommunity(community.id, {
        name: editName.trim(),
        description: editDesc.trim(),
        guidelines: editGuidelines.trim() || null,
        categoryId: editCategoryId,
        locationId: editLocationId,
        visibility: editVisibility,
      });
      setCommunity(updated);
      setEditingSettings(false);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Could not save settings.");
    } finally {
      setSettingsBusy(false);
    }
  }

  async function handleUploadImage(kind: "avatar" | "cover", file: File | null) {
    if (!file || settingsBusy) return;
    setSettingsBusy(true);
    setActionError("");
    try {
      const updated = await uploadCommunityImage(community.id, kind, file);
      setCommunity(updated);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Failed to upload image.");
    } finally {
      setSettingsBusy(false);
    }
  }

  async function handleArchive() {
    if (settingsBusy) return;
    setSettingsBusy(true);
    setActionError("");
    try {
      const updated = await archiveCommunity(community.id);
      setCommunity(updated);
      setArchiveConfirmOpen(false);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Could not archive community.");
      setArchiveConfirmOpen(false);
    } finally {
      setSettingsBusy(false);
    }
  }

  async function handleMemberAction(
    memberId: string,
    action: "approve" | "reject" | "remove" | "promote" | "demote"
  ) {
    if (memberBusyId) return;
    setMemberBusyId(memberId);
    setActionError("");
    try {
      if (action === "approve") await approveCommunityMember(community.id, memberId);
      else if (action === "reject") await rejectCommunityMember(community.id, memberId);
      else if (action === "remove") await removeCommunityMember(community.id, memberId);
      else if (action === "promote") await updateCommunityMemberRole(community.id, memberId, "MODERATOR");
      else await updateCommunityMemberRole(community.id, memberId, "MEMBER");

      setMembersState("loading");
      setMembersTick((n) => n + 1);
      await refreshCommunity();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Action failed.");
    } finally {
      setMemberBusyId(null);
    }
  }

  async function handleToggleExperienceSave(exp: PublicExperience) {
    if (savingExpIds[exp.id]) return;
    const nextSaved = !exp.isSaved;
    setSavingExpIds((prev) => ({ ...prev, [exp.id]: true }));
    setExpItems((prev) => prev.map((e) => (e.id === exp.id ? { ...e, isSaved: nextSaved } : e)));
    try {
      if (nextSaved) await saveExperience(exp.id);
      else await unsaveExperience(exp.id);
    } catch {
      setExpItems((prev) => prev.map((e) => (e.id === exp.id ? { ...e, isSaved: !nextSaved } : e)));
    } finally {
      setSavingExpIds((prev) => {
        const next = { ...prev };
        delete next[exp.id];
        return next;
      });
    }
  }

  async function handleOpenClubChat() {
    if (chatBusy) return;
    setChatBusy(true);
    setActionError("");
    try {
      const conv = await openCommunityConversation(community.id);
      router.push(`/messages/${conv.id}`);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Could not open club chat.");
    } finally {
      setChatBusy(false);
    }
  }

  function renderJoinControl() {
    if (!authResolved) {
      return <div className="h-10 w-32 animate-pulse rounded-full bg-[var(--surface-subtle)]" />;
    }
    if (isArchived) {
      return (
        <div className="flex flex-wrap items-center gap-2">
          {community.myMembershipStatus === "ACTIVE" && (
            <Button
              type="button"
              variant="secondary"
              size="md"
              busy={chatBusy}
              onClick={handleOpenClubChat}
            >
              <ChatCircleDots className="h-4 w-4" weight="regular" aria-hidden="true" />
              <span>Club chat</span>
            </Button>
          )}
          <span className="inline-flex h-10 items-center gap-1.5 rounded-full bg-[var(--surface-subtle)] px-4 text-xs font-semibold text-[var(--ink-muted)]">
            <Archive className="h-4 w-4" weight="regular" aria-hidden="true" />
            <span>Archived</span>
          </span>
        </div>
      );
    }
    if (!signedIn) {
      return (
        <Link href={loginUrl} className={buttonClasses({ variant: "primary", size: "md" })}>
          {community.visibility === "PRIVATE" ? "Sign in to request" : "Sign in to join"}
        </Link>
      );
    }
    if (community.myMembershipStatus === "ACTIVE") {
      if (community.myRole === "OWNER") {
        return (
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="secondary"
              size="md"
              busy={chatBusy}
              onClick={handleOpenClubChat}
            >
              <ChatCircleDots className="h-4 w-4" weight="regular" aria-hidden="true" />
              <span>Club chat</span>
            </Button>
            <Link
              href={`/home/host?communityId=${community.id}`}
              className={buttonClasses({ variant: "primary", size: "md" })}
            >
              <Plus className="h-4 w-4" weight="bold" aria-hidden="true" />
              <span>Host event</span>
            </Link>
          </div>
        );
      }
      return (
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="secondary"
            size="md"
            busy={chatBusy}
            onClick={handleOpenClubChat}
          >
            <ChatCircleDots className="h-4 w-4" weight="regular" aria-hidden="true" />
            <span>Club chat</span>
          </Button>
          {community.canModerate && (
            <Link
              href={`/home/host?communityId=${community.id}`}
              className={buttonClasses({ variant: "primary", size: "md" })}
            >
              <Plus className="h-4 w-4" weight="bold" aria-hidden="true" />
              <span>Host event</span>
            </Link>
          )}
          <Button
            type="button"
            variant="secondary"
            size="md"
            onClick={() => setLeaveConfirmOpen(true)}
          >
            Joined · Leave
          </Button>
        </div>
      );
    }
    if (community.myMembershipStatus === "PENDING") {
      return (
        <Button
          type="button"
          variant="secondary"
          size="md"
          onClick={() => setLeaveConfirmOpen(true)}
        >
          Request pending · Cancel
        </Button>
      );
    }
    if (
      community.myMembershipStatus === "REJECTED" ||
      community.myMembershipStatus === "REMOVED"
    ) {
      return (
        <span className="text-xs font-semibold text-[var(--ink-muted)]">
          {community.myMembershipStatus === "REJECTED"
            ? "Request declined"
            : "Membership removed"}
        </span>
      );
    }
    return (
      <Button
        type="button"
        variant="primary"
        size="md"
        busy={membershipBusy}
        onClick={handleJoinAction}
      >
        {community.visibility === "PRIVATE" ? "Request to join" : "Join community"}
      </Button>
    );
  }

  return (
    <main className="mx-auto max-w-5xl px-4 pb-20 pt-4 sm:px-6 sm:pt-7 lg:px-8">
      <div className="mb-2 flex items-center justify-between gap-3">
        <Link
          href="/home/communities"
          className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-[var(--ink-secondary)] hover:text-[var(--ink)]"
        >
          <ArrowLeft className="h-4 w-4" weight="regular" aria-hidden="true" />
          <span>Communities</span>
        </Link>
        <ExperienceShareButton title={community.name} />
      </div>

      {/* Edge-to-edge Cover Image */}
      <div className="relative -mx-4 aspect-[16/9] max-h-[300px] overflow-hidden bg-[var(--surface-subtle)] sm:mx-0 sm:rounded-3xl">
        {coverUrl && community.visibility === "PRIVATE" ? (
          <AuthorizedMediaImage apiPath={community.coverUrl} alt={community.name} />
        ) : coverUrl ? (
          <Image unoptimized src={coverUrl} alt={community.name} fill priority className="object-cover" />
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-[var(--surface-tint)] text-[var(--ink-muted)]">
            <InterestIcon name={community.category.name} className="h-10 w-10 text-[var(--accent)]" />
          </div>
        )}
      </div>

      {/* Club Identity Header */}
      <section className="relative flex min-w-0 flex-col gap-3 border-b border-[var(--border)] py-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex items-start gap-4">
          <div className="relative flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-full bg-[var(--surface-tint)] ring-2 ring-[var(--canvas)] sm:h-20 sm:w-20">
            {avatarUrl && community.visibility === "PRIVATE" ? (
              <AuthorizedMediaImage apiPath={community.avatarUrl} alt="" />
            ) : avatarUrl ? (
              <Image unoptimized src={avatarUrl} alt={community.name} fill className="object-cover" />
            ) : (
              <UsersThree className="h-8 w-8 text-[var(--accent)]" weight="regular" aria-hidden="true" />
            )}
          </div>

          <div className="min-w-0 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
              <span className="text-[var(--accent)]">{community.category.name}</span>
              <span aria-hidden="true" className="text-[var(--ink-muted)]">·</span>
              <span className="inline-flex items-center gap-1 text-[var(--ink-secondary)]">
                {community.visibility === "PRIVATE" ? (
                  <Lock className="h-3.5 w-3.5" weight="regular" aria-hidden="true" />
                ) : (
                  <Globe className="h-3.5 w-3.5" weight="regular" aria-hidden="true" />
                )}
                <span>{community.visibility === "PRIVATE" ? "Private club" : "Public club"}</span>
              </span>
            </div>

            <h1 className="text-2xl leading-tight font-bold tracking-tight [overflow-wrap:anywhere] text-[var(--ink)] sm:text-3xl">
              {community.name}
            </h1>

            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--ink-muted)]">
              <span className="inline-flex items-center gap-1 text-[var(--ink-secondary)]">
                <MapPin className="h-3.5 w-3.5" weight="regular" aria-hidden="true" />
                <span>{community.location.name}, {community.location.district}</span>
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-medium text-[var(--ink-secondary)]">
                {community.activeMemberCount}{" "}
                {community.activeMemberCount === 1 ? "member" : "members"}
              </span>
            </div>
          </div>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {renderJoinControl()}
          {signedIn && !community.canManageSettings && (
            <ReportSheet
              targetType="COMMUNITY"
              targetId={community.id}
              targetLabel="community"
            />
          )}
        </div>
      </section>

      {actionError && (
        <div
          role="alert"
          className="mt-4 flex items-center gap-2 rounded-xl bg-[var(--danger-soft)] px-4 py-3 text-xs font-medium text-[var(--danger)]"
        >
          <WarningCircle className="h-4 w-4 shrink-0" weight="fill" aria-hidden="true" />
          <span>{actionError}</span>
        </div>
      )}

      {/* Private Club Restricted Preview vs Authorized Tabs */}
      {community.isPreviewOnly ? (
        <section className="mt-8 grid gap-5">
          <p className="max-w-[65ch] whitespace-pre-line text-sm [overflow-wrap:anywhere] leading-relaxed text-[var(--ink-secondary)] sm:text-base">
            {community.description}
          </p>
          <div className="flex flex-col items-start gap-2 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
            <div className="flex items-center gap-2 text-sm font-bold text-[var(--ink)]">
              <Lock className="h-4 w-4 text-[var(--accent)]" weight="fill" aria-hidden="true" />
              <span>Private community</span>
            </div>
            <p className="text-xs leading-relaxed text-[var(--ink-secondary)] sm:text-sm">
              Posts, photos, member directory, and club activities are only visible to approved
              members.
            </p>
          </div>
          <p className="text-xs text-[var(--ink-muted)]">
            Meeting club members offline? Review our{" "}
            <Link href="/guidelines" className="font-semibold text-[var(--accent)] hover:underline">
              Community & Safety Guidelines
            </Link>
            .
          </p>
        </section>
      ) : (
        <div className="mt-4 grid gap-6">
          {/* Sub-tabs */}
          <div role="tablist" aria-label="Community sections" className="no-scrollbar -mx-4 flex scroll-px-4 overflow-x-auto border-b border-[var(--border)] px-4 md:mx-0 md:px-0">
            {(
              [
                { id: "feed", label: "Feed" },
                { id: "experiences", label: "Experiences" },
                {
                  id: "members",
                  label:
                    community.canModerate && community.pendingRequestCount
                      ? `Members (${community.pendingRequestCount} new)`
                      : "Members",
                },
                { id: "about", label: "About" },
              ] as const
            ).map((t) => {
              const active = tab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => {
                    if (t.id === "experiences") setExpState("loading");
                    if (t.id === "members") setMembersState("loading");
                    setTab(t.id);
                  }}
                  className={`relative min-h-[44px] shrink-0 px-4 py-2.5 text-sm font-semibold transition-colors ${
                    active
                      ? "text-[var(--ink)]"
                      : "text-[var(--ink-muted)] hover:text-[var(--ink-secondary)]"
                  }`}
                >
                  <span>{t.label}</span>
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

          {/* TAB: FEED */}
          {tab === "feed" && <CommunityFeed community={community} signedIn={signedIn} />}

          {/* TAB: EXPERIENCES */}
          {tab === "experiences" && (
            <div className="grid gap-5">
              {community.canModerate && !isArchived && (
                <div className="flex items-center justify-between gap-3">
                  <p className="text-xs text-[var(--ink-muted)]">
                    {community.visibility === "PRIVATE"
                      ? "Plans hosted here stay exclusive to active club members."
                      : "Plans hosted here also appear in public Unplan discovery."}
                  </p>
                  <Link
                    href={`/home/host?communityId=${community.id}`}
                    className={buttonClasses({ variant: "secondary", size: "sm" })}
                  >
                    <Plus className="h-3.5 w-3.5" weight="bold" aria-hidden="true" />
                    <span>Host activity</span>
                  </Link>
                </div>
              )}

              {expState === "loading" && (
                <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
                  {[1, 2].map((n) => (
                    <div key={n} className="aspect-[4/3] animate-pulse rounded-2xl bg-[var(--surface-subtle)]" />
                  ))}
                </div>
              )}

              {expState === "error" && (
                <div className="flex items-center justify-between rounded-2xl bg-[var(--danger-soft)] p-4 text-sm">
                  <span className="text-[var(--danger)]">{expError}</span>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      setExpState("loading");
                      setExpTick((n) => n + 1);
                    }}
                  >
                    Retry
                  </Button>
                </div>
              )}

              {expState === "success" && expItems.length === 0 && (
                <div className="flex flex-col items-center py-10 text-center">
                  <CalendarBlank className="h-7 w-7 text-[var(--ink-muted)]" weight="regular" aria-hidden="true" />
                  <p className="mt-2 text-sm font-semibold text-[var(--ink)]">
                    No upcoming club plans
                  </p>
                  <p className="mt-1 text-xs text-[var(--ink-muted)]">
                    Owners and moderators can schedule upcoming club activities here.
                  </p>
                </div>
              )}

              {expState === "success" && expItems.length > 0 && (
                <div className="grid grid-cols-1 gap-x-6 gap-y-8 sm:grid-cols-2 lg:grid-cols-3">
                  {expItems.map((exp) => (
                    <LiveExperienceCard
                      key={exp.id}
                      experience={exp}
                      saving={Boolean(savingExpIds[exp.id])}
                      onToggleSave={signedIn ? handleToggleExperienceSave : undefined}
                    />
                  ))}
                </div>
              )}
            </div>
          )}

          {/* TAB: MEMBERS */}
          {tab === "members" && (
            <div className="grid gap-5">
              {community.canModerate && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      if (membersView !== "ACTIVE") {
                        setMembersState("loading");
                        setMembersView("ACTIVE");
                      }
                    }}
                    className={`h-9 rounded-full px-3.5 text-xs font-semibold ${
                      membersView === "ACTIVE"
                        ? "bg-[var(--ink)] text-[var(--canvas)]"
                        : "bg-[var(--surface-subtle)] text-[var(--ink-secondary)]"
                    }`}
                  >
                    Active ({community.activeMemberCount})
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (membersView !== "PENDING") {
                        setMembersState("loading");
                        setMembersView("PENDING");
                      }
                    }}
                    className={`h-9 rounded-full px-3.5 text-xs font-semibold ${
                      membersView === "PENDING"
                        ? "bg-[var(--ink)] text-[var(--canvas)]"
                        : "bg-[var(--surface-subtle)] text-[var(--ink-secondary)]"
                    }`}
                  >
                    Requests ({community.pendingRequestCount ?? 0})
                  </button>
                </div>
              )}

              {membersState === "loading" && (
                <div className="divide-y divide-[var(--border)]">
                  {[1, 2, 3].map((row) => (
                    <div key={row} className="flex items-center gap-3 py-3.5">
                      <div className="h-10 w-10 animate-pulse rounded-full bg-[var(--surface-subtle)]" />
                      <div className="h-4 w-36 animate-pulse rounded bg-[var(--surface-tint)]" />
                    </div>
                  ))}
                </div>
              )}

              {membersState === "error" && (
                <div className="flex items-center justify-between rounded-2xl bg-[var(--danger-soft)] p-4 text-sm">
                  <span className="text-[var(--danger)]">{membersError}</span>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      setMembersState("loading");
                      setMembersTick((n) => n + 1);
                    }}
                  >
                    Retry
                  </Button>
                </div>
              )}

              {membersState === "success" && members.length === 0 && (
                <p className="py-8 text-center text-sm text-[var(--ink-muted)]">
                  {membersView === "PENDING" ? "No pending requests." : "No members yet."}
                </p>
              )}

              {membersState === "success" && members.length > 0 && (
                <div className="divide-y divide-[var(--border)] border-t border-[var(--border)]">
                  {members.map((m) => {
                    const mName =
                      m.user.displayName || (m.user.username ? `@${m.user.username}` : "Member");
                    const isSelfOwner = m.role === "OWNER";
                    const canRemove =
                      !isArchived &&
                      membersView === "ACTIVE" &&
                      !isSelfOwner &&
                      (community.canManageSettings ||
                        (community.canModerate && m.role === "MEMBER"));
                    const busy = memberBusyId === m.id;

                    return (
                      <div key={m.id} className="grid gap-2 py-3.5">
                        <div className="flex items-center justify-between gap-3">
                          <div className="flex min-w-0 items-center gap-3">
                            <div className="relative flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full bg-[var(--surface-tint)]">
                              {m.user.profileImageUrl ? (
                                <Image
                                  unoptimized
                                  referrerPolicy="no-referrer"
                                  src={m.user.profileImageUrl}
                                  alt={mName}
                                  fill
                                  className="object-cover"
                                />
                              ) : (
                                <User className="h-4 w-4 text-[var(--ink-muted)]" weight="regular" aria-hidden="true" />
                              )}
                            </div>
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                {m.user.username ? (
                                  <Link
                                    href={`/users/${m.user.username}`}
                                    className="truncate text-sm font-bold text-[var(--ink)] hover:text-[var(--accent)]"
                                  >
                                    {mName}
                                  </Link>
                                ) : (
                                  <span className="truncate text-sm font-bold text-[var(--ink)]">
                                    {mName}
                                  </span>
                                )}
                                {m.role === "OWNER" && (
                                  <Crown className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]" weight="fill" aria-label="Owner" />
                                )}
                                {m.role === "MODERATOR" && (
                                  <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]" weight="fill" aria-label="Moderator" />
                                )}
                              </div>
                              <p className="text-xs text-[var(--ink-muted)]">
                                {m.user.username ? `@${m.user.username}` : ""}
                                {m.user.locationName ? ` · ${m.user.locationName}` : ""}
                              </p>
                            </div>
                          </div>

                          <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                            {membersView === "PENDING" && community.canModerate && !isArchived && (
                              <>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  disabled={Boolean(memberBusyId)}
                                  onClick={() => handleMemberAction(m.id, "reject")}
                                  className="text-[var(--danger)] hover:bg-[var(--danger-soft)]"
                                >
                                  <X className="h-4 w-4" weight="bold" aria-hidden="true" />
                                </Button>
                                <Button
                                  type="button"
                                  variant="primary"
                                  size="sm"
                                  busy={busy}
                                  disabled={Boolean(memberBusyId)}
                                  onClick={() => handleMemberAction(m.id, "approve")}
                                >
                                  <Check className="h-3.5 w-3.5" weight="bold" aria-hidden="true" />
                                  <span>Approve</span>
                                </Button>
                              </>
                            )}

                            {community.canManageSettings &&
                              membersView === "ACTIVE" &&
                              !isArchived &&
                              !isSelfOwner && (
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  disabled={Boolean(memberBusyId)}
                                  onClick={() =>
                                    handleMemberAction(
                                      m.id,
                                      m.role === "MODERATOR" ? "demote" : "promote"
                                    )
                                  }
                                >
                                  {m.role === "MODERATOR" ? "Demote" : "Make mod"}
                                </Button>
                              )}

                            {canRemove && (
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                disabled={Boolean(memberBusyId)}
                                onClick={() => handleMemberAction(m.id, "remove")}
                                aria-label={`Remove ${mName}`}
                                className="text-[var(--danger)] hover:bg-[var(--danger-soft)]"
                              >
                                <UserMinus className="h-4 w-4" weight="regular" aria-hidden="true" />
                              </Button>
                            )}
                          </div>
                        </div>

                        {m.requestMessage && (
                          <p className="rounded-xl bg-[var(--surface-subtle)] px-3 py-2 text-xs text-[var(--ink-secondary)]">
                            {m.requestMessage}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* TAB: ABOUT */}
          {tab === "about" && (
            <div className="grid gap-6">
              <div className="grid gap-2">
                <h2 className="text-base font-bold text-[var(--ink)]">About this club</h2>
                <p className="max-w-[65ch] whitespace-pre-line text-sm [overflow-wrap:anywhere] leading-relaxed text-[var(--ink-secondary)]">
                  {community.description}
                </p>
              </div>

              {community.guidelines && (
                <div className="grid gap-2 border-t border-[var(--border)] pt-5">
                  <h2 className="text-base font-bold text-[var(--ink)]">Guidelines</h2>
                  <p className="max-w-[65ch] whitespace-pre-line text-sm [overflow-wrap:anywhere] leading-relaxed text-[var(--ink-secondary)]">
                    {community.guidelines}
                  </p>
                </div>
              )}

              {community.owner && (
                <div className="grid gap-2 border-t border-[var(--border)] pt-5">
                  <h2 className="text-base font-bold text-[var(--ink)]">Community owner</h2>
                  <p className="text-sm text-[var(--ink-secondary)]">
                    {community.owner.username ? (
                      <Link
                        href={`/users/${community.owner.username}`}
                        className="font-semibold text-[var(--ink)] hover:text-[var(--accent)]"
                      >
                        {community.owner.displayName || `@${community.owner.username}`}
                      </Link>
                    ) : (
                      community.owner.displayName || "Community owner"
                    )}
                  </p>
                </div>
              )}

              {community.canManageSettings && !isArchived && (
                <div className="grid gap-5 border-t border-[var(--border)] pt-6">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <h2 className="text-base font-bold text-[var(--ink)]">Club settings</h2>
                    <div className="flex flex-wrap gap-2">
                      <label className="inline-flex h-9 cursor-pointer items-center rounded-full border border-[var(--border)] bg-[var(--surface)] px-3.5 text-xs font-semibold text-[var(--ink)] hover:border-[var(--border-strong)]">
                        <span>Change avatar</span>
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          onChange={(e) => handleUploadImage("avatar", e.target.files?.[0] ?? null)}
                          className="sr-only"
                        />
                      </label>
                      <label className="inline-flex h-9 cursor-pointer items-center rounded-full border border-[var(--border)] bg-[var(--surface)] px-3.5 text-xs font-semibold text-[var(--ink)] hover:border-[var(--border-strong)]">
                        <span>Change cover</span>
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          onChange={(e) => handleUploadImage("cover", e.target.files?.[0] ?? null)}
                          className="sr-only"
                        />
                      </label>
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        onClick={() => setEditingSettings((v) => !v)}
                      >
                        {editingSettings ? "Close editor" : "Edit info"}
                      </Button>
                    </div>
                  </div>

                  {editingSettings && (
                    <form onSubmit={handleSaveSettings} className="grid gap-4 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
                      <Field
                        label="Name"
                        required
                        maxLength={100}
                        value={editName}
                        onChange={(e) => setEditName(e.target.value)}
                      />

                      <div className="grid gap-4 sm:grid-cols-3">
                        <div className="grid gap-1.5">
                          <label htmlFor="edit-cat" className="text-xs font-semibold text-[var(--ink-secondary)]">
                            Category
                          </label>
                          <select
                            id="edit-cat"
                            value={editCategoryId}
                            onChange={(e) => setEditCategoryId(e.target.value)}
                            className={inputBaseClasses}
                          >
                            {categories.map((c) => (
                              <option key={c.id} value={c.id}>{c.name}</option>
                            ))}
                          </select>
                        </div>
                        <div className="grid gap-1.5">
                          <label htmlFor="edit-loc" className="text-xs font-semibold text-[var(--ink-secondary)]">
                            Town
                          </label>
                          <select
                            id="edit-loc"
                            value={editLocationId}
                            onChange={(e) => setEditLocationId(e.target.value)}
                            className={inputBaseClasses}
                          >
                            {locations.map((l) => (
                              <option key={l.id} value={l.id}>{l.name}</option>
                            ))}
                          </select>
                        </div>
                        <div className="grid gap-1.5">
                          <label htmlFor="edit-vis" className="text-xs font-semibold text-[var(--ink-secondary)]">
                            Visibility
                          </label>
                          <select
                            id="edit-vis"
                            value={editVisibility}
                            onChange={(e) => setEditVisibility(e.target.value as CommunityVisibility)}
                            className={inputBaseClasses}
                          >
                            <option value="PUBLIC">Public</option>
                            <option value="PRIVATE">Private</option>
                          </select>
                        </div>
                      </div>

                      <div className="grid gap-1.5">
                        <label htmlFor="edit-desc" className="text-xs font-semibold text-[var(--ink-secondary)]">
                          Description
                        </label>
                        <textarea
                          id="edit-desc"
                          rows={3}
                          maxLength={1500}
                          value={editDesc}
                          onChange={(e) => setEditDesc(e.target.value)}
                          className="w-full rounded-xl border border-[var(--border)] bg-[var(--canvas)] px-3.5 py-2.5 text-sm text-[var(--ink)]"
                        />
                      </div>

                      <div className="grid gap-1.5">
                        <label htmlFor="edit-guide" className="text-xs font-semibold text-[var(--ink-secondary)]">
                          Guidelines
                        </label>
                        <textarea
                          id="edit-guide"
                          rows={2}
                          maxLength={1500}
                          value={editGuidelines}
                          onChange={(e) => setEditGuidelines(e.target.value)}
                          className="w-full rounded-xl border border-[var(--border)] bg-[var(--canvas)] px-3.5 py-2.5 text-sm text-[var(--ink)]"
                        />
                      </div>

                      <div className="flex justify-end gap-2">
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => setEditingSettings(false)}
                        >
                          Cancel
                        </Button>
                        <Button type="submit" variant="primary" size="sm" busy={settingsBusy}>
                          Save changes
                        </Button>
                      </div>
                    </form>
                  )}

                  <div className="pt-2">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => setArchiveConfirmOpen(true)}
                      className="text-[var(--danger)] hover:bg-[var(--danger-soft)] hover:text-[var(--danger)]"
                    >
                      <Prohibit className="h-4 w-4" weight="regular" aria-hidden="true" />
                      <span>Archive community</span>
                    </Button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Request to Join Private Community Bottom Sheet */}
      <AnimatePresence>
        {requestSheetOpen && (
          <Modal
            onDismiss={() => !membershipBusy && setRequestSheetOpen(false)}
            aria-labelledby="comm-join-title"
            className="flex items-end justify-center sm:items-center sm:p-4"
          >
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: reduce ? 0 : 0.16 }}
              onClick={() => !membershipBusy && setRequestSheetOpen(false)}
              className="fixed inset-0 bg-black/50 backdrop-blur-[2px]"
            />
            <motion.div
              initial={reduce ? { opacity: 1 } : { y: 36, opacity: 0.9 }}
              animate={{ y: 0, opacity: 1 }}
              exit={reduce ? { opacity: 0 } : { y: 36, opacity: 0 }}
              className="relative max-h-[90dvh] overflow-y-auto overscroll-contain w-full max-w-md rounded-t-2xl border border-[var(--border)] bg-[var(--surface)] p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:rounded-3xl sm:p-6"
            >
              <div className="mb-4 flex items-center justify-between">
                <h2 id="comm-join-title" className="text-lg font-bold text-[var(--ink)]">
                  Request to join {community.name}
                </h2>
                <button
                  type="button"
                  onClick={() => setRequestSheetOpen(false)}
                  aria-label="Close"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-[var(--surface-subtle)]"
                >
                  <X className="h-4 w-4" weight="bold" aria-hidden="true" />
                </button>
              </div>
              <textarea
                rows={3}
                maxLength={300}
                value={requestMessage}
                onChange={(e) => setRequestMessage(e.target.value)}
                placeholder="Introduce yourself to the club owner or moderators (optional)."
                className="w-full rounded-xl border border-[var(--border)] bg-[var(--canvas)] px-3.5 py-2.5 text-sm text-[var(--ink)]"
              />
              <div className="mt-4 flex justify-end gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  size="md"
                  onClick={() => setRequestSheetOpen(false)}
                >
                  Cancel
                </Button>
                <Button
                  type="button"
                  variant="primary"
                  size="md"
                  busy={membershipBusy}
                  onClick={handleJoinAction}
                >
                  Send request
                </Button>
              </div>
            </motion.div>
          </Modal>
        )}
      </AnimatePresence>

      {/* Leave / Archive Confirmation Sheets */}
      {(leaveConfirmOpen || archiveConfirmOpen) && (
        <Modal
          onDismiss={() => {
            if (membershipBusy || settingsBusy) return;
            setLeaveConfirmOpen(false);
            setArchiveConfirmOpen(false);
          }}
          aria-label="Confirm membership change"
          className="flex items-end justify-center bg-black/50 sm:items-center sm:p-4"
        >
          <div className="max-h-[90dvh] overflow-y-auto overscroll-contain w-full max-w-md rounded-t-3xl border border-[var(--border)] bg-[var(--surface)] p-6 shadow-[var(--shadow-elevated)] sm:rounded-2xl">
            <h2 className="text-lg font-bold text-[var(--ink)]">
              {archiveConfirmOpen
                ? "Archive this community?"
                : community.myMembershipStatus === "PENDING"
                  ? "Withdraw membership request?"
                  : "Leave this community?"}
            </h2>
            <p className="mt-2 text-sm text-[var(--ink-secondary)]">
              {archiveConfirmOpen
                ? "Archiving makes posts read-only and blocks new memberships and club events. Existing records remain preserved."
                : community.myMembershipStatus === "PENDING"
                  ? "You can send another request later if needed."
                  : "You can rejoin later unless restricted by club moderators."}
            </p>
            <div className="mt-6 flex flex-wrap justify-end gap-2 pb-[env(safe-area-inset-bottom)] sm:pb-0">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => {
                  setLeaveConfirmOpen(false);
                  setArchiveConfirmOpen(false);
                }}
              >
                Keep as is
              </Button>
              <Button
                type="button"
                variant="danger"
                size="sm"
                busy={membershipBusy || settingsBusy}
                onClick={archiveConfirmOpen ? handleArchive : handleLeaveAction}
              >
                {archiveConfirmOpen ? "Confirm archive" : "Confirm"}
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </main>
  );
}
