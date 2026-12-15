"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { MagnifyingGlass, WarningCircle } from "@phosphor-icons/react";
import { AdminShell } from "@/components/admin/admin-shell";
import { Button } from "@/components/ui/button";
import { listAdminReports } from "@/services/admin";
import type { AdminReportListItem, PaginationMeta, ReportPriority } from "@/types/admin";
import type { ReportStatus, ReportTargetType } from "@/types/safety";

export function AdminReportsPage() {
  const [status, setStatus] = useState<ReportStatus | "">("");
  const [targetType, setTargetType] = useState<ReportTargetType | "">("");
  const [priority, setPriority] = useState<ReportPriority | "">("");
  const [assignedToMe, setAssignedToMe] = useState(false);
  const [q, setQ] = useState("");
  const [appliedQ, setAppliedQ] = useState("");
  const [page, setPage] = useState(1);

  const [state, setState] = useState<"loading" | "error" | "success">("loading");
  const [error, setError] = useState("");
  const [items, setItems] = useState<AdminReportListItem[]>([]);
  const [pagination, setPagination] = useState<PaginationMeta | null>(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let active = true;
    listAdminReports({
      page,
      limit: 20,
      status,
      targetType,
      priority,
      assignedToMe: assignedToMe || undefined,
      q: appliedQ || undefined,
    })
      .then((res) => {
        if (!active) return;
        setItems(res.items);
        setPagination(res.pagination);
        setError("");
        setState("success");
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Could not load reports.");
        setState("error");
      });
    return () => {
      active = false;
    };
  }, [page, status, targetType, priority, assignedToMe, appliedQ, tick]);

  return (
    <AdminShell title="Moderation Report Queue">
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
              placeholder="Search username, reference ID, or notes..."
              className="min-h-11 w-full md:min-h-9 rounded-lg border border-[var(--border-strong)] bg-[var(--canvas)] pl-9 pr-3 text-xs text-[var(--ink)]"
            />
          </div>
          <select
            aria-label="Filter by status"
            value={status}
            onChange={(e) => {
              setState("loading");
              setPage(1);
              setStatus(e.target.value as ReportStatus | "");
            }}
            className="min-h-11 max-w-full md:min-h-9 rounded-lg border border-[var(--border-strong)] bg-[var(--canvas)] px-2.5 text-xs text-[var(--ink)]"
          >
            <option value="">All statuses</option>
            <option value="OPEN">Open</option>
            <option value="IN_REVIEW">In review</option>
            <option value="RESOLVED">Resolved</option>
            <option value="DISMISSED">Dismissed</option>
          </select>
          <select
            aria-label="Filter by target type"
            value={targetType}
            onChange={(e) => {
              setState("loading");
              setPage(1);
              setTargetType(e.target.value as ReportTargetType | "");
            }}
            className="min-h-11 max-w-full md:min-h-9 rounded-lg border border-[var(--border-strong)] bg-[var(--canvas)] px-2.5 text-xs text-[var(--ink)]"
          >
            <option value="">All targets</option>
            <option value="USER">User</option>
            <option value="EXPERIENCE">Experience</option>
            <option value="COMMUNITY">Community</option>
            <option value="COMMUNITY_POST">Community post</option>
            <option value="COMMUNITY_COMMENT">Comment</option>
            <option value="MESSAGE">Message</option>
          </select>
          <select
            aria-label="Filter by priority"
            value={priority}
            onChange={(e) => {
              setState("loading");
              setPage(1);
              setPriority(e.target.value as ReportPriority | "");
            }}
            className="min-h-11 max-w-full md:min-h-9 rounded-lg border border-[var(--border-strong)] bg-[var(--canvas)] px-2.5 text-xs text-[var(--ink)]"
          >
            <option value="">All priorities</option>
            <option value="URGENT">Urgent</option>
            <option value="HIGH">High</option>
            <option value="MEDIUM">Medium</option>
            <option value="LOW">Low</option>
          </select>
          <label className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--canvas)] px-3 text-xs font-medium text-[var(--ink-secondary)]">
            <input
              type="checkbox"
              checked={assignedToMe}
              onChange={(e) => {
                setState("loading");
                setPage(1);
                setAssignedToMe(e.target.checked);
              }}
              className="accent-[var(--accent)]"
            />
            <span>Assigned to me</span>
          </label>
          <Button type="submit" variant="secondary" size="sm">
            Search
          </Button>
        </form>

        {state === "loading" && (
          <div className="h-56 animate-pulse rounded-xl bg-[var(--surface-subtle)]" />
        )}

        {state === "error" && (
          <div className="flex items-center justify-between rounded-xl bg-[var(--danger-soft)] p-4 text-xs text-[var(--danger)]">
            <span className="inline-flex items-center gap-2">
              <WarningCircle className="h-4 w-4 shrink-0" weight="fill" aria-hidden="true" />
              {error}
            </span>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => {
                setState("loading");
                setTick((n) => n + 1);
              }}
            >
              Retry
            </Button>
          </div>
        )}

        {state === "success" && (
          <div role="region" aria-label="Reports table" tabIndex={0}
            className="max-w-full overflow-x-auto rounded-xl border border-[var(--border)] bg-[var(--surface)]">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="border-b border-[var(--border)] bg-[var(--canvas)] text-[11px] font-bold uppercase tracking-wider text-[var(--ink-muted)]">
                <tr>
                  <th className="px-4 py-3">Target</th>
                  <th className="px-4 py-3">Reason</th>
                  <th className="px-4 py-3">Priority</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Assignee</th>
                  <th className="px-4 py-3">Filed</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {items.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-[var(--ink-muted)]">
                      No reports match the selected filters.
                    </td>
                  </tr>
                ) : (
                  items.map((rep) => (
                    <tr key={rep.id} className="hover:bg-[var(--surface-subtle)]/50">
                      <td className="px-4 py-3">
                        <p className="font-bold text-[var(--ink)]">
                          {rep.targetType.replace(/_/g, " ")}
                        </p>
                        <p className="font-mono text-[11px] text-[var(--ink-muted)]">
                          {rep.targetUser?.username
                            ? `@${rep.targetUser.username}`
                            : rep.targetExperience?.title || rep.targetCommunity?.name || rep.targetRef.slice(0, 8)}
                        </p>
                      </td>
                      <td className="px-4 py-3 font-medium text-[var(--ink-secondary)]">
                        {rep.reason.replace(/_/g, " ")}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`rounded px-2 py-0.5 font-mono text-[10px] font-bold ${
                            rep.priority === "URGENT" || rep.priority === "HIGH"
                              ? "bg-[var(--danger-soft)] text-[var(--danger)]"
                              : "bg-[var(--surface-subtle)] text-[var(--ink-secondary)]"
                          }`}
                        >
                          {rep.priority}
                        </span>
                      </td>
                      <td className="px-4 py-3 font-semibold text-[var(--ink)]">
                        {rep.status.replace(/_/g, " ")}
                      </td>
                      <td className="px-4 py-3 text-[var(--ink-secondary)]">
                        {rep.assignedModerator?.username
                          ? `@${rep.assignedModerator.username}`
                          : "Unassigned"}
                      </td>
                      <td className="px-4 py-3 font-mono text-[11px] text-[var(--ink-muted)]">
                        {new Date(rep.createdAt).toLocaleDateString()}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <Link
                          href={`/admin/reports/${rep.id}`}
                          className="font-bold text-[var(--accent)] hover:underline"
                        >
                          Inspect
                        </Link>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}

        {pagination && pagination.totalPages > 1 && (
          <div className="flex items-center justify-between text-xs text-[var(--ink-muted)]">
            <span>
              Page {pagination.page} of {pagination.totalPages} ({pagination.total} reports)
            </span>
            <div className="flex gap-2">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={pagination.page <= 1}
                onClick={() => {
                  setState("loading");
                  setPage((p) => Math.max(1, p - 1));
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
    </AdminShell>
  );
}
