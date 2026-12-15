"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { WarningCircle } from "@phosphor-icons/react";
import { AdminShell, useAdminContext } from "@/components/admin/admin-shell";
import { Button } from "@/components/ui/button";
import { getAdminOverview } from "@/services/admin";
import type { AdminOverviewResponse } from "@/types/admin";

function OverviewBody() {
  const { role } = useAdminContext();
  const [days, setDays] = useState(30);
  const [state, setState] = useState<"loading" | "error" | "success">("loading");
  const [error, setError] = useState("");
  const [data, setData] = useState<AdminOverviewResponse | null>(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let active = true;
    getAdminOverview(days)
      .then((res) => {
        if (!active) return;
        setData(res);
        setError("");
        setState("success");
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Could not load overview statistics.");
        setState("error");
      });
    return () => {
      active = false;
    };
  }, [days, tick]);

  if (role === "MODERATOR") {
    return (
      <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5">
        <h2 className="text-sm font-bold text-[var(--ink)]">Moderator Workspace</h2>
        <p className="mt-1 text-xs text-[var(--ink-secondary)]">
          Platform overview metrics are restricted to platform admins. Open the report queue or moderation tools to begin reviewing items.
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          <Link
            href="/admin/reports"
            className="inline-flex h-9 items-center rounded-lg bg-[var(--accent)] px-3.5 text-xs font-bold text-[var(--accent-ink)]"
          >
            Open report queue
          </Link>
          <Link
            href="/admin/experiences"
            className="inline-flex h-9 items-center rounded-lg border border-[var(--border)] bg-[var(--canvas)] px-3.5 text-xs font-semibold text-[var(--ink)]"
          >
            Experiences moderation
          </Link>
        </div>
      </div>
    );
  }

  const maxDailyCount = data
    ? Math.max(1, ...data.registrationsByDay.map((d) => d.count))
    : 1;

  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-semibold text-[var(--ink-muted)]">
            Live PostgreSQL platform counts (excludes private message inspection)
          </p>
        </div>
        <div className="flex items-center gap-1.5">
          {[7, 30, 90].map((w) => (
            <button
              key={w}
              type="button"
              onClick={() => {
                if (w === days) return;
                setState("loading");
                setDays(w);
              }}
              className={`h-8 rounded-lg px-3 text-xs font-semibold transition-colors ${
                days === w
                  ? "bg-[var(--accent)] text-[var(--accent-ink)]"
                  : "border border-[var(--border)] bg-[var(--surface)] text-[var(--ink-secondary)] hover:text-[var(--ink)]"
              }`}
            >
              {w}d
            </button>
          ))}
        </div>
      </div>

      {state === "loading" && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4" role="status">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="h-20 animate-pulse rounded-xl bg-[var(--surface-subtle)]" />
          ))}
        </div>
      )}

      {state === "error" && (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 rounded-xl border border-[var(--danger)]/30 bg-[var(--danger-soft)] p-4 text-xs text-[var(--danger)]"
        >
          <span className="inline-flex items-center gap-2 font-medium">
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

      {state === "success" && data && (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {[
              { label: "Registered accounts", value: data.metrics.totalUsers, sub: `${data.metrics.newRegistrations} joined (${data.windowDays}d)` },
              { label: "Account status: Active", value: data.metrics.activeAccountStatusUsers, sub: `${data.metrics.suspendedUsers} suspended` },
              { label: "Published experiences", value: data.metrics.publishedExperiences, sub: `${data.metrics.upcomingExperiences} upcoming` },
              { label: "Confirmed participations", value: data.metrics.confirmedParticipations, sub: "Across published & past plans" },
              { label: "Active communities", value: data.metrics.activeCommunities, sub: `${data.metrics.activeCommunityMemberships} active memberships` },
              { label: "Open reports", value: data.metrics.openReports, sub: `${data.metrics.inReviewReports} in review`, href: "/admin/reports" },
              { label: "Pending appeals", value: data.metrics.pendingAppeals, sub: "Open, in review, or waiting info", href: "/admin/appeals" },
              { label: "Suspended accounts", value: data.metrics.suspendedUsers, sub: "Requires admin reactivation or appeal", href: "/admin/users?status=SUSPENDED" },
            ].map((card) => (
              <div
                key={card.label}
                className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3.5"
              >
                <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--ink-muted)]">
                  {card.label}
                </p>
                <p className="mt-1 font-mono text-2xl font-extrabold text-[var(--ink)]">
                  {card.value}
                </p>
                <div className="mt-1 flex items-center justify-between gap-2 text-[11px] text-[var(--ink-muted)]">
                  <span>{card.sub}</span>
                  {card.href && (
                    <Link href={card.href} className="font-semibold text-[var(--accent)] hover:underline">
                      Open
                    </Link>
                  )}
                </div>
              </div>
            ))}
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4">
              <h2 className="text-xs font-bold uppercase tracking-wider text-[var(--ink-muted)]">
                New account registrations ({data.windowDays} days)
              </h2>
              {data.registrationsByDay.length === 0 ? (
                <p className="mt-4 text-xs text-[var(--ink-muted)]">
                  No new registrations recorded in this period.
                </p>
              ) : (
                <div className="mt-4 grid gap-2">
                  <div className="flex h-28 items-end gap-1 border-b border-[var(--border)] pb-1">
                    {data.registrationsByDay.map((day) => {
                      const pct = Math.max(8, Math.round((day.count / maxDailyCount) * 100));
                      return (
                        <div
                          key={day.date}
                          title={`${day.date}: ${day.count}`}
                          style={{ height: `${pct}%` }}
                          className="min-w-[6px] flex-1 rounded-t bg-[var(--accent)]/85"
                        />
                      );
                    })}
                  </div>
                  <div className="flex justify-between font-mono text-[10px] text-[var(--ink-muted)]">
                    <span>{data.registrationsByDay[0]?.date}</span>
                    <span>{data.registrationsByDay[data.registrationsByDay.length - 1]?.date}</span>
                  </div>
                </div>
              )}
            </section>

            <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-bold uppercase tracking-wider text-[var(--ink-muted)]">
                  Recent moderation actions
                </h2>
                <Link href="/admin/moderation" className="text-xs font-semibold text-[var(--accent)] hover:underline">
                  View all
                </Link>
              </div>
              {data.recentModerationActions.length === 0 ? (
                <p className="mt-4 text-xs text-[var(--ink-muted)]">
                  No moderation actions recorded yet.
                </p>
              ) : (
                <div className="mt-3 divide-y divide-[var(--border)]">
                  {data.recentModerationActions.map((act) => (
                    <div key={act.id} className="grid gap-0.5 py-2.5 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-[var(--ink)]">
                          {act.actionType.replace(/_/g, " ")} ({act.targetType.replace(/_/g, " ")})
                        </span>
                        <span className="font-mono text-[10px] text-[var(--ink-muted)]">
                          {new Date(act.createdAt).toLocaleDateString()}
                        </span>
                      </div>
                      <p className="truncate text-[var(--ink-secondary)]">{act.reason}</p>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        </>
      )}
    </div>
  );
}

export function AdminOverviewPage() {
  return (
    <AdminShell title="Platform Overview">
      <OverviewBody />
    </AdminShell>
  );
}
