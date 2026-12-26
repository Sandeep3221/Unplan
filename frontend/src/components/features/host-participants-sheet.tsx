"use client";

import { Modal } from "@/components/ui/modal";
import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { memberKey, memberListQuery, useMemberIdentity } from "@/hooks/member-queries";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  ArrowCounterClockwise,
  ChatCircleText,
  Check,
  MapPin,
  User,
  UserMinus,
  Users,
  WarningCircle,
  X,
} from "@phosphor-icons/react";
import { resolveApiMediaUrl } from "@/lib/api";
import { Button } from "@/components/ui/button";
import {
  approveParticipant,
  listExperienceParticipants,
  rejectParticipant,
  removeParticipant,
} from "@/services/experiences";
import type {
  ExperienceParticipantItem,
  HostExperience,
  ParticipantsListResponse,
} from "@/types/experience";

type LoadState = "loading" | "error" | "success";
type SheetTab = "PENDING" | "CONFIRMED";

export function HostParticipantsSheet({
  experience,
  onClose,
  onChanged,
}: {
  experience: HostExperience | null;
  onClose: () => void;
  onChanged?: () => void;
}) {
  const shouldReduceMotion = useReducedMotion();
  const client = useQueryClient();
  const identity = useMemberIdentity();

  const [tab, setTab] = useState<SheetTab>(
    experience?.joiningMethod === "APPROVAL_REQUIRED" ? "PENDING" : "CONFIRMED",
  );
  const [mountNowMs] = useState(() => Date.now());
  const [actionError, setActionError] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmRemoveId, setConfirmRemoveId] = useState<string | null>(null);

  const queryKey = memberKey(identity, "experience-participants", experience?.id ?? "", tab);
  const participantsQuery = useQuery<ParticipantsListResponse>({
    ...memberListQuery,
    queryKey,
    queryFn: ({ signal }) => listExperienceParticipants(experience!.id, tab, signal),
    enabled: Boolean(experience),
  });
  const data = participantsQuery.data ?? null;
  const error = participantsQuery.error instanceof Error ? participantsQuery.error.message : "";
  const loadState: LoadState =
    participantsQuery.isPending || (participantsQuery.isFetching && !data)
      ? "loading"
      : participantsQuery.isError
        ? "error"
        : "success";

  useEffect(() => {
    if (!experience) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !busyId) {
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [experience, busyId, onClose]);

  if (!experience) return null;

  const exp = experience;
  const isCancelled = exp.temporalState === "CANCELLED";
  const startsAtMs = exp.startsAt ? new Date(exp.startsAt).getTime() : null;
  const hasStarted =
    exp.temporalState === "ONGOING" ||
    exp.temporalState === "COMPLETED" ||
    (startsAtMs !== null && startsAtMs <= mountNowMs);
  const isFull =
    data !== null &&
    (data.remainingSpots === 0 ||
      (data.maxCapacity !== null && data.confirmedCount >= data.maxCapacity));

  function switchTab(nextTab: SheetTab) {
    if (nextTab === tab) return;
    setConfirmRemoveId(null);
    setActionError("");
    setTab(nextTab);
  }

  async function runParticipantAction(
    participant: ExperienceParticipantItem,
    action: "approve" | "reject" | "remove",
  ) {
    if (busyId) return;
    setBusyId(participant.id);
    setActionError("");
    try {
      if (action === "approve") {
        await approveParticipant(exp.id, participant.id);
      } else if (action === "reject") {
        await rejectParticipant(exp.id, participant.id);
      } else {
        await removeParticipant(exp.id, participant.id);
        setConfirmRemoveId(null);
      }
      await client.invalidateQueries({ queryKey: memberKey(identity, "experience-participants", exp.id) });
      onChanged?.();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Could not update participant.");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <AnimatePresence>
      <Modal
        onDismiss={() => !busyId && onClose()}
        aria-labelledby="host-participants-title"
        className="flex items-end justify-center sm:items-center sm:p-4"
      >
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: shouldReduceMotion ? 0 : 0.16 }}
          onClick={() => !busyId && onClose()}
          className="fixed inset-0 bg-black/50 backdrop-blur-[2px]"
        />

        <motion.div
          initial={shouldReduceMotion ? { opacity: 1 } : { y: 40, opacity: 0.9 }}
          animate={{ y: 0, opacity: 1 }}
          exit={shouldReduceMotion ? { opacity: 0 } : { y: 40, opacity: 0 }}
          transition={{ duration: shouldReduceMotion ? 0 : 0.22, ease: [0.22, 1, 0.36, 1] }}
          className="relative flex max-h-[86dvh] w-full max-w-lg flex-col rounded-t-3xl border border-[var(--border)] bg-[var(--surface)] shadow-[var(--shadow-elevated)] sm:rounded-3xl"
        >
          {/* Sheet Header */}
          <div className="flex items-start justify-between gap-4 border-b border-[var(--border)] px-5 py-4 sm:px-6">
            <div className="min-w-0">
              <h2
                id="host-participants-title"
                className="truncate text-lg font-bold tracking-[-0.02em] text-[var(--ink)]"
              >
                Participants
              </h2>
              <p className="mt-0.5 truncate text-xs text-[var(--ink-secondary)]">
                {exp.title || "Experience"}
                {data &&
                  ` · ${data.confirmedCount}${data.maxCapacity ? `/${data.maxCapacity}` : ""} confirmed`}
              </p>
            </div>
            <button
              type="button"
              disabled={Boolean(busyId)}
              onClick={onClose}
              aria-label="Close participants"
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--surface-subtle)] text-[var(--ink)]"
            >
              <X className="h-4 w-4" weight="bold" aria-hidden="true" />
            </button>
          </div>

          {/* Pending / Confirmed Tabs */}
          <div className="flex items-center gap-2 border-b border-[var(--border)] px-5 py-3 sm:px-6">
            <button
              type="button"
              onClick={() => switchTab("CONFIRMED")}
              className={`inline-flex h-9 items-center gap-1.5 rounded-full px-3.5 text-xs font-semibold transition-colors ${
                tab === "CONFIRMED"
                  ? "bg-[var(--ink)] text-[var(--canvas)]"
                  : "bg-[var(--surface-subtle)] text-[var(--ink-secondary)] hover:text-[var(--ink)]"
              }`}
            >
              <span>Going</span>
              {data && <span className="font-mono text-[11px] opacity-80">{data.confirmedCount}</span>}
            </button>
            <button
              type="button"
              onClick={() => switchTab("PENDING")}
              className={`inline-flex h-9 items-center gap-1.5 rounded-full px-3.5 text-xs font-semibold transition-colors ${
                tab === "PENDING"
                  ? "bg-[var(--ink)] text-[var(--canvas)]"
                  : "bg-[var(--surface-subtle)] text-[var(--ink-secondary)] hover:text-[var(--ink)]"
              }`}
            >
              <span>Requests</span>
              {data && <span className="font-mono text-[11px] opacity-80">{data.pendingCount}</span>}
            </button>

            {data?.remainingSpots !== null && data?.remainingSpots !== undefined && (
              <span className="ml-auto text-xs font-medium text-[var(--ink-muted)]">
                {data.remainingSpots === 0
                  ? "Full"
                  : `${data.remainingSpots} ${data.remainingSpots === 1 ? "spot" : "spots"} left`}
              </span>
            )}
          </div>

          {/* Scrollable List */}
          <div className="flex-1 overflow-y-auto px-5 py-4 pb-[calc(1rem+env(safe-area-inset-bottom))] sm:px-6">
            {actionError && (
              <div
                role="alert"
                className="mb-4 flex items-start gap-2 rounded-xl bg-[var(--danger-soft)] px-3.5 py-2.5 text-xs font-medium text-[var(--danger)]"
              >
                <WarningCircle className="mt-0.5 h-4 w-4 shrink-0" weight="fill" aria-hidden="true" />
                <span>{actionError}</span>
              </div>
            )}

            {loadState === "loading" && (
              <div className="grid gap-3" role="status" aria-label="Loading participants">
                {[1, 2, 3].map((row) => (
                  <div key={row} className="flex items-center gap-3 py-2">
                    <div className="h-10 w-10 shrink-0 animate-pulse rounded-full bg-[var(--surface-subtle)]" />
                    <div className="grid flex-1 gap-1.5">
                      <div className="h-4 w-32 animate-pulse rounded bg-[var(--surface-tint)]" />
                      <div className="h-3 w-24 animate-pulse rounded bg-[var(--surface-subtle)]" />
                    </div>
                  </div>
                ))}
              </div>
            )}

            {loadState === "error" && (
              <div
                role="alert"
                className="flex flex-col items-start gap-3 rounded-2xl border border-[var(--danger)]/25 bg-[var(--danger-soft)] p-4"
              >
                <p className="text-xs font-semibold text-[var(--ink)]">{error}</p>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    void participantsQuery.refetch();
                  }}
                >
                  <ArrowCounterClockwise className="h-3.5 w-3.5" weight="bold" aria-hidden="true" />
                  <span>Retry</span>
                </Button>
              </div>
            )}

            {loadState === "success" && data && data.items.length === 0 && (
              <div className="flex flex-col items-center py-8 text-center">
                <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[var(--surface-subtle)] text-[var(--ink-muted)]">
                  <Users className="h-5 w-5" weight="regular" aria-hidden="true" />
                </div>
                <p className="mt-3 text-sm font-semibold text-[var(--ink)]">
                  {tab === "PENDING" ? "No pending requests" : "No confirmed participants yet"}
                </p>
                <p className="mt-1 max-w-xs text-xs text-[var(--ink-muted)]">
                  {tab === "PENDING"
                    ? "New requests from interested members will appear here."
                    : "People who confirm a spot will be listed here."}
                </p>
              </div>
            )}

            {loadState === "success" && data && data.items.length > 0 && (
              <div className="divide-y divide-[var(--border)]">
                {data.items.map((item) => {
                  const name =
                    item.user.displayName ||
                    (item.user.username ? `@${item.user.username}` : "Member");
                  const isBusy = busyId === item.id;
                  const confirmingRemove = confirmRemoveId === item.id;
                  const profileHref = item.user.username ? `/users/${item.user.username}` : null;

                  return (
                    <div key={item.id} className="grid gap-3 py-3.5 first:pt-1 last:pb-1">
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex min-w-0 items-center gap-3">
                          <div className="relative flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full bg-[var(--surface-tint)] text-[var(--ink-muted)]">
                            {item.user.profileImageUrl ? (
                              <Image
                                unoptimized
                                referrerPolicy="no-referrer"
                                src={resolveApiMediaUrl(item.user.profileImageUrl)!}
                                alt={name}
                                fill
                                className="object-cover"
                              />
                            ) : (
                              <User className="h-4 w-4" weight="regular" aria-hidden="true" />
                            )}
                          </div>

                          <div className="min-w-0">
                            {profileHref ? (
                              <Link
                                href={profileHref}
                                className="block truncate text-sm font-bold text-[var(--ink)] hover:text-[var(--accent)]"
                              >
                                {name}
                              </Link>
                            ) : (
                              <p className="truncate text-sm font-bold text-[var(--ink)]">{name}</p>
                            )}
                            <div className="flex flex-wrap items-center gap-x-2 text-xs text-[var(--ink-muted)]">
                              {item.user.username && <span>@{item.user.username}</span>}
                              {item.user.locationName && (
                                <span className="inline-flex items-center gap-0.5">
                                  <MapPin className="h-3 w-3" weight="regular" aria-hidden="true" />
                                  {item.user.locationName}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        {tab === "PENDING" && !isCancelled && !hasStarted && (
                          <div className="flex shrink-0 items-center gap-1.5">
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              disabled={Boolean(busyId)}
                              onClick={() => runParticipantAction(item, "reject")}
                              aria-label={`Decline ${name}`}
                              className="text-[var(--danger)] hover:bg-[var(--danger-soft)] hover:text-[var(--danger)]"
                            >
                              <X className="h-4 w-4" weight="bold" aria-hidden="true" />
                              <span className="sr-only sm:not-sr-only">Decline</span>
                            </Button>
                            <Button
                              type="button"
                              variant="primary"
                              size="sm"
                              busy={isBusy}
                              disabled={Boolean(busyId) || isFull}
                              onClick={() => runParticipantAction(item, "approve")}
                            >
                              <Check className="h-3.5 w-3.5" weight="bold" aria-hidden="true" />
                              <span>Approve</span>
                            </Button>
                          </div>
                        )}

                        {tab === "CONFIRMED" && !isCancelled && !hasStarted && (
                          <div className="flex shrink-0 items-center gap-1.5">
                            {confirmingRemove ? (
                              <>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  disabled={Boolean(busyId)}
                                  onClick={() => setConfirmRemoveId(null)}
                                >
                                  Keep
                                </Button>
                                <Button
                                  type="button"
                                  variant="danger"
                                  size="sm"
                                  busy={isBusy}
                                  disabled={Boolean(busyId)}
                                  onClick={() => runParticipantAction(item, "remove")}
                                >
                                  Confirm
                                </Button>
                              </>
                            ) : (
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                disabled={Boolean(busyId)}
                                onClick={() => setConfirmRemoveId(item.id)}
                                className="text-[var(--ink-secondary)] hover:text-[var(--danger)]"
                              >
                                <UserMinus className="h-4 w-4" weight="regular" aria-hidden="true" />
                                <span>Remove</span>
                              </Button>
                            )}
                          </div>
                        )}
                      </div>

                      {item.message && (
                        <div className="flex items-start gap-2 rounded-xl bg-[var(--surface-subtle)] px-3 py-2 text-xs text-[var(--ink-secondary)]">
                          <ChatCircleText
                            className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--ink-muted)]"
                            weight="regular"
                            aria-hidden="true"
                          />
                          <p className="leading-relaxed">{item.message}</p>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </motion.div>
      </Modal>
    </AnimatePresence>
  );
}
