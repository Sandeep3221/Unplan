"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { MagnifyingGlass, WarningCircle } from "@phosphor-icons/react";
import { AdminShell } from "@/components/admin/admin-shell";
import { ConfirmReasonDialog } from "@/components/admin/confirm-reason-dialog";
import { Button } from "@/components/ui/button";
import {
  executeAdminModerationAction,
  listAdminCommunities,
  listAdminExperiences,
  listAdminModerationActions,
} from "@/services/admin";
import type {
  AdminCommunityItem,
  AdminExperienceItem,
  AdminModerationActionItem,
  PaginationMeta,
} from "@/types/admin";

export function AdminExperiencesPage() {
  const [q, setQ] = useState("");
  const [appliedQ, setAppliedQ] = useState("");
  const [status, setStatus] = useState("");
  const [moderationStatus, setModerationStatus] = useState("");
  const [page, setPage] = useState(1);

  const [state, setState] = useState<"loading" | "error" | "success">("loading");
  const [error, setError] = useState("");
  const [items, setItems] = useState<AdminExperienceItem[]>([]);
  const [pagination, setPagination] = useState<PaginationMeta | null>(null);
  const [tick, setTick] = useState(0);

  const [target, setTarget] = useState<{
    item: AdminExperienceItem;
    decision: "HIDE" | "RESTORE";
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [dialogError, setDialogError] = useState("");

  useEffect(() => {
    let active = true;
    listAdminExperiences({ page, limit: 20, q: appliedQ || undefined, status, moderationStatus })
      .then((res) => {
        if (!active) return;
        setItems(res.items);
        setPagination(res.pagination);
        setError("");
        setState("success");
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Could not load experiences.");
        setState("error");
      });
    return () => {
      active = false;
    };
  }, [page, appliedQ, status, moderationStatus, tick]);

  async function handleConfirm(reason: string) {
    if (!target || busy) return;
    setBusy(true);
    setDialogError("");
    try {
      await executeAdminModerationAction({
        targetType: "EXPERIENCE",
        targetId: target.item.id,
        decision: target.decision,
        reason,
      });
      setTarget(null);
      setTick((n) => n + 1);
    } catch (err) {
      setDialogError(err instanceof Error ? err.message : "Moderation update failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AdminShell title="Experience Moderation">
      <div className="grid gap-4">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setState("loading");
            setPage(1);
            setAppliedQ(q.trim());
          }}
          className="flex flex-wrap items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3"
        >
          <div className="relative min-w-0 flex-[1_1_12rem]">
            <MagnifyingGlass
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--ink-muted)]"
              aria-hidden="true"
            />
            <input
              type="search"
              aria-label="Search users"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search title, destination, slug, or host..."
              className="min-h-11 w-full md:min-h-9 rounded-lg border border-[var(--border-strong)] bg-[var(--canvas)] pl-9 pr-3 text-xs text-[var(--ink)]"
            />
          </div>
          <select
            aria-label="Filter by lifecycle"
            value={status}
            onChange={(e) => {
              setState("loading");
              setPage(1);
              setStatus(e.target.value);
            }}
            className="min-h-11 max-w-full md:min-h-9 rounded-lg border border-[var(--border-strong)] bg-[var(--canvas)] px-2.5 text-xs text-[var(--ink)]"
          >
            <option value="">All lifecycles</option>
            <option value="PUBLISHED">Published</option>
            <option value="DRAFT">Draft</option>
            <option value="CANCELLED">Cancelled</option>
          </select>
          <select
            aria-label="Filter by moderation state"
            value={moderationStatus}
            onChange={(e) => {
              setState("loading");
              setPage(1);
              setModerationStatus(e.target.value);
            }}
            className="min-h-11 max-w-full md:min-h-9 rounded-lg border border-[var(--border-strong)] bg-[var(--canvas)] px-2.5 text-xs text-[var(--ink)]"
          >
            <option value="">All visibility</option>
            <option value="VISIBLE">Visible</option>
            <option value="HIDDEN">Hidden</option>
          </select>
          <Button type="submit" variant="secondary" size="sm">
            Search
          </Button>
        </form>

        {state === "loading" && <div className="h-56 animate-pulse rounded-xl bg-[var(--surface-subtle)]" />}
        {state === "error" && (
          <div className="rounded-xl bg-[var(--danger-soft)] p-4 text-xs text-[var(--danger)]">
            <WarningCircle className="mr-1.5 inline h-4 w-4" weight="fill" aria-hidden="true" />
            {error}
          </div>
        )}

        {state === "success" && (
          <div role="region" aria-label="Experiences table" tabIndex={0}
            className="max-w-full overflow-x-auto rounded-xl border border-[var(--border)] bg-[var(--surface)]">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="border-b border-[var(--border)] bg-[var(--canvas)] text-[11px] font-bold uppercase tracking-wider text-[var(--ink-muted)]">
                <tr>
                  <th className="px-4 py-3">Experience</th>
                  <th className="px-4 py-3">Host</th>
                  <th className="px-4 py-3">Lifecycle</th>
                  <th className="px-4 py-3">Moderation</th>
                  <th className="px-4 py-3">Participants / Reports</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {items.map((exp) => (
                  <tr key={exp.id} className="hover:bg-[var(--surface-subtle)]/50">
                    <td className="px-4 py-3">
                      <p className="font-bold text-[var(--ink)]">{exp.title || "Untitled draft"}</p>
                      <p className="font-mono text-[11px] text-[var(--ink-muted)]">
                        {exp.location?.name ?? "No town"} · {exp.category?.name ?? "No category"}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-[var(--ink-secondary)]">
                      {exp.host.username ? `@${exp.host.username}` : exp.host.id.slice(0, 8)}
                    </td>
                    <td className="px-4 py-3 font-mono text-[11px] text-[var(--ink)]">{exp.status}</td>
                    <td className="px-4 py-3">
                      <span
                        className={`rounded px-2 py-0.5 font-mono text-[10px] font-bold ${
                          exp.moderationStatus === "HIDDEN"
                            ? "bg-[var(--danger-soft)] text-[var(--danger)]"
                            : "bg-[var(--success-soft)] text-[var(--success)]"
                        }`}
                      >
                        {exp.moderationStatus}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-[var(--ink-secondary)]">
                      {exp._count.participants} going · {exp._count.reports} reports
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="flex justify-end gap-2">
                        {exp.status !== "DRAFT" && exp.moderationStatus === "VISIBLE" && (
                          <Link
                            href={`/experiences/${exp.slug}`}
                            className="font-semibold text-[var(--ink-secondary)] hover:underline"
                          >
                            View
                          </Link>
                        )}
                        <Button
                          type="button"
                          variant={exp.moderationStatus === "HIDDEN" ? "secondary" : "danger"}
                          size="sm"
                          onClick={() => {
                            setDialogError("");
                            setTarget({
                              item: exp,
                              decision: exp.moderationStatus === "HIDDEN" ? "RESTORE" : "HIDE",
                            });
                          }}
                        >
                          {exp.moderationStatus === "HIDDEN" ? "Restore" : "Hide"}
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {pagination && pagination.totalPages > 1 && (
          <div className="flex items-center justify-between text-xs text-[var(--ink-muted)]">
            <span>
              Page {pagination.page} of {pagination.totalPages}
            </span>
            <div className="flex gap-2">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={pagination.page <= 1}
                onClick={() => {
                  setState("loading");
                  setPage((p) => p - 1);
                }}
              >
                Previous
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={!pagination.hasMore}
                onClick={() => {
                  setState("loading");
                  setPage((p) => p + 1);
                }}
              >
                Next
              </Button>
            </div>
          </div>
        )}
      </div>

      <ConfirmReasonDialog
        open={Boolean(target)}
        title={target?.decision === "HIDE" ? "Hide experience" : "Restore experience"}
        targetIdentity={target?.item.title || target?.item.slug || ""}
        resultingAction={
          target?.decision === "HIDE"
            ? "Hide from discovery and profiles, disable new joins/chat, and cancel scheduled reminders"
            : "Restore visibility and re-enable scheduled reminders if published & upcoming"
        }
        confirmLabel={target?.decision === "HIDE" ? "Hide experience" : "Restore experience"}
        danger={target?.decision === "HIDE"}
        busy={busy}
        error={dialogError}
        onCancel={() => setTarget(null)}
        onConfirm={(reason) => void handleConfirm(reason)}
      />
    </AdminShell>
  );
}

export function AdminCommunitiesPage() {
  const [q, setQ] = useState("");
  const [appliedQ, setAppliedQ] = useState("");
  const [moderationStatus, setModerationStatus] = useState("");
  const [page, setPage] = useState(1);

  const [state, setState] = useState<"loading" | "error" | "success">("loading");
  const [error, setError] = useState("");
  const [items, setItems] = useState<AdminCommunityItem[]>([]);
  const [pagination, setPagination] = useState<PaginationMeta | null>(null);
  const [tick, setTick] = useState(0);

  const [target, setTarget] = useState<{
    item: AdminCommunityItem;
    decision: "HIDE" | "RESTORE";
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [dialogError, setDialogError] = useState("");

  useEffect(() => {
    let active = true;
    listAdminCommunities({ page, limit: 20, q: appliedQ || undefined, moderationStatus })
      .then((res) => {
        if (!active) return;
        setItems(res.items);
        setPagination(res.pagination);
        setError("");
        setState("success");
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Could not load communities.");
        setState("error");
      });
    return () => {
      active = false;
    };
  }, [page, appliedQ, moderationStatus, tick]);

  async function handleConfirm(reason: string) {
    if (!target || busy) return;
    setBusy(true);
    setDialogError("");
    try {
      await executeAdminModerationAction({
        targetType: "COMMUNITY",
        targetId: target.item.id,
        decision: target.decision,
        reason,
      });
      setTarget(null);
      setTick((n) => n + 1);
    } catch (err) {
      setDialogError(err instanceof Error ? err.message : "Moderation update failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AdminShell title="Community Moderation">
      <div className="grid gap-4">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setState("loading");
            setPage(1);
            setAppliedQ(q.trim());
          }}
          className="flex flex-wrap items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3"
        >
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search community name, slug, or owner..."
            className="h-9 min-w-[200px] flex-1 rounded-lg border border-[var(--border)] bg-[var(--canvas)] px-3 text-xs text-[var(--ink)]"
          />
          <select
            aria-label="Filter by moderation state"
            value={moderationStatus}
            onChange={(e) => {
              setState("loading");
              setPage(1);
              setModerationStatus(e.target.value);
            }}
            className="min-h-11 max-w-full md:min-h-9 rounded-lg border border-[var(--border-strong)] bg-[var(--canvas)] px-2.5 text-xs text-[var(--ink)]"
          >
            <option value="">All visibility</option>
            <option value="VISIBLE">Visible</option>
            <option value="HIDDEN">Hidden</option>
          </select>
          <Button type="submit" variant="secondary" size="sm">
            Search
          </Button>
        </form>

        {state === "loading" && <div className="h-56 animate-pulse rounded-xl bg-[var(--surface-subtle)]" />}
        {state === "error" && (
          <div className="rounded-xl bg-[var(--danger-soft)] p-4 text-xs text-[var(--danger)]">
            {error}
          </div>
        )}

        {state === "success" && (
          <div role="region" aria-label="Communities table" tabIndex={0}
            className="max-w-full overflow-x-auto rounded-xl border border-[var(--border)] bg-[var(--surface)]">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="border-b border-[var(--border)] bg-[var(--canvas)] text-[11px] font-bold uppercase tracking-wider text-[var(--ink-muted)]">
                <tr>
                  <th className="px-4 py-3">Community</th>
                  <th className="px-4 py-3">Owner</th>
                  <th className="px-4 py-3">Visibility</th>
                  <th className="px-4 py-3">Moderation</th>
                  <th className="px-4 py-3">Members / Reports</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {items.map((comm) => (
                  <tr key={comm.id} className="hover:bg-[var(--surface-subtle)]/50">
                    <td className="px-4 py-3">
                      <p className="font-bold text-[var(--ink)]">{comm.name}</p>
                      <p className="font-mono text-[11px] text-[var(--ink-muted)]">
                        {comm.location?.name ?? "Location"} · {comm.category?.name ?? "Category"}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-[var(--ink-secondary)]">
                      {comm.owner.username ? `@${comm.owner.username}` : comm.owner.id.slice(0, 8)}
                    </td>
                    <td className="px-4 py-3 font-mono text-[11px] text-[var(--ink)]">
                      {comm.visibility} ({comm.status})
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`rounded px-2 py-0.5 font-mono text-[10px] font-bold ${
                          comm.moderationStatus === "HIDDEN"
                            ? "bg-[var(--danger-soft)] text-[var(--danger)]"
                            : "bg-[var(--success-soft)] text-[var(--success)]"
                        }`}
                      >
                        {comm.moderationStatus}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-[var(--ink-secondary)]">
                      {comm._count.members} active · {comm._count.reports} reports
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Button
                        type="button"
                        variant={comm.moderationStatus === "HIDDEN" ? "secondary" : "danger"}
                        size="sm"
                        onClick={() => {
                          setDialogError("");
                          setTarget({
                            item: comm,
                            decision: comm.moderationStatus === "HIDDEN" ? "RESTORE" : "HIDE",
                          });
                        }}
                      >
                        {comm.moderationStatus === "HIDDEN" ? "Restore" : "Hide"}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {pagination && pagination.totalPages > 1 && (
          <div className="flex items-center justify-between text-xs text-[var(--ink-muted)]">
            <span>
              Page {pagination.page} of {pagination.totalPages}
            </span>
            <div className="flex gap-2">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={pagination.page <= 1}
                onClick={() => {
                  setState("loading");
                  setPage((p) => p - 1);
                }}
              >
                Previous
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={!pagination.hasMore}
                onClick={() => {
                  setState("loading");
                  setPage((p) => p + 1);
                }}
              >
                Next
              </Button>
            </div>
          </div>
        )}
      </div>

      <ConfirmReasonDialog
        open={Boolean(target)}
        title={target?.decision === "HIDE" ? "Hide community" : "Restore community"}
        targetIdentity={target?.item.name || ""}
        resultingAction={
          target?.decision === "HIDE"
            ? "Hide community, block member feed/chat/owner overrides, and remove from discovery"
            : "Restore community visibility"
        }
        confirmLabel={target?.decision === "HIDE" ? "Hide community" : "Restore community"}
        danger={target?.decision === "HIDE"}
        busy={busy}
        error={dialogError}
        onCancel={() => setTarget(null)}
        onConfirm={(reason) => void handleConfirm(reason)}
      />
    </AdminShell>
  );
}

export function AdminModerationLogPage() {
  const [page, setPage] = useState(1);
  const [actionType, setActionType] = useState("");
  const [state, setState] = useState<"loading" | "error" | "success">("loading");
  const [error, setError] = useState("");
  const [items, setItems] = useState<AdminModerationActionItem[]>([]);
  const [pagination, setPagination] = useState<PaginationMeta | null>(null);

  useEffect(() => {
    let active = true;
    listAdminModerationActions({ page, limit: 25, actionType: actionType || undefined })
      .then((res) => {
        if (!active) return;
        setItems(res.items);
        setPagination(res.pagination);
        setError("");
        setState("success");
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Could not load moderation actions.");
        setState("error");
      });
    return () => {
      active = false;
    };
  }, [page, actionType]);

  return (
    <AdminShell title="Moderation Action History">
      <div className="grid gap-4">
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3">
          <select
            aria-label="Filter by action type"
            value={actionType}
            onChange={(e) => {
              setState("loading");
              setPage(1);
              setActionType(e.target.value);
            }}
            className="min-h-11 max-w-full md:min-h-9 rounded-lg border border-[var(--border-strong)] bg-[var(--canvas)] px-2.5 text-xs text-[var(--ink)]"
          >
            <option value="">All action types</option>
            <option value="HIDE_CONTENT">HIDE_CONTENT</option>
            <option value="RESTORE_CONTENT">RESTORE_CONTENT</option>
            <option value="RESTRICT_ACCOUNT">RESTRICT_ACCOUNT</option>
            <option value="SUSPEND_ACCOUNT">SUSPEND_ACCOUNT</option>
            <option value="REACTIVATE_ACCOUNT">REACTIVATE_ACCOUNT</option>
            <option value="DISMISS_REPORT">DISMISS_REPORT</option>
          </select>
        </div>

        {state === "loading" && <div className="h-56 animate-pulse rounded-xl bg-[var(--surface-subtle)]" />}
        {state === "error" && (
          <div className="rounded-xl bg-[var(--danger-soft)] p-4 text-xs text-[var(--danger)]">{error}</div>
        )}
        {state === "success" && (
          <div role="region" aria-label="Moderated content table" tabIndex={0}
            className="max-w-full overflow-x-auto rounded-xl border border-[var(--border)] bg-[var(--surface)]">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="border-b border-[var(--border)] bg-[var(--canvas)] text-[11px] font-bold uppercase tracking-wider text-[var(--ink-muted)]">
                <tr>
                  <th className="px-4 py-3">Action</th>
                  <th className="px-4 py-3">Target</th>
                  <th className="px-4 py-3">Reason</th>
                  <th className="px-4 py-3">Staff</th>
                  <th className="px-4 py-3">Timestamp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {items.map((act) => (
                  <tr key={act.id}>
                    <td className="px-4 py-3 font-mono text-[11px] font-bold text-[var(--ink)]">
                      {act.actionType}
                    </td>
                    <td className="px-4 py-3 text-[var(--ink-secondary)]">
                      {act.targetType} ({act.targetRef.slice(0, 8)})
                    </td>
                    <td className="max-w-md px-4 py-3 text-[var(--ink-secondary)]">{act.reason}</td>
                    <td className="px-4 py-3 font-mono text-[11px] text-[var(--ink)]">
                      @{act.actor.username ?? act.actor.id.slice(0, 8)}
                    </td>
                    <td className="px-4 py-3 font-mono text-[11px] text-[var(--ink-muted)]">
                      {new Date(act.createdAt).toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {pagination && pagination.totalPages > 1 && (
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={pagination.page <= 1}
              onClick={() => {
                setState("loading");
                setPage((p) => p - 1);
              }}
            >
              Previous
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={!pagination.hasMore}
              onClick={() => {
                setState("loading");
                setPage((p) => p + 1);
              }}
            >
              Next
            </Button>
          </div>
        )}
      </div>
    </AdminShell>
  );
}
