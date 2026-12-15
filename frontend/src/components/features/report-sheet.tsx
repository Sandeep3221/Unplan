"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { CheckCircle, Flag, ShieldCheck, WarningCircle, X } from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import { Z_INDEX } from "@/lib/z-index";
import { submitReport } from "@/services/safety";
import type { ReportReason, ReportTargetType } from "@/types/safety";

const REPORT_REASONS: Array<{ value: ReportReason; label: string; hint: string }> = [
  { value: "UNSAFE_BEHAVIOR", label: "Unsafe behaviour", hint: "Physical risk, intimidation, or dangerous activity" },
  { value: "HARASSMENT", label: "Harassment or bullying", hint: "Targeted abuse, threats, or unwanted contact" },
  { value: "FRAUD", label: "Fraud or misleading activity", hint: "Scams, deceptive listings, or fake requests" },
  { value: "INAPPROPRIATE_CONTENT", label: "Inappropriate content", hint: "Explicit, violent, or harmful material" },
  { value: "SPAM", label: "Spam", hint: "Repetitive promotion or off-topic solicitation" },
  { value: "IMPERSONATION", label: "Impersonation", hint: "Pretending to be another person or organisation" },
  { value: "PRIVACY_VIOLATION", label: "Privacy violation", hint: "Sharing private details without consent" },
  { value: "OTHER", label: "Other", hint: "Something else that violates community guidelines" },
];

export function ReportSheet({
  targetType,
  targetId,
  targetLabel,
  open: controlledOpen,
  onClose: controlledClose,
  renderTrigger,
}: {
  targetType: ReportTargetType;
  targetId: string;
  targetLabel: string;
  open?: boolean;
  onClose?: () => void;
  renderTrigger?: (openSheet: () => void) => ReactNode;
}) {
  const reduce = useReducedMotion();
  const [internalOpen, setInternalOpen] = useState(false);
  const isOpen = controlledOpen !== undefined ? controlledOpen : internalOpen;

  const [reason, setReason] = useState<ReportReason>("UNSAFE_BEHAVIOR");
  const [explanation, setExplanation] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [confirmation, setConfirmation] = useState("");

  function openSheet() {
    setError("");
    setConfirmation("");
    setExplanation("");
    setReason("UNSAFE_BEHAVIOR");
    setInternalOpen(true);
  }

  function closeSheet() {
    if (busy) return;
    if (controlledClose) {
      controlledClose();
    } else {
      setInternalOpen(false);
    }
    setError("");
    setConfirmation("");
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const res = await submitReport({
        targetType,
        targetId,
        reason,
        explanation: explanation.trim() || null,
      });
      setConfirmation(res.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not submit your report.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      {renderTrigger ? (
        renderTrigger(openSheet)
      ) : controlledOpen === undefined ? (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={openSheet}
          className="text-[var(--ink-muted)] hover:text-[var(--danger)]"
        >
          <Flag className="h-4 w-4" weight="regular" aria-hidden="true" />
          <span>Report</span>
        </Button>
      ) : null}

      <AnimatePresence>
        {isOpen && (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="report-sheet-title"
            style={{ zIndex: Z_INDEX.mobileDrawer }}
            className="fixed inset-0 flex items-end justify-center sm:items-center sm:p-4"
          >
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: reduce ? 0 : 0.16 }}
              onClick={closeSheet}
              className="fixed inset-0 bg-black/50 backdrop-blur-[2px]"
            />

            <motion.div
              initial={reduce ? { opacity: 1 } : { y: 36, opacity: 0.92 }}
              animate={{ y: 0, opacity: 1 }}
              exit={reduce ? { opacity: 0 } : { y: 36, opacity: 0 }}
              transition={{ duration: reduce ? 0 : 0.2, ease: [0.22, 1, 0.36, 1] }}
              className="relative max-h-[88dvh] w-full max-w-md overflow-y-auto rounded-t-3xl border border-[var(--border)] bg-[var(--surface)] p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-[var(--shadow-elevated)] sm:rounded-3xl sm:p-6"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 id="report-sheet-title" className="text-lg font-extrabold text-[var(--ink)]">
                    Report {targetLabel}
                  </h2>
                  <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
                    Reports are reviewed privately by platform moderators.
                  </p>
                </div>
                <button
                  type="button"
                  aria-label="Close report dialog"
                  onClick={closeSheet}
                  className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--surface-subtle)] text-[var(--ink)]"
                >
                  <X className="h-4 w-4" weight="bold" aria-hidden="true" />
                </button>
              </div>

              {confirmation ? (
                <div className="mt-5 grid gap-4">
                  <div className="flex items-start gap-3 rounded-2xl bg-[var(--success-soft)] p-4 text-sm text-[var(--ink)]">
                    <CheckCircle
                      className="mt-0.5 h-5 w-5 shrink-0 text-[var(--success)]"
                      weight="fill"
                      aria-hidden="true"
                    />
                    <div className="grid gap-1">
                      <p className="font-bold">Report received</p>
                      <p className="text-xs leading-relaxed text-[var(--ink-secondary)]">
                        {confirmation}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <Link
                      href="/safety"
                      onClick={closeSheet}
                      className="text-xs font-semibold text-[var(--accent)] hover:underline"
                    >
                      View your reports in Safety Centre
                    </Link>
                    <Button type="button" variant="primary" size="sm" onClick={closeSheet}>
                      Done
                    </Button>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleSubmit} className="mt-4 grid gap-4">
                  <fieldset className="grid gap-1.5">
                    <legend className="mb-1 text-xs font-bold uppercase tracking-wider text-[var(--ink-muted)]">
                      Reason
                    </legend>
                    {REPORT_REASONS.map((item) => {
                      const active = reason === item.value;
                      return (
                        <label
                          key={item.value}
                          className={`flex cursor-pointer items-start gap-2.5 rounded-xl border px-3 py-2.5 text-left transition-colors ${
                            active
                              ? "border-[var(--accent)] bg-[var(--accent-soft)]/50"
                              : "border-[var(--border)] bg-[var(--canvas)] hover:bg-[var(--surface-subtle)]"
                          }`}
                        >
                          <input
                            type="radio"
                            name="report-reason"
                            value={item.value}
                            checked={active}
                            onChange={() => setReason(item.value)}
                            className="mt-0.5 accent-[var(--accent)]"
                          />
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-[var(--ink)]">{item.label}</p>
                            <p className="text-[11px] text-[var(--ink-muted)]">{item.hint}</p>
                          </div>
                        </label>
                      );
                    })}
                  </fieldset>

                  <div className="grid gap-1.5">
                    <label
                      htmlFor="report-explanation"
                      className="text-xs font-bold uppercase tracking-wider text-[var(--ink-muted)]"
                    >
                      Additional details (optional)
                    </label>
                    <textarea
                      id="report-explanation"
                      rows={3}
                      maxLength={1000}
                      value={explanation}
                      onChange={(e) => setExplanation(e.target.value)}
                      placeholder="Add context that helps moderators review this fairly..."
                      className="w-full resize-none rounded-xl border border-[var(--border)] bg-[var(--canvas)] px-3 py-2 text-sm text-[var(--ink)] placeholder:text-[var(--ink-muted)] focus:border-[var(--accent)] focus:outline-none"
                    />
                  </div>

                  <div className="flex items-start gap-2 rounded-xl bg-[var(--surface-subtle)] px-3 py-2.5 text-[11px] leading-relaxed text-[var(--ink-secondary)]">
                    <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent)]" weight="regular" aria-hidden="true" />
                    <span>
                      Your identity is not shared with the reported account. In emergencies, contact local authorities directly.
                    </span>
                  </div>

                  {error && (
                    <div
                      role="alert"
                      className="flex items-center gap-2 rounded-xl bg-[var(--danger-soft)] px-3 py-2 text-xs font-medium text-[var(--danger)]"
                    >
                      <WarningCircle className="h-4 w-4 shrink-0" weight="fill" aria-hidden="true" />
                      <span>{error}</span>
                    </div>
                  )}

                  <div className="flex items-center justify-end gap-2">
                    <Button type="button" variant="ghost" size="sm" onClick={closeSheet} disabled={busy}>
                      Cancel
                    </Button>
                    <Button type="submit" variant="primary" size="sm" busy={busy}>
                      Submit report
                    </Button>
                  </div>
                </form>
              )}
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </>
  );
}
