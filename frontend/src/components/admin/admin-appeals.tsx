"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { WarningCircle } from "@phosphor-icons/react";
import { AdminShell } from "@/components/admin/admin-shell";
import { ConfirmReasonDialog } from "@/components/admin/confirm-reason-dialog";
import { Button } from "@/components/ui/button";
import { listAdminAppeals, resolveAdminAppeal } from "@/services/admin";
import type { AdminAppealItem, PaginationMeta } from "@/types/admin";
import type { AppealStatus } from "@/types/safety";

export function AdminAppealsPage() {
  const [status, setStatus] = useState<AppealStatus | "">("");
  const [page, setPage] = useState(1);
  const [state, setState] = useState<"loading" | "error" | "success">("loading");
  const [error, setError] = useState("");
  const [items, setItems] = useState<AdminAppealItem[]>([]);
  const [pagination, setPagination] = useState<PaginationMeta | null>(null);
  const [tick, setTick] = useState(0);

  const [pendingDecision, setPendingDecision] = useState<{
    appeal: AdminAppealItem;
    decision: "APPROVED" | "REJECTED" | "INFO_REQUESTED";
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [dialogError, setDialogError] = useState("");

  useEffect(() => {
    let active = true;
    listAdminAppeals({ page, limit: 20, status })
      .then((res) => {
        if (!active) return;
        setItems(res.items);
        setPagination(res.pagination);
        setError("");
        setState("success");
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Could not load appeals.");
        setState("error");
      });
    return () => {
      active = false;
    };
  }, [page, status, tick]);

  async function handleConfirm(reason: string) {
    if (!pendingDecision || busy) return;
    setBusy(true);
    setDialogError("");
    try {
      await resolveAdminAppeal(pendingDecision.appeal.id, {
        decision: pendingDecision.decision,
        resolutionNote: reason,
      });
      setPendingDecision(null);
      setTick((n) => n + 1);
    } catch (err) {
      setDialogError(err instanceof Error ? err.message : "Could not resolve appeal.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AdminShell title="Moderation Appeals">
      <div className="grid gap-4">
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3">
          <select
            aria-label="Filter by appeal status"
            value={status}
            onChange={(e) => {
              setState("loading");
              setPage(1);
              setStatus(e.target.value as AppealStatus | "");
            }}
            className="h-9 rounded-lg border border-[var(--border)] bg-[var(--canvas)] px-2.5 text-xs text-[var(--ink)]"
          >
            <option value="">All appeal statuses</option>
            <option value="OPEN">Open</option>
            <option value="IN_REVIEW">In review</option>
            <option value="INFO_REQUESTED">Info requested</option>
            <option value="APPROVED">Approved</option>
            <option value="REJECTED">Rejected</option>
          </select>
        </div>

        {state === "loading" && <div className="h-56 animate-pulse rounded-xl bg-[var(--surface-subtle)]" />}
        {state === "error" && (
          <div className="rounded-xl bg-[var(--danger-soft)] p-4 text-xs text-[var(--danger)]">
            <WarningCircle className="mr-1.5 inline h-4 w-4" weight="fill" aria-hidden="true" />
            {error}
          </div>
        )}

        {state === "success" && items.length === 0 && (
          <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-6 text-center text-xs text-[var(--ink-muted)]">
            No appeals in this queue.
          </div>
        )}

        {state === "success" && items.length > 0 && (
          <div className="grid gap-3">
            {items.map((appeal) => {
              const closed = appeal.status === "APPROVED" || appeal.status === "REJECTED";
              return (
                <div
                  key={appeal.id}
                  className="grid gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        href={`/admin/users/${appeal.appellant.id}`}
                        className="font-bold text-[var(--accent)] hover:underline"
                      >
                        @{appeal.appellant.username ?? appeal.appellant.id.slice(0, 8)}
                      </Link>
                      <span className="font-mono text-[11px] text-[var(--ink-muted)]">
                        {appeal.moderationAction.actionType} ({appeal.moderationAction.targetType})
                      </span>
                    </div>
                    <span className="rounded bg-[var(--surface-subtle)] px-2 py-0.5 font-mono text-[10px] font-bold text-[var(--ink)]">
                      {appeal.status}
                    </span>
                  </div>

                  <p className="text-[var(--ink)]">{appeal.explanation}</p>
                  {appeal.additionalInfo && (
                    <p className="rounded-lg bg-[var(--canvas)] p-2.5 text-[var(--ink-secondary)]">
                      <span className="font-bold text-[var(--ink)]">Appellant follow-up: </span>
                      {appeal.additionalInfo}
                    </p>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] pt-2 text-[11px] text-[var(--ink-muted)]">
                    <span>
                      Original issuer: @{appeal.moderationAction.actor.username ?? appeal.moderationAction.actorId.slice(0, 8)} · Reason: {appeal.moderationAction.reason}
                    </span>
                    {!closed && (
                      <div className="flex flex-wrap gap-2">
                        <Button
                          type="button"
                          variant="primary"
                          size="sm"
                          onClick={() => {
                            setDialogError("");
                            setPendingDecision({ appeal, decision: "APPROVED" });
                          }}
                        >
                          Approve
                        </Button>
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          onClick={() => {
                            setDialogError("");
                            setPendingDecision({ appeal, decision: "INFO_REQUESTED" });
                          }}
                        >
                          Request info
                        </Button>
                        <Button
                          type="button"
                          variant="danger"
                          size="sm"
                          onClick={() => {
                            setDialogError("");
                            setPendingDecision({ appeal, decision: "REJECTED" });
                          }}
                        >
                          Reject
                        </Button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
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

      <ConfirmReasonDialog
        open={Boolean(pendingDecision)}
        title={`Appeal decision: ${pendingDecision?.decision.replace(/_/g, " ") ?? ""}`}
        targetIdentity={`@${pendingDecision?.appeal.appellant.username ?? pendingDecision?.appeal.appellant.id ?? ""}`}
        resultingAction={
          pendingDecision?.decision === "APPROVED"
            ? "Approve appeal and automatically revoke restriction / restore moderated content"
            : pendingDecision?.decision === "REJECTED"
              ? "Reject appeal and keep current decision in effect"
              : "Ask the appellant for additional context before deciding"
        }
        confirmLabel="Confirm decision"
        danger={pendingDecision?.decision === "REJECTED"}
        busy={busy}
        error={dialogError}
        reasonLabel="Decision note shown to appellant"
        onCancel={() => setPendingDecision(null)}
        onConfirm={(note) => void handleConfirm(note)}
      />
    </AdminShell>
  );
}
