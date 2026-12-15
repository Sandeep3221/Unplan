"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { MagnifyingGlass, WarningCircle } from "@phosphor-icons/react";
import { AdminShell } from "@/components/admin/admin-shell";
import { Button } from "@/components/ui/button";
import { listAdminUsers } from "@/services/admin";
import type { AdminUserItem, PaginationMeta } from "@/types/admin";

export function AdminUsersPage() {
  const [q, setQ] = useState("");
  const [appliedQ, setAppliedQ] = useState("");
  const [status, setStatus] = useState("");
  const [roleFilter, setRoleFilter] = useState("");
  const [page, setPage] = useState(1);

  const [state, setState] = useState<"loading" | "error" | "success">("loading");
  const [error, setError] = useState("");
  const [items, setItems] = useState<AdminUserItem[]>([]);
  const [pagination, setPagination] = useState<PaginationMeta | null>(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let active = true;
    listAdminUsers({ page, limit: 20, q: appliedQ || undefined, status, role: roleFilter })
      .then((res) => {
        if (!active) return;
        setItems(res.items);
        setPagination(res.pagination);
        setError("");
        setState("success");
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Could not load users.");
        setState("error");
      });
    return () => {
      active = false;
    };
  }, [page, appliedQ, status, roleFilter, tick]);

  return (
    <AdminShell title="User Accounts & Roles">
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
              placeholder="Search users"
              className="min-h-11 w-full md:min-h-9 rounded-lg border border-[var(--border-strong)] bg-[var(--canvas)] pl-9 pr-3 text-xs text-[var(--ink)]"
            />
          </div>
          <select
            aria-label="Filter by account status"
            value={status}
            onChange={(e) => {
              setState("loading");
              setPage(1);
              setStatus(e.target.value);
            }}
            className="min-h-11 max-w-full md:min-h-9 rounded-lg border border-[var(--border-strong)] bg-[var(--canvas)] px-2.5 text-xs text-[var(--ink)]"
          >
            <option value="">All statuses</option>
            <option value="ACTIVE">Active</option>
            <option value="SUSPENDED">Suspended</option>
          </select>
          <select
            aria-label="Filter by platform role"
            value={roleFilter}
            onChange={(e) => {
              setState("loading");
              setPage(1);
              setRoleFilter(e.target.value);
            }}
            className="min-h-11 max-w-full md:min-h-9 rounded-lg border border-[var(--border-strong)] bg-[var(--canvas)] px-2.5 text-xs text-[var(--ink)]"
          >
            <option value="">All roles</option>
            <option value="USER">USER</option>
            <option value="MODERATOR">MODERATOR</option>
            <option value="ADMIN">ADMIN</option>
            <option value="SUPER_ADMIN">SUPER_ADMIN</option>
          </select>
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
          <div role="region" aria-label="Users table" tabIndex={0}
            className="max-w-full overflow-x-auto rounded-xl border border-[var(--border)] bg-[var(--surface)]">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="border-b border-[var(--border)] bg-[var(--canvas)] text-[11px] font-bold uppercase tracking-wider text-[var(--ink-muted)]">
                <tr>
                  <th className="px-4 py-3">Account</th>
                  <th className="px-4 py-3">Role</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Activity</th>
                  <th className="px-4 py-3">Restrictions / Reports</th>
                  <th className="px-4 py-3">Joined</th>
                  <th className="px-4 py-3 text-right">Manage</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {items.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-[var(--ink-muted)]">
                      No accounts match the filters.
                    </td>
                  </tr>
                ) : (
                  items.map((u) => (
                    <tr key={u.id} className="hover:bg-[var(--surface-subtle)]/50">
                      <td className="px-4 py-3">
                        <p className="font-bold text-[var(--ink)]">{u.displayName || "Pending onboarding"}</p>
                        <p className="font-mono text-[11px] text-[var(--ink-muted)]">
                          {u.username ? `@${u.username}` : u.id.slice(0, 8)}
                        </p>
                      </td>
                      <td className="px-4 py-3 font-mono text-[11px] font-bold text-[var(--ink)]">
                        {u.role}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`rounded px-2 py-0.5 font-mono text-[10px] font-bold ${
                            u.status === "SUSPENDED"
                              ? "bg-[var(--danger-soft)] text-[var(--danger)]"
                              : "bg-[var(--success-soft)] text-[var(--success)]"
                          }`}
                        >
                          {u.status}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-[var(--ink-secondary)]">
                        {u.counts.hostedExperiences} hosted · {u.counts.confirmedParticipations} joined · {u.counts.activeCommunities} clubs
                      </td>
                      <td className="px-4 py-3 text-[var(--ink-secondary)]">
                        {u.counts.activeRestrictions} active · {u.counts.reportsReceived} reports
                      </td>
                      <td className="px-4 py-3 font-mono text-[11px] text-[var(--ink-muted)]">
                        {new Date(u.createdAt).toLocaleDateString()}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <Link
                          href={`/admin/users/${u.id}`}
                          className="font-bold text-[var(--accent)] hover:underline"
                        >
                          Manage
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
              Page {pagination.page} of {pagination.totalPages} ({pagination.total} users)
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
