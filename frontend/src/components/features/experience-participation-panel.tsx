"use client";

import { Modal } from "@/components/ui/modal";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { memberKey, memberListQuery, useMemberIdentity } from "@/hooks/member-queries";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  BookmarkSimple,
  CalendarBlank,
  ChatCircleDots,
  CheckCircle,
  LockOpen,
  LockSimple,
  MapPin,
  Prohibit,
  SlidersHorizontal,
  UserCheck,
  Users,
  X,
} from "@phosphor-icons/react";
import { LocalScheduleText } from "@/components/features/experience-detail-actions";
import { ExperienceShareButton } from "@/components/features/experience-detail-actions";
import { Button, buttonClasses } from "@/components/ui/button";
import { Z_INDEX } from "@/lib/z-index";
import { AUTH_SESSION_CHANGED } from "@/lib/auth/token";
import {
  getMyParticipation,
  joinExperience,
  leaveExperience,
  saveExperience,
  tryGetBearerToken,
  unsaveExperience,
} from "@/services/experiences";
import { openExperienceConversation } from "@/services/messaging";
import type {
  ParticipationStatusResponse,
  PublicExperience,
} from "@/types/experience";

type SheetMode = "join" | "request" | "leave" | null;

type ParticipationAuthResult =
  | { signedIn: false; data: null }
  | { signedIn: true; data: ParticipationStatusResponse };

export function ExperienceParticipationPanel({
  experience,
}: {
  experience: PublicExperience;
}) {
  const router = useRouter();
  const shouldReduceMotion = useReducedMotion();
  const client = useQueryClient();
  const identity = useMemberIdentity();
  const queryKey = memberKey(identity, "experience-participation", experience.id);

  const [mountNowMs] = useState(() => Date.now());
  const participationQuery = useQuery<ParticipationAuthResult>({
    ...memberListQuery,
    queryKey,
    queryFn: async ({ signal }) => {
      const token = await tryGetBearerToken();
      if (!token) return { signedIn: false, data: null };
      const data = await getMyParticipation(experience.id, signal);
      return { signedIn: true, data };
    },
  });

  const resolvedData = participationQuery.data?.data ?? null;
  const authResolved = !participationQuery.isPending;
  const signedIn = Boolean(participationQuery.data?.signedIn);
  const isHost = resolvedData?.isHost ?? Boolean(experience.isHost);
  const isSaved = resolvedData?.isSaved ?? Boolean(experience.isSaved);
  const participation = resolvedData?.participation ?? null;
  const confirmedCount = resolvedData?.confirmedCount ?? (experience.confirmedCount ?? 0);
  const maxCapacity = resolvedData?.maxCapacity ?? (experience.maxCapacity ?? null);
  const remainingSpots = resolvedData?.remainingSpots ?? (experience.remainingSpots ?? null);
  const privateDetails = resolvedData?.privateDetails ?? null;

  const [sheetMode, setSheetMode] = useState<SheetMode>(null);
  const [requestMessage, setRequestMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [chatBusy, setChatBusy] = useState(false);
  const [saveBusy, setSaveBusy] = useState(false);
  const [actionError, setActionError] = useState("");
  const [actionNotice, setActionNotice] = useState("");

  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === "visible") void participationQuery.refetch();
    };
    const onSession = () => {
      void participationQuery.refetch();
    };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener(AUTH_SESSION_CHANGED, onSession);

    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener(AUTH_SESSION_CHANGED, onSession);
    };
  }, [participationQuery]);

  useEffect(() => {
    if (!sheetMode) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !busy) {
        setSheetMode(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [sheetMode, busy]);

  const loginUrl = `/auth/login?next=${encodeURIComponent(`/experiences/${experience.slug}`)}`;
  const isCancelled = experience.temporalState === "CANCELLED";
  const isCompleted = experience.temporalState === "COMPLETED";
  const isOngoing = experience.temporalState === "ONGOING";
  const startsAtMs = experience.startsAt ? new Date(experience.startsAt).getTime() : null;
  const hasStarted = isOngoing || isCompleted || (startsAtMs !== null && startsAtMs <= mountNowMs);
  const status = participation?.status ?? experience.myParticipationStatus ?? null;
  const isFull =
    remainingSpots === 0 || (maxCapacity !== null && confirmedCount >= maxCapacity);

  const spotsSummary = maxCapacity
    ? isFull
      ? `${confirmedCount} of ${maxCapacity} spots filled`
      : `${confirmedCount} of ${maxCapacity} going`
    : `${confirmedCount} going`;

  async function handleToggleSave() {
    if (saveBusy) return;
    if (!signedIn) {
      router.push(loginUrl);
      return;
    }
    const nextSaved = !isSaved;
    setSaveBusy(true);
    setActionError("");
    client.setQueryData<ParticipationAuthResult>(queryKey, (prev) =>
      prev?.signedIn ? { ...prev, data: { ...prev.data, isSaved: nextSaved } } : prev
    );
    try {
      if (nextSaved) {
        await saveExperience(experience.id);
      } else {
        await unsaveExperience(experience.id);
      }
    } catch (err) {
      client.setQueryData<ParticipationAuthResult>(queryKey, (prev) =>
        prev?.signedIn ? { ...prev, data: { ...prev.data, isSaved: !nextSaved } } : prev
      );
      setActionError(err instanceof Error ? err.message : "Could not update saved state.");
    } finally {
      setSaveBusy(false);
    }
  }

  async function handleConfirmJoin() {
    if (busy) return;
    setBusy(true);
    setActionError("");
    setActionNotice("");
    try {
      const res = await joinExperience(
        experience.id,
        experience.joiningMethod === "APPROVAL_REQUIRED" ? requestMessage.trim() || null : null,
      );
      client.setQueryData<ParticipationAuthResult>(queryKey, (prev) => ({
        signedIn: true,
        data: {
          isHost: prev?.signedIn ? prev.data.isHost : false,
          isSaved: prev?.signedIn ? prev.data.isSaved : isSaved,
          participation: res.participation,
          confirmedCount: res.confirmedCount,
          maxCapacity: res.maxCapacity,
          remainingSpots: res.remainingSpots,
          privateDetails: res.privateDetails,
        },
      }));
      setRequestMessage("");
      setSheetMode(null);
      setActionNotice(
        res.participation.status === "CONFIRMED"
          ? "Spot confirmed. Exact meeting details are now unlocked."
          : "Request sent to the host.",
      );
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Unable to update participation.");
      setSheetMode(null);
    } finally {
      setBusy(false);
    }
  }

  async function handleConfirmLeave() {
    if (busy) return;
    setBusy(true);
    setActionError("");
    setActionNotice("");
    try {
      const res = await leaveExperience(experience.id);
      client.setQueryData<ParticipationAuthResult>(queryKey, (prev) => ({
        signedIn: true,
        data: {
          isHost: prev?.signedIn ? prev.data.isHost : false,
          isSaved: prev?.signedIn ? prev.data.isSaved : isSaved,
          participation: res.participation,
          confirmedCount: res.confirmedCount,
          maxCapacity: res.maxCapacity,
          remainingSpots: res.remainingSpots,
          privateDetails: null,
        },
      }));
      setSheetMode(null);
      setActionNotice(
        status === "PENDING" ? "Your request has been cancelled." : "You left this experience.",
      );
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Unable to leave this experience.");
      setSheetMode(null);
    } finally {
      setBusy(false);
    }
  }

  async function handleOpenGroupChat() {
    if (chatBusy) return;
    setChatBusy(true);
    setActionError("");
    try {
      const conv = await openExperienceConversation(experience.id);
      router.push(`/messages/${conv.id}`);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Could not open group chat.");
    } finally {
      setChatBusy(false);
    }
  }

  function renderPrimaryControl(compact = false) {
    const size = compact ? "sm" : "md";
    const widthClass = compact ? "" : "w-full";

    if (!authResolved) {
      return (
        <div
          className={`${compact ? "h-9 w-28" : "h-11 w-full"} animate-pulse rounded-full bg-[var(--surface-subtle)]`}
        />
      );
    }

    if (isHost) {
      return (
        <div className={compact ? "flex items-center gap-2" : "grid gap-2.5"}>
          <Button
            type="button"
            variant="primary"
            size={size}
            busy={chatBusy}
            className={widthClass}
            onClick={handleOpenGroupChat}
          >
            <ChatCircleDots className="h-4 w-4" weight="regular" aria-hidden="true" />
            <span>{compact ? "Chat" : "Open group chat"}</span>
          </Button>
          <Link
            href="/home/my-activities"
            className={buttonClasses({ variant: "secondary", size, className: widthClass })}
          >
            <SlidersHorizontal className="h-4 w-4" weight="regular" aria-hidden="true" />
            <span>{compact ? "Manage" : "Manage in My Activities"}</span>
          </Link>
        </div>
      );
    }

    if (isCancelled) {
      return (
        <Button type="button" variant="secondary" size={size} disabled className={widthClass}>
          Cancelled
        </Button>
      );
    }

    if (status === "CONFIRMED") {
      return (
        <div className={compact ? "flex items-center gap-2" : "grid gap-2.5"}>
          {!compact && (
            <div className="flex items-center gap-2 rounded-xl bg-[var(--success-soft)] px-3.5 py-2.5 text-xs font-semibold text-[var(--success)]">
              <CheckCircle className="h-4 w-4 shrink-0" weight="fill" aria-hidden="true" />
              <span>You are going</span>
            </div>
          )}
          <Button
            type="button"
            variant="primary"
            size={size}
            busy={chatBusy}
            className={widthClass}
            onClick={handleOpenGroupChat}
          >
            <ChatCircleDots className="h-4 w-4" weight="regular" aria-hidden="true" />
            <span>{compact ? "Chat" : "Open group chat"}</span>
          </Button>
          {!hasStarted && (
            <Button
              type="button"
              variant="secondary"
              size={size}
              className={widthClass}
              onClick={() => setSheetMode("leave")}
            >
              {compact ? "Leave" : "Leave experience"}
            </Button>
          )}
          {hasStarted && compact && (
            <span className="inline-flex items-center gap-1 rounded-full bg-[var(--success-soft)] px-3 py-1.5 text-xs font-semibold text-[var(--success)]">
              <CheckCircle className="h-3.5 w-3.5" weight="fill" aria-hidden="true" />
              <span>Going</span>
            </span>
          )}
        </div>
      );
    }

    if (status === "PENDING") {
      return (
        <div className={compact ? "flex items-center gap-2" : "grid gap-2.5"}>
          {!compact && (
            <div className="rounded-xl bg-[var(--surface-subtle)] px-3.5 py-2.5 text-xs text-[var(--ink-secondary)]">
              <p className="font-semibold text-[var(--ink)]">Request pending</p>
              <p className="mt-0.5 text-[var(--ink-muted)]">
                The host will approve or decline your request.
              </p>
            </div>
          )}
          {!hasStarted && (
            <Button
              type="button"
              variant="secondary"
              size={size}
              className={widthClass}
              onClick={() => setSheetMode("leave")}
            >
              {compact ? "Pending · Cancel" : "Cancel request"}
            </Button>
          )}
        </div>
      );
    }

    if (isCompleted || hasStarted) {
      return (
        <Button type="button" variant="secondary" size={size} disabled className={widthClass}>
          {isCompleted ? "Experience ended" : "Already started"}
        </Button>
      );
    }

    if (status === "REJECTED" || status === "REMOVED") {
      return (
        <div
          className={
            compact
              ? "text-xs font-semibold text-[var(--ink-muted)]"
              : "rounded-xl bg-[var(--surface-subtle)] px-3.5 py-2.5 text-xs text-[var(--ink-secondary)]"
          }
        >
          {status === "REJECTED"
            ? "Request was declined by host"
            : "Removed from this experience"}
        </div>
      );
    }

    if (isFull) {
      return (
        <Button type="button" variant="secondary" size={size} disabled className={widthClass}>
          Experience full
        </Button>
      );
    }

    if (!signedIn) {
      return (
        <Link
          href={loginUrl}
          className={buttonClasses({ variant: "primary", size, className: widthClass })}
        >
          {experience.joiningMethod === "APPROVAL_REQUIRED"
            ? compact
              ? "Sign in to request"
              : "Sign in to request a spot"
            : compact
              ? "Sign in to join"
              : "Sign in to join experience"}
        </Link>
      );
    }

    if (experience.joiningMethod === "APPROVAL_REQUIRED") {
      return (
        <Button
          type="button"
          variant="primary"
          size={size}
          className={widthClass}
          onClick={() => {
            setActionError("");
            setSheetMode("request");
          }}
        >
          Request to join
        </Button>
      );
    }

    return (
      <Button
        type="button"
        variant="primary"
        size={size}
        className={widthClass}
        onClick={() => {
          setActionError("");
          setSheetMode("join");
        }}
      >
        Join experience
      </Button>
    );
  }

  function renderMeetingPointBlock() {
    if (privateDetails?.meetingPoint) {
      return (
        <div className="mt-2 rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] px-3 py-2.5">
          <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[var(--success)]">
            <LockOpen className="h-3.5 w-3.5" weight="fill" aria-hidden="true" />
            <span>Exact meeting point</span>
          </p>
          <p className="mt-1 text-xs font-semibold text-[var(--ink)]">
            {privateDetails.meetingPoint}
          </p>
          {privateDetails.latitude !== null && privateDetails.longitude !== null && (
            <p className="mt-0.5 font-mono text-[11px] text-[var(--ink-muted)]">
              {privateDetails.latitude.toFixed(5)}, {privateDetails.longitude.toFixed(5)}
            </p>
          )}
        </div>
      );
    }

    return (
      <p className="mt-1.5 inline-flex items-start gap-1.5 text-xs text-[var(--ink-muted)]">
        <LockSimple className="mt-0.5 h-3.5 w-3.5 shrink-0" weight="regular" aria-hidden="true" />
        <span>
          Exact meeting point is shared only with confirmed participants.
        </span>
      </p>
    );
  }

  return (
    <>
      {/* Mobile Inline Logistics & Meeting Point */}
      <section className="grid gap-3 border-t border-[var(--border)] pt-6 lg:hidden">
        <h2 className="text-base font-bold text-[var(--ink)]">Details & meeting point</h2>
        <div className="grid gap-2 text-sm text-[var(--ink-secondary)]">
          <p className="inline-flex items-center gap-2">
            <Users className="h-4 w-4 text-[var(--ink-muted)]" weight="regular" aria-hidden="true" />
            <span>
              {spotsSummary} ({experience.joiningMethod === "INSTANT" ? "Instant join" : "Host approval"})
            </span>
          </p>
          {renderMeetingPointBlock()}
        </div>

        {(isHost || status === "CONFIRMED" || status === "PENDING" || status === "REJECTED" || status === "REMOVED") && (
          <div className="pt-1">{renderPrimaryControl(false)}</div>
        )}

        {actionError && (
          <p role="alert" className="text-xs font-medium text-[var(--danger)]">
            {actionError}
          </p>
        )}
        {actionNotice && (
          <p role="status" className="text-xs font-medium text-[var(--success)]">
            {actionNotice}
          </p>
        )}
      </section>

      {/* Desktop Sticky Logistics & Participation Aside */}
      <aside className="hidden gap-5 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 shadow-[var(--shadow-card)] lg:sticky lg:top-24 lg:grid">
        <div className="divide-y divide-[var(--border)] text-sm">
          <div className="flex items-start gap-3 pb-4">
            <CalendarBlank
              className="mt-0.5 h-5 w-5 shrink-0 text-[var(--accent)]"
              weight="regular"
              aria-hidden="true"
            />
            <div>
              <p className="font-bold text-[var(--ink)]">When</p>
              <p className="mt-0.5 text-[var(--ink-secondary)]">
                <LocalScheduleText
                  startsAt={experience.startsAt}
                  endsAt={experience.endsAt}
                />
              </p>
            </div>
          </div>

          <div className="flex items-start gap-3 py-4">
            <MapPin
              className="mt-0.5 h-5 w-5 shrink-0 text-[var(--accent)]"
              weight="regular"
              aria-hidden="true"
            />
            <div className="min-w-0 flex-1">
              <p className="font-bold text-[var(--ink)]">Where</p>
              <p className="mt-0.5 text-[var(--ink-secondary)]">
                {experience.location
                  ? `${experience.location.name}, ${experience.location.district}`
                  : "North Bengal"}
              </p>
              {experience.destination && (
                <p className="mt-1 text-xs text-[var(--ink-muted)]">
                  Destination: {experience.destination}
                </p>
              )}
              {renderMeetingPointBlock()}
            </div>
          </div>

          <div className="flex items-start gap-3 pt-4">
            <Users
              className="mt-0.5 h-5 w-5 shrink-0 text-[var(--accent)]"
              weight="regular"
              aria-hidden="true"
            />
            <div>
              <p className="font-bold text-[var(--ink)]">Group size</p>
              <p className="mt-0.5 text-[var(--ink-secondary)]">{spotsSummary}</p>
              <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
                {experience.joiningMethod === "INSTANT"
                  ? "Instant joining"
                  : "Host approval required"}
              </p>
            </div>
          </div>
        </div>

        {actionError && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-xl bg-[var(--danger-soft)] px-3.5 py-2.5 text-xs font-medium text-[var(--danger)]"
          >
            <Prohibit className="mt-0.5 h-4 w-4 shrink-0" weight="regular" aria-hidden="true" />
            <span>{actionError}</span>
          </div>
        )}

        {actionNotice && (
          <div
            role="status"
            className="flex items-start gap-2 rounded-xl bg-[var(--success-soft)] px-3.5 py-2.5 text-xs font-medium text-[var(--success)]"
          >
            <CheckCircle className="mt-0.5 h-4 w-4 shrink-0" weight="fill" aria-hidden="true" />
            <span>{actionNotice}</span>
          </div>
        )}

        <div className="grid gap-2.5">
          {renderPrimaryControl(false)}

          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="secondary"
              size="md"
              disabled={saveBusy}
              aria-pressed={isSaved}
              onClick={handleToggleSave}
              className="flex-1"
            >
              <BookmarkSimple
                className={`h-4 w-4 ${isSaved ? "text-[var(--accent)]" : ""}`}
                weight={isSaved ? "fill" : "regular"}
                aria-hidden="true"
              />
              <span>{isSaved ? "Saved" : "Save"}</span>
            </Button>
            <ExperienceShareButton title={experience.title || "Unplan experience"} />
          </div>
        </div>
      </aside>

      {/* Mobile Sticky Bottom Action Bar */}
      <div
        style={{ zIndex: Z_INDEX.stickyHeader }}
        className="fixed inset-x-0 bottom-0 flex items-center justify-between gap-2 border-t border-[var(--border)] bg-[var(--canvas)] px-4 pt-2 pb-[calc(0.5rem+var(--safe-area-bottom))] lg:hidden"
      >
        <div className="min-w-0">
          <p className="text-xs font-semibold text-[var(--ink)] [overflow-wrap:anywhere]">{spotsSummary}</p>
          <p className="text-[11px] text-[var(--ink-muted)]">
            {isCancelled
              ? "Cancelled by host"
              : status === "CONFIRMED"
                ? "Spot confirmed"
                : status === "PENDING"
                  ? "Awaiting host review"
                  : experience.joiningMethod === "INSTANT"
                    ? "Instant join"
                    : "Host approval"}
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            disabled={saveBusy}
            aria-pressed={isSaved}
            aria-label={isSaved ? "Remove saved experience" : "Save experience"}
            onClick={handleToggleSave}
            className="inline-flex size-11 shrink-0 items-center justify-center rounded-lg text-[var(--ink)] transition-colors hover:bg-[var(--surface-subtle)]"
          >
            <BookmarkSimple
              className={`h-4 w-4 ${isSaved ? "text-[var(--accent)]" : ""}`}
              weight={isSaved ? "fill" : "regular"}
              aria-hidden="true"
            />
          </button>
          {renderPrimaryControl(true)}
        </div>
      </div>

      {/* Confirmation / Request Bottom Sheet */}
      <AnimatePresence>
        {sheetMode && (
          <Modal
            onDismiss={() => !busy && setSheetMode(null)}
            aria-labelledby="participation-sheet-title"
            className="flex items-end justify-center sm:items-center sm:p-4"
          >
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: shouldReduceMotion ? 0 : 0.16 }}
              onClick={() => !busy && setSheetMode(null)}
              className="fixed inset-0 bg-black/50 backdrop-blur-[2px]"
            />

            <motion.div
              initial={shouldReduceMotion ? { opacity: 1 } : { y: 36, opacity: 0.9 }}
              animate={{ y: 0, opacity: 1 }}
              exit={shouldReduceMotion ? { opacity: 0 } : { y: 36, opacity: 0 }}
              transition={{ duration: shouldReduceMotion ? 0 : 0.22, ease: [0.22, 1, 0.36, 1] }}
              className="relative max-h-[90dvh] overflow-y-auto overscroll-contain w-full max-w-md rounded-t-2xl border border-[var(--border)] bg-[var(--surface)] p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-[var(--shadow-card)] sm:rounded-3xl sm:p-6"
            >
              <div className="mb-4 flex items-start justify-between gap-4">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent)]">
                    <UserCheck className="h-5 w-5" weight="regular" aria-hidden="true" />
                  </div>
                  <div>
                    <h2
                      id="participation-sheet-title"
                      className="text-lg font-bold tracking-[-0.02em] text-[var(--ink)]"
                    >
                      {sheetMode === "join"
                        ? "Confirm your spot"
                        : sheetMode === "request"
                          ? "Request to join"
                          : status === "PENDING"
                            ? "Cancel your request?"
                            : "Leave this experience?"}
                    </h2>
                    <p className="text-xs text-[var(--ink-muted)]">{experience.title}</p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setSheetMode(null)}
                  aria-label="Close"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-[var(--surface-subtle)] text-[var(--ink)]"
                >
                  <X className="h-4 w-4" weight="regular" aria-hidden="true" />
                </button>
              </div>

              {sheetMode === "request" && (
                <div className="mb-5 grid gap-2">
                  <label
                    htmlFor="join-request-message"
                    className="text-xs font-semibold text-[var(--ink-secondary)]"
                  >
                    Introduce yourself to the host (optional)
                  </label>
                  <textarea
                    id="join-request-message"
                    rows={3}
                    maxLength={300}
                    value={requestMessage}
                    onChange={(event) => setRequestMessage(event.target.value)}
                    placeholder="Share a quick hello, pace note, or why this catches your eye."
                    className="w-full rounded-xl border border-[var(--border)] bg-[var(--canvas)] px-3.5 py-2.5 text-sm text-[var(--ink)] placeholder:text-[var(--ink-muted)] focus:border-[var(--accent)] focus:outline-none"
                  />
                  <p className="text-right text-[11px] text-[var(--ink-muted)]">
                    {requestMessage.length}/300
                  </p>
                </div>
              )}

              {sheetMode === "join" && (
                <p className="mb-5 text-sm leading-relaxed text-[var(--ink-secondary)]">
                  Your spot will be confirmed immediately and the exact meeting point will unlock
                  for you.
                </p>
              )}

              {sheetMode === "leave" && (
                <p className="mb-5 text-sm leading-relaxed text-[var(--ink-secondary)]">
                  {status === "PENDING"
                    ? "Your pending request will be withdrawn. You can request again later while spots are open."
                    : "Your spot will open up for someone else. Exact meeting details will be hidden again."}
                </p>
              )}

              <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                <Button
                  type="button"
                  variant="secondary"
                  size="md"
                  disabled={busy}
                  onClick={() => setSheetMode(null)}
                >
                  Keep as is
                </Button>
                {sheetMode === "leave" ? (
                  <Button
                    type="button"
                    variant="danger"
                    size="md"
                    busy={busy}
                    onClick={handleConfirmLeave}
                  >
                    {busy
                      ? "Updating..."
                      : status === "PENDING"
                        ? "Withdraw request"
                        : "Leave experience"}
                  </Button>
                ) : (
                  <Button
                    type="button"
                    variant="primary"
                    size="md"
                    busy={busy}
                    onClick={handleConfirmJoin}
                  >
                    {busy
                      ? "Submitting..."
                      : sheetMode === "request"
                        ? "Send request"
                        : "Confirm spot"}
                  </Button>
                )}
              </div>
            </motion.div>
          </Modal>
        )}
      </AnimatePresence>
    </>
  );
}
