"use client";

import { useState } from "react";
import { WarningCircle, X } from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import { Z_INDEX } from "@/lib/z-index";

export function ConfirmReasonDialog({
  open,
  title,
  targetIdentity,
  resultingAction,
  confirmLabel,
  danger = false,
  busy = false,
  error = "",
  reasonLabel = "Administrative reason (recorded in audit history)",
  onCancel,
  onConfirm,
}: {
  open: boolean;
  title: string;
  targetIdentity: string;
  resultingAction: string;
  confirmLabel: string;
  danger?: boolean;
  busy?: boolean;
  error?: string;
  reasonLabel?: string;
  onCancel: () => void;
  onConfirm: (reason: string) => void;
}) {
  const [reason, setReason] = useState("");

  if (!open) return null;

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!reason.trim() || busy) return;
    onConfirm(reason.trim());
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-reason-title"
      style={{ zIndex: Z_INDEX.mobileDrawer }}
      className="fixed inset-0 flex items-center justify-center p-4"
    >
      <div onClick={onCancel} className="fixed inset-0 bg-black/50 backdrop-blur-[2px]" />
      <form
        onSubmit={handleSubmit}
        className="relative w-full max-w-md rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-[var(--shadow-elevated)]"
      >
        <div className="flex items-start justify-between gap-3">
          <h2 id="confirm-reason-title" className="text-base font-extrabold text-[var(--ink)]">
            {title}
          </h2>
          <button
            type="button"
            aria-label="Close dialog"
            onClick={onCancel}
            disabled={busy}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[var(--ink-muted)] hover:bg-[var(--surface-subtle)]"
          >
            <X className="h-4 w-4" weight="bold" aria-hidden="true" />
          </button>
        </div>

        <div className="mt-3 grid gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--canvas)] p-3 text-xs">
          <div>
            <span className="font-bold text-[var(--ink-muted)]">Target: </span>
            <span className="font-semibold text-[var(--ink)]">{targetIdentity}</span>
          </div>
          <div>
            <span className="font-bold text-[var(--ink-muted)]">Action: </span>
            <span className="text-[var(--ink-secondary)]">{resultingAction}</span>
          </div>
        </div>

        <div className="mt-4 grid gap-1.5">
          <label htmlFor="admin-action-reason" className="text-xs font-bold text-[var(--ink)]">
            {reasonLabel}
          </label>
          <textarea
            id="admin-action-reason"
            required
            minLength={3}
            maxLength={500}
            rows={3}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Enter clear moderation or administrative reason..."
            className="w-full resize-none rounded-xl border border-[var(--border)] bg-[var(--canvas)] px-3 py-2 text-sm text-[var(--ink)] focus:border-[var(--accent)] focus:outline-none"
          />
        </div>

        {error && (
          <div
            role="alert"
            className="mt-3 flex items-center gap-2 rounded-lg bg-[var(--danger-soft)] px-3 py-2 text-xs text-[var(--danger)]"
          >
            <WarningCircle className="h-4 w-4 shrink-0" weight="fill" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        <div className="mt-4 flex justify-end gap-2">
          <Button type="button" variant="ghost" size="sm" onClick={onCancel} disabled={busy}>
            Cancel
          </Button>
          <Button
            type="submit"
            variant={danger ? "danger" : "primary"}
            size="sm"
            busy={busy}
            disabled={reason.trim().length < 3}
          >
            {confirmLabel}
          </Button>
        </div>
      </form>
    </div>
  );
}
