"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  ArrowLeft,
  CheckCircle,
  Flag,
  Gavel,
  Prohibit,
  ShieldWarning,
  SignOut,
  WarningCircle,
} from "@phosphor-icons/react";
import { Brand } from "@/components/layout/brand";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { Button, buttonClasses } from "@/components/ui/button";
import { authClient } from "@/lib/auth/client";
import { closeRealtimeClient } from "@/lib/realtime/client";
import {
  createAppeal,
  getMyRestrictions,
  listMyAppeals,
  listMyReports,
  submitAppealAdditionalInfo,
} from "@/services/safety";
import type {
  AccountRestrictionsResponse,
  ModerationAppealItem,
  MyReportItem,
} from "@/types/safety";

function formatShortDate(iso: string): string {
  return new Date(iso).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

const RESTRICTION_LABELS: Record<string, string> = {
  FULL_SUSPENSION: "Full account suspension",
  MESSAGING_RESTRICTION: "Messaging restriction",
  HOSTING_RESTRICTION: "Hosting restriction",
  COMMUNITY_RESTRICTION: "Community restriction",
};

export function SafetyPortal() {
  const [state, setState] = useState<"loading" | "error" | "success">("loading");
  const [error, setError] = useState("");
  const [reloadTick, setReloadTick] = useState(0);

  const [restrictionsData, setRestrictionsData] = useState<AccountRestrictionsResponse | null>(null);
  const [appeals, setAppeals] = useState<ModerationAppealItem[]>([]);
  const [reports, setReports] = useState<MyReportItem[]>([]);

  const [appealingDecisionId, setAppealingDecisionId] = useState<string | null>(null);
  const [appealExplanation, setAppealExplanation] = useState("");
  const [appealBusy, setAppealBusy] = useState(false);
  const [appealError, setAppealError] = useState("");

  const [infoAppealId, setInfoAppealId] = useState<string | null>(null);
  const [infoText, setInfoText] = useState("");
  const [infoBusy, setInfoBusy] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  useEffect(() => {
    let active = true;
    Promise.all([
      getMyRestrictions(),
      listMyAppeals(),
      listMyReports(1, 15).catch(() => ({ items: [] })),
    ])
      .then(([resData, appealList, reportPage]) => {
        if (!active) return;
        setRestrictionsData(resData);
        setAppeals(appealList);
        setReports(reportPage.items);
        setError("");
        setState("success");
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Could not load account safety details.");
        setState("error");
      });

    return () => {
      active = false;
    };
  }, [reloadTick]);

  async function handleSubmitAppeal(event: React.FormEvent) {
    event.preventDefault();
    if (!appealingDecisionId || appealBusy) return;
    setAppealBusy(true);
    setAppealError("");
    try {
      await createAppeal({
        moderationActionId: appealingDecisionId,
        explanation: appealExplanation.trim(),
      });
      setAppealingDecisionId(null);
      setAppealExplanation("");
      setReloadTick((n) => n + 1);
    } catch (err) {
      setAppealError(err instanceof Error ? err.message : "Could not submit appeal.");
    } finally {
      setAppealBusy(false);
    }
  }

  async function handleSubmitAdditionalInfo(event: React.FormEvent) {
    event.preventDefault();
    if (!infoAppealId || infoBusy) return;
    setInfoBusy(true);
    setAppealError("");
    try {
      await submitAppealAdditionalInfo(infoAppealId, infoText.trim());
      setInfoAppealId(null);
      setInfoText("");
      setReloadTick((n) => n + 1);
    } catch (err) {
      setAppealError(err instanceof Error ? err.message : "Could not send response.");
    } finally {
      setInfoBusy(false);
    }
  }

  async function handleLogout() {
    setSigningOut(true);
    try {
      closeRealtimeClient();
      await authClient.signOut();
      location.replace("/");
    } catch {
      setSigningOut(false);
    }
  }

  const isSuspended = restrictionsData?.accountStatus === "SUSPENDED";

  return (
    <div className="min-h-[100dvh] bg-[var(--canvas)] text-[var(--ink)]">
      <header className="border-b border-[var(--border)] bg-[var(--canvas)] px-4 pt-(--safe-area-top) sm:px-6 lg:px-8">
        <div className="mx-auto flex min-h-14 max-w-4xl items-center justify-between gap-2">
          <div className="flex shrink-0 items-center gap-2">
            <Brand href={isSuspended ? "/safety" : "/home/discover"} className="min-h-11 shrink-0" />
            {!isSuspended && (
              <Link
                href="/home/profile"
                className="hidden min-h-11 items-center gap-1 text-xs font-semibold text-[var(--ink-secondary)] hover:text-[var(--ink)] sm:inline-flex"
              >
                <ArrowLeft className="h-3.5 w-3.5" weight="regular" aria-hidden="true" />
                <span>Back to app</span>
              </Link>
            )}
          </div>
          <div className="flex items-center gap-2">
            <Link
              href="/guidelines"
              className="hidden min-h-11 items-center text-xs font-semibold text-[var(--ink-secondary)] hover:text-[var(--accent)] sm:inline-flex"
            >
              Guidelines
            </Link>
            <ThemeToggle />
            <Button type="button" variant="ghost" size="sm" aria-label="Sign out" className="max-sm:size-11 max-sm:px-0" onClick={handleLogout} busy={signingOut}>
              <SignOut className="h-4 w-4" weight="regular" aria-hidden="true" />
              <span className="hidden sm:inline">Sign out</span>
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-4 py-4 sm:px-6 sm:py-8">
        <div className="mb-2 flex flex-wrap gap-x-4 sm:hidden">
          {!isSuspended && (
            <Link href="/home/profile" className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-[var(--ink-secondary)]">
              <ArrowLeft className="size-4" aria-hidden="true" /> Back to profile
            </Link>
          )}
          <Link href="/guidelines" className="inline-flex min-h-11 items-center text-sm font-semibold text-[var(--ink-secondary)]">Guidelines</Link>
        </div>
        <div className="grid gap-1">
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
            Safety & appeals
          </h1>
          <p className="text-sm text-[var(--ink-secondary)]">
            Review account restrictions, appeals, and reports.
          </p>
        </div>

        {state === "loading" && (
          <div className="mt-6 grid gap-4" role="status">
            <div className="h-24 animate-pulse rounded-2xl bg-[var(--surface-subtle)]" />
            <div className="h-44 animate-pulse rounded-2xl bg-[var(--surface-subtle)]" />
          </div>
        )}

        {state === "error" && (
          <div
            role="alert"
            className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--danger)]/30 bg-[var(--danger-soft)] p-4 text-sm text-[var(--danger)]"
          >
            <div className="flex items-center gap-2">
              <WarningCircle className="h-5 w-5 shrink-0" weight="fill" aria-hidden="true" />
              <span>{error}</span>
            </div>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => {
                setState("loading");
                setReloadTick((n) => n + 1);
              }}
            >
              Retry
            </Button>
          </div>
        )}

        {state === "success" && restrictionsData && (
          <div className="mt-6 grid gap-8">
            {/* Account Status Summary */}
            <section
              className={`rounded-2xl border p-5 ${
                isSuspended
                  ? "border-[var(--danger)]/40 bg-[var(--danger-soft)]"
                  : restrictionsData.activeRestrictions.length > 0
                    ? "border-[var(--accent)]/40 bg-[var(--accent-soft)]/50"
                    : "border-[var(--border)] bg-[var(--surface)]"
              }`}
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  {isSuspended ? (
                    <Prohibit className="mt-0.5 h-5 w-5 shrink-0 text-[var(--danger)]" weight="fill" aria-hidden="true" />
                  ) : restrictionsData.activeRestrictions.length > 0 ? (
                    <ShieldWarning className="mt-0.5 h-5 w-5 shrink-0 text-[var(--accent)]" weight="fill" aria-hidden="true" />
                  ) : (
                    <CheckCircle className="mt-0.5 h-5 w-5 shrink-0 text-[var(--success)]" weight="fill" aria-hidden="true" />
                  )}
                  <div className="grid gap-1">
                    <h2 className="text-base font-bold text-[var(--ink)]">
                      {isSuspended
                        ? "Your account is currently suspended"
                        : restrictionsData.activeRestrictions.length > 0
                          ? `${restrictionsData.activeRestrictions.length} active account restriction(s)`
                          : "Account in good standing"}
                    </h2>
                    <p className="text-xs leading-relaxed text-[var(--ink-secondary)]">
                      {isSuspended
                        ? "General application access is paused while a suspension is active. You can still review details and submit an appeal below."
                        : "You can manage blocked members in Profile or read our Community & Safety Guidelines anytime."}
                    </p>
                  </div>
                </div>
                {!isSuspended && (
                  <Link
                    href="/home/profile"
                    className={buttonClasses({ variant: "secondary", size: "sm" })}
                  >
                    Manage blocked accounts
                  </Link>
                )}
              </div>
            </section>

            {/* Active Restrictions */}
            {restrictionsData.activeRestrictions.length > 0 && (
              <section className="grid gap-3">
                <h2 className="text-sm font-semibold text-[var(--ink-muted)]">
                  Active restrictions
                </h2>
                <div className="grid gap-3">
                  {restrictionsData.activeRestrictions.map((r) => (
                    <div
                      key={r.id}
                      className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-sm font-bold text-[var(--ink)]">
                          {RESTRICTION_LABELS[r.type] ?? r.type}
                        </span>
                        <span className="text-xs font-medium text-[var(--ink-muted)]">
                          {r.expiresAt ? `Expires ${formatShortDate(r.expiresAt)}` : "Indefinite"}
                        </span>
                      </div>
                      <p className="mt-1.5 text-sm text-[var(--ink-secondary)] [overflow-wrap:anywhere]">{r.reason}</p>
                      <p className="mt-1 text-[11px] text-[var(--ink-muted)]">
                        Issued {formatShortDate(r.effectiveAt)}
                      </p>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Moderation Decisions & Appeal Submission */}
            <section className="grid gap-3">
              <div className="flex items-center gap-2">
                <Gavel className="h-4 w-4 text-[var(--accent)]" weight="regular" aria-hidden="true" />
                <h2 className="text-sm font-semibold text-[var(--ink-muted)]">
                  Moderation decisions eligible for appeal
                </h2>
              </div>

              {restrictionsData.appealableDecisions.length === 0 ? (
                <p className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3 text-sm text-[var(--ink-muted)]">
                  No moderation actions on record for your account.
                </p>
              ) : (
                <div className="divide-y divide-[var(--border)] rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-4">
                  {restrictionsData.appealableDecisions.map((d) => (
                    <div key={d.id} className="grid gap-3 py-4">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="grid gap-1">
                          <p className="text-sm font-bold text-[var(--ink)]">
                            {d.actionType.replace(/_/g, " ")} ({d.targetType.replace(/_/g, " ")})
                          </p>
                          <p className="text-sm text-[var(--ink-secondary)]">{d.reason}</p>
                          <p className="text-[11px] text-[var(--ink-muted)]">
                            Recorded {formatShortDate(d.createdAt)}
                          </p>
                        </div>

                        {d.canAppeal ? (
                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            onClick={() => {
                              setAppealError("");
                              setAppealExplanation("");
                              setAppealingDecisionId(d.id);
                            }}
                          >
                            Submit appeal
                          </Button>
                        ) : (
                          <span className="rounded-full bg-[var(--surface-subtle)] px-2.5 py-1 text-xs font-semibold text-[var(--ink-secondary)]">
                            Appeal {d.latestAppealStatus?.toLowerCase().replace(/_/g, " ") ?? "submitted"}
                          </span>
                        )}
                      </div>

                      {appealingDecisionId === d.id && (
                        <form
                          onSubmit={handleSubmitAppeal}
                          className="grid gap-3 rounded-xl border border-[var(--border)] bg-[var(--canvas)] p-3.5"
                        >
                          <label
                            htmlFor={`appeal-${d.id}`}
                            className="text-xs font-bold text-[var(--ink)]"
                          >
                            Explain why this decision should be reconsidered (10 to 1,500 characters)
                          </label>
                          <textarea
                            id={`appeal-${d.id}`}
                            rows={3}
                            required
                            minLength={10}
                            maxLength={1500}
                            value={appealExplanation}
                            onChange={(e) => setAppealExplanation(e.target.value)}
                            placeholder="Share clear facts or context for the appeal reviewer..."
                            className="w-full resize-none rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--ink)] focus:border-[var(--accent)] focus:outline-none"
                          />
                          {appealError && (
                            <p role="alert" className="text-xs font-medium text-[var(--danger)]">
                              {appealError}
                            </p>
                          )}
                          <div className="flex justify-end gap-2">
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() => setAppealingDecisionId(null)}
                              disabled={appealBusy}
                            >
                              Cancel
                            </Button>
                            <Button type="submit" variant="primary" size="sm" busy={appealBusy}>
                              Submit appeal
                            </Button>
                          </div>
                        </form>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Submitted Appeals */}
            <section className="grid gap-3">
              <h2 className="text-sm font-semibold text-[var(--ink-muted)]">
                Your appeals
              </h2>
              {appeals.length === 0 ? (
                <p className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3 text-sm text-[var(--ink-muted)]">
                  You have not submitted any appeals.
                </p>
              ) : (
                <div className="grid gap-3">
                  {appeals.map((appeal) => (
                    <div
                      key={appeal.id}
                      className="grid gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-[var(--accent)]">
                          {appeal.status.replace(/_/g, " ")}
                        </span>
                        <span className="text-[11px] text-[var(--ink-muted)]">
                          Submitted {formatShortDate(appeal.createdAt)}
                        </span>
                      </div>
                      <p className="text-sm text-[var(--ink)]">{appeal.explanation}</p>
                      {appeal.resolutionNote && (
                        <div className="rounded-xl bg-[var(--surface-subtle)] p-3 text-xs text-[var(--ink-secondary)]">
                          <span className="font-bold text-[var(--ink)]">Reviewer note: </span>
                          {appeal.resolutionNote}
                        </div>
                      )}
                      {appeal.additionalInfo && (
                        <p className="text-xs text-[var(--ink-secondary)]">
                          <span className="font-bold text-[var(--ink)]">Your follow-up: </span>
                          {appeal.additionalInfo}
                        </p>
                      )}
                      {appeal.status === "INFO_REQUESTED" && (
                        <div className="pt-1">
                          {infoAppealId === appeal.id ? (
                            <form onSubmit={handleSubmitAdditionalInfo} className="grid gap-2">
                              <textarea
                                rows={2}
                                required
                                minLength={5}
                                maxLength={1500}
                                value={infoText}
                                onChange={(e) => setInfoText(e.target.value)}
                                placeholder="Provide the requested clarification..."
                                className="w-full rounded-xl border border-[var(--border)] bg-[var(--canvas)] px-3 py-2 text-sm text-[var(--ink)]"
                              />
                              <div className="flex justify-end gap-2">
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => setInfoAppealId(null)}
                                >
                                  Cancel
                                </Button>
                                <Button type="submit" variant="primary" size="sm" busy={infoBusy}>
                                  Send information
                                </Button>
                              </div>
                            </form>
                          ) : (
                            <Button
                              type="button"
                              variant="secondary"
                              size="sm"
                              onClick={() => {
                                setInfoText("");
                                setInfoAppealId(appeal.id);
                              }}
                            >
                              Provide requested information
                            </Button>
                          )}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Submitted Reports */}
            {!isSuspended && (
              <section className="grid gap-3">
                <div className="flex items-center gap-2">
                  <Flag className="h-4 w-4 text-[var(--accent)]" weight="regular" aria-hidden="true" />
                  <h2 className="text-sm font-semibold text-[var(--ink-muted)]">
                    Reports you submitted
                  </h2>
                </div>
                {reports.length === 0 ? (
                  <p className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3 text-sm text-[var(--ink-muted)]">
                    You have not submitted any reports.
                  </p>
                ) : (
                  <div className="divide-y divide-[var(--border)] rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-4">
                    {reports.map((rep) => (
                      <div key={rep.id} className="grid gap-1 py-3.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-sm font-bold text-[var(--ink)]">
                            {rep.targetType.replace(/_/g, " ")} ({rep.reason.replace(/_/g, " ")})
                          </span>
                          <span className="rounded-full bg-[var(--surface-subtle)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--ink-secondary)]">
                            {rep.status.replace(/_/g, " ")}
                          </span>
                        </div>
                        {rep.resolutionNote && (
                          <p className="text-xs text-[var(--ink-secondary)]">{rep.resolutionNote}</p>
                        )}
                        <p className="text-[11px] text-[var(--ink-muted)]">
                          Filed {formatShortDate(rep.createdAt)}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
