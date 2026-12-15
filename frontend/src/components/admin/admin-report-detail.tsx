"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowLeft, WarningCircle } from "@phosphor-icons/react";
import { AdminShell, useAdminContext } from "@/components/admin/admin-shell";
import { Button } from "@/components/ui/button";
import {
  assignAdminReport,
  getAdminReport,
  resolveAdminReport,
} from "@/services/admin";
import type { AdminReportDetail, ReportPriority } from "@/types/admin";
import type { RestrictionType } from "@/types/safety";

function ReportDetailBody({ reportId }: { reportId: string }) {
  const { role } = useAdminContext();
  const [state, setState] = useState<"loading" | "error" | "success">("loading");
  const [error, setError] = useState("");
  const [report, setReport] = useState<AdminReportDetail | null>(null);
  const [tick, setTick] = useState(0);

  const [priority, setPriority] = useState<ReportPriority>("MEDIUM");
  const [internalNotes, setInternalNotes] = useState("");
  const [assignBusy, setAssignBusy] = useState(false);

  const [resolutionStatus, setResolutionStatus] = useState<"RESOLVED" | "DISMISSED">("RESOLVED");
  const [moderationDecision, setModerationDecision] = useState<
    "NONE" | "HIDE_CONTENT" | "RESTRICT_ACCOUNT" | "SUSPEND_ACCOUNT"
  >("NONE");
  const [restrictionType, setRestrictionType] = useState<RestrictionType>("MESSAGING_RESTRICTION");
  const [expiryDays, setExpiryDays] = useState("7");
  const [resolutionNote, setResolutionNote] = useState("");
  const [resolveBusy, setResolveBusy] = useState(false);
  const [actionError, setActionError] = useState("");

  useEffect(() => {
    let active = true;
    getAdminReport(reportId)
      .then((res) => {
        if (!active) return;
        setReport(res);
        setPriority(res.priority);
        setInternalNotes(res.internalNotes ?? "");
        setError("");
        setState("success");
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Could not load report details.");
        setState("error");
      });
    return () => {
      active = false;
    };
  }, [reportId, tick]);

  async function handleAssign(assignToSelf: boolean) {
    if (assignBusy) return;
    setAssignBusy(true);
    setActionError("");
    try {
      await assignAdminReport(reportId, {
        assignToSelf: assignToSelf || undefined,
        priority,
        internalNotes: internalNotes.trim() || null,
      });
      setTick((n) => n + 1);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Could not update report assignment.");
    } finally {
      setAssignBusy(false);
    }
  }

  async function handleResolve(event: React.FormEvent) {
    event.preventDefault();
    if (resolveBusy) return;
    setResolveBusy(true);
    setActionError("");
    try {
      let restrictionExpiresAt: string | null = null;
      if (moderationDecision === "RESTRICT_ACCOUNT" && expiryDays !== "indefinite") {
        const daysNum = Number(expiryDays);
        if (Number.isFinite(daysNum) && daysNum > 0) {
          restrictionExpiresAt = new Date(Date.now() + daysNum * 86_400_000).toISOString();
        }
      }

      await resolveAdminReport(reportId, {
        status: resolutionStatus,
        resolutionNote: resolutionNote.trim(),
        internalNotes: internalNotes.trim() || null,
        moderationDecision: resolutionStatus === "DISMISSED" ? "NONE" : moderationDecision,
        restrictionType: moderationDecision === "RESTRICT_ACCOUNT" ? restrictionType : undefined,
        restrictionExpiresAt:
          moderationDecision === "RESTRICT_ACCOUNT" ? restrictionExpiresAt : undefined,
      });
      setTick((n) => n + 1);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Could not resolve report.");
    } finally {
      setResolveBusy(false);
    }
  }

  if (state === "loading") {
    return <div className="h-64 animate-pulse rounded-xl bg-[var(--surface-subtle)]" />;
  }

  if (state === "error" || !report) {
    return (
      <div className="rounded-xl bg-[var(--danger-soft)] p-4 text-xs text-[var(--danger)]">
        <p className="inline-flex items-center gap-2 font-medium">
          <WarningCircle className="h-4 w-4 shrink-0" weight="fill" aria-hidden="true" />
          {error || "Report unavailable."}
        </p>
      </div>
    );
  }

  const isClosed = report.status === "RESOLVED" || report.status === "DISMISSED";
  const isAdmin = role === "ADMIN" || role === "SUPER_ADMIN";

  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link
          href="/admin/reports"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--ink-secondary)] hover:text-[var(--ink)]"
        >
          <ArrowLeft className="h-4 w-4" weight="regular" aria-hidden="true" />
          <span>Back to queue</span>
        </Link>
        <span className="font-mono text-xs text-[var(--ink-muted)]">ID: {report.id}</span>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1.3fr_1fr]">
        <div className="grid gap-4">
          <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-extrabold text-[var(--ink)]">
                {report.targetType.replace(/_/g, " ")} Report ({report.reason.replace(/_/g, " ")})
              </h2>
              <span className="rounded bg-[var(--surface-subtle)] px-2 py-0.5 font-mono text-[11px] font-bold text-[var(--ink)]">
                {report.status}
              </span>
            </div>
            <dl className="mt-3 grid gap-2 text-xs">
              <div className="flex justify-between gap-2">
                <dt className="text-[var(--ink-muted)]">Target reference</dt>
                <dd className="font-mono text-[var(--ink)]">{report.targetRef}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-[var(--ink-muted)]">Reporter</dt>
                <dd className="text-[var(--ink)]">
                  {report.reporter.username ? `@${report.reporter.username}` : report.reporter.id}
                </dd>
              </div>
              {report.targetUser && (
                <div className="flex justify-between gap-2">
                  <dt className="text-[var(--ink-muted)]">Associated user</dt>
                  <dd>
                    {isAdmin ? (
                      <Link
                        href={`/admin/users/${report.targetUser.id}`}
                        className="font-semibold text-[var(--accent)] hover:underline"
                      >
                        @{report.targetUser.username ?? report.targetUser.id} ({report.targetUser.status})
                      </Link>
                    ) : (
                      <span>@{report.targetUser.username ?? report.targetUser.id}</span>
                    )}
                  </dd>
                </div>
              )}
              <div className="flex justify-between gap-2">
                <dt className="text-[var(--ink-muted)]">Assigned moderator</dt>
                <dd className="text-[var(--ink)]">
                  {report.assignedModerator?.username
                    ? `@${report.assignedModerator.username}`
                    : "Unassigned"}
                </dd>
              </div>
            </dl>
            {report.explanation && (
              <div className="mt-3 rounded-lg bg-[var(--canvas)] p-3 text-xs text-[var(--ink-secondary)]">
                <p className="font-bold text-[var(--ink)]">Reporter explanation</p>
                <p className="mt-1 whitespace-pre-line">{report.explanation}</p>
              </div>
            )}
          </section>

          <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-xs font-bold uppercase tracking-wider text-[var(--ink-muted)]">
                Captured context snapshot (access audited)
              </h2>
              {report.evidenceExpiresAt && (
                <span className="font-mono text-[10px] text-[var(--ink-muted)]">
                  Expires {new Date(report.evidenceExpiresAt).toLocaleDateString()}
                </span>
              )}
            </div>
            {report.evidenceExpired ? (
              <p className="mt-2 text-xs text-[var(--ink-muted)]">
                Captured evidence passed its retention period and is no longer exposed.
              </p>
            ) : report.evidenceSnapshot ? (
              <pre className="mt-2 max-h-56 overflow-auto rounded-lg bg-[var(--canvas)] p-3 font-mono text-[11px] text-[var(--ink-secondary)]">
                {JSON.stringify(report.evidenceSnapshot, null, 2)}
              </pre>
            ) : (
              <p className="mt-2 text-xs text-[var(--ink-muted)]">No evidence snapshot captured.</p>
            )}
          </section>

          {report.moderationActions.length > 0 && (
            <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4">
              <h2 className="text-xs font-bold uppercase tracking-wider text-[var(--ink-muted)]">
                Recorded actions on this report
              </h2>
              <div className="mt-2 divide-y divide-[var(--border)]">
                {report.moderationActions.map((act) => (
                  <div key={act.id} className="grid gap-1 py-2.5 text-xs">
                    <div className="flex justify-between gap-2 font-bold text-[var(--ink)]">
                      <span>{act.actionType.replace(/_/g, " ")}</span>
                      <span className="font-mono text-[11px] text-[var(--ink-muted)]">
                        @{act.actor.username ?? act.actor.id}
                      </span>
                    </div>
                    <p className="text-[var(--ink-secondary)]">{act.reason}</p>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>

        <div className="grid gap-4 self-start">
          {!isClosed ? (
            <>
              <section className="grid gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4">
                <h2 className="text-xs font-bold uppercase tracking-wider text-[var(--ink-muted)]">
                  Assignment & triage notes
                </h2>
                <select
                  aria-label="Report priority"
                  value={priority}
                  onChange={(e) => setPriority(e.target.value as ReportPriority)}
                  className="h-9 rounded-lg border border-[var(--border)] bg-[var(--canvas)] px-3 text-xs text-[var(--ink)]"
                >
                  <option value="LOW">LOW</option>
                  <option value="MEDIUM">MEDIUM</option>
                  <option value="HIGH">HIGH</option>
                  <option value="URGENT">URGENT</option>
                </select>
                <textarea
                  rows={3}
                  value={internalNotes}
                  onChange={(e) => setInternalNotes(e.target.value)}
                  placeholder="Staff-only triage notes (never shown to users)..."
                  className="w-full rounded-lg border border-[var(--border)] bg-[var(--canvas)] p-2.5 text-xs text-[var(--ink)]"
                />
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    busy={assignBusy}
                    onClick={() => void handleAssign(true)}
                  >
                    Assign to me & mark In Review
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    busy={assignBusy}
                    onClick={() => void handleAssign(false)}
                  >
                    Save notes
                  </Button>
                </div>
              </section>

              <form
                onSubmit={handleResolve}
                className="grid gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4"
              >
                <h2 className="text-xs font-bold uppercase tracking-wider text-[var(--ink-muted)]">
                  Resolve report
                </h2>

                <div className="grid gap-1.5 text-xs">
                  <label className="font-semibold text-[var(--ink)]">Outcome</label>
                  <select
                    value={resolutionStatus}
                    onChange={(e) =>
                      setResolutionStatus(e.target.value as "RESOLVED" | "DISMISSED")
                    }
                    className="h-9 rounded-lg border border-[var(--border)] bg-[var(--canvas)] px-2.5 text-xs text-[var(--ink)]"
                  >
                    <option value="RESOLVED">Resolve report</option>
                    <option value="DISMISSED">Dismiss report (no action needed)</option>
                  </select>
                </div>

                {resolutionStatus === "RESOLVED" && (
                  <>
                    <div className="grid gap-1.5 text-xs">
                      <label className="font-semibold text-[var(--ink)]">Moderation action</label>
                      <select
                        value={moderationDecision}
                        onChange={(e) =>
                          setModerationDecision(
                            e.target.value as
                              | "NONE"
                              | "HIDE_CONTENT"
                              | "RESTRICT_ACCOUNT"
                              | "SUSPEND_ACCOUNT"
                          )
                        }
                        className="h-9 rounded-lg border border-[var(--border)] bg-[var(--canvas)] px-2.5 text-xs text-[var(--ink)]"
                      >
                        <option value="NONE">Record resolution only</option>
                        {report.targetType !== "USER" && (
                          <option value="HIDE_CONTENT">Hide reported content</option>
                        )}
                        {report.targetUser && (
                          <option value="RESTRICT_ACCOUNT">Restrict target account</option>
                        )}
                        {isAdmin && report.targetUser && (
                          <option value="SUSPEND_ACCOUNT">Suspend target account</option>
                        )}
                      </select>
                    </div>

                    {moderationDecision === "RESTRICT_ACCOUNT" && (
                      <div className="grid gap-2 sm:grid-cols-2">
                        <select
                          aria-label="Restriction type"
                          value={restrictionType}
                          onChange={(e) =>
                            setRestrictionType(e.target.value as RestrictionType)
                          }
                          className="h-9 rounded-lg border border-[var(--border)] bg-[var(--canvas)] px-2.5 text-xs text-[var(--ink)]"
                        >
                          <option value="MESSAGING_RESTRICTION">Messaging restriction</option>
                          <option value="HOSTING_RESTRICTION">Hosting restriction</option>
                          <option value="COMMUNITY_RESTRICTION">Community restriction</option>
                        </select>
                        <select
                          aria-label="Restriction duration"
                          value={expiryDays}
                          onChange={(e) => setExpiryDays(e.target.value)}
                          className="h-9 rounded-lg border border-[var(--border)] bg-[var(--canvas)] px-2.5 text-xs text-[var(--ink)]"
                        >
                          <option value="3">3 days</option>
                          <option value="7">7 days</option>
                          <option value="14">14 days</option>
                          <option value="30">30 days</option>
                          {isAdmin && <option value="indefinite">Indefinite</option>}
                        </select>
                      </div>
                    )}
                  </>
                )}

                <div className="grid gap-1.5 text-xs">
                  <label htmlFor="report-resolution-note" className="font-semibold text-[var(--ink)]">
                    Resolution reason (required)
                  </label>
                  <textarea
                    id="report-resolution-note"
                    required
                    minLength={3}
                    maxLength={500}
                    rows={3}
                    value={resolutionNote}
                    onChange={(e) => setResolutionNote(e.target.value)}
                    placeholder="Clear summary of decision and reason..."
                    className="w-full rounded-lg border border-[var(--border)] bg-[var(--canvas)] p-2.5 text-xs text-[var(--ink)]"
                  />
                </div>

                {actionError && (
                  <p role="alert" className="text-xs font-medium text-[var(--danger)]">
                    {actionError}
                  </p>
                )}

                <Button
                  type="submit"
                  variant={moderationDecision === "SUSPEND_ACCOUNT" ? "danger" : "primary"}
                  size="sm"
                  busy={resolveBusy}
                >
                  {resolutionStatus === "DISMISSED" ? "Dismiss report" : "Confirm resolution"}
                </Button>
              </form>
            </>
          ) : (
            <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 text-xs">
              <h2 className="font-bold uppercase tracking-wider text-[var(--ink-muted)]">
                Resolution summary
              </h2>
              <p className="mt-2 font-semibold text-[var(--ink)]">{report.status}</p>
              <p className="mt-1 text-[var(--ink-secondary)]">{report.resolutionNote}</p>
              {report.resolvedBy && (
                <p className="mt-2 text-[var(--ink-muted)]">
                  Decided by @{report.resolvedBy.username ?? report.resolvedBy.id}
                </p>
              )}
            </section>
          )}
        </div>
      </div>
    </div>
  );
}

export function AdminReportDetailPage({ id }: { id: string }) {
  return (
    <AdminShell title="Report Inspection">
      <ReportDetailBody reportId={id} />
    </AdminShell>
  );
}
