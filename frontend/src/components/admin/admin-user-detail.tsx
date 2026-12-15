"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowLeft, WarningCircle } from "@phosphor-icons/react";
import { AdminShell, useAdminContext } from "@/components/admin/admin-shell";
import { ConfirmReasonDialog } from "@/components/admin/confirm-reason-dialog";
import { Button } from "@/components/ui/button";
import {
  getAdminUser,
  reactivateAdminUser,
  restrictAdminUser,
  updateAdminUserRole,
} from "@/services/admin";
import type { AdminUserDetail } from "@/types/admin";
import type { PlatformRole } from "@/types/profile";
import type { RestrictionType } from "@/types/safety";

function UserDetailBody({ userId }: { userId: string }) {
  const { role: actorRole } = useAdminContext();
  const [state, setState] = useState<"loading" | "error" | "success">("loading");
  const [error, setError] = useState("");
  const [user, setUser] = useState<AdminUserDetail | null>(null);
  const [tick, setTick] = useState(0);

  const [restrictionType, setRestrictionType] = useState<RestrictionType>("MESSAGING_RESTRICTION");
  const [duration, setDuration] = useState("7");
  const [roleSelection, setRoleSelection] = useState<PlatformRole>("USER");

  const [dialogMode, setDialogMode] = useState<
    | null
    | { kind: "restrict" }
    | { kind: "reactivate"; restrictionId?: string }
    | { kind: "role" }
  >(null);
  const [dialogBusy, setDialogBusy] = useState(false);
  const [dialogError, setDialogError] = useState("");

  useEffect(() => {
    let active = true;
    getAdminUser(userId)
      .then((res) => {
        if (!active) return;
        setUser(res);
        setRoleSelection(res.role);
        setError("");
        setState("success");
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Could not load account.");
        setState("error");
      });
    return () => {
      active = false;
    };
  }, [userId, tick]);

  async function handleDialogConfirm(reason: string) {
    if (!dialogMode || !user || dialogBusy) return;
    setDialogBusy(true);
    setDialogError("");
    try {
      if (dialogMode.kind === "restrict") {
        let expiresAt: string | null = null;
        if (duration !== "indefinite") {
          const days = Number(duration);
          expiresAt = new Date(Date.now() + days * 86_400_000).toISOString();
        }
        await restrictAdminUser(user.id, {
          type: restrictionType,
          reason,
          expiresAt,
        });
      } else if (dialogMode.kind === "reactivate") {
        await reactivateAdminUser(user.id, {
          reason,
          restrictionId: dialogMode.restrictionId,
        });
      } else {
        await updateAdminUserRole(user.id, {
          role: roleSelection,
          reason,
        });
      }
      setDialogMode(null);
      setTick((n) => n + 1);
    } catch (err) {
      setDialogError(err instanceof Error ? err.message : "Operation failed.");
    } finally {
      setDialogBusy(false);
    }
  }

  if (state === "loading") {
    return <div className="h-64 animate-pulse rounded-xl bg-[var(--surface-subtle)]" />;
  }

  if (state === "error" || !user) {
    return (
      <div className="rounded-xl bg-[var(--danger-soft)] p-4 text-xs text-[var(--danger)]">
        <p className="inline-flex items-center gap-2 font-medium">
          <WarningCircle className="h-4 w-4 shrink-0" weight="fill" aria-hidden="true" />
          {error || "Account unavailable."}
        </p>
      </div>
    );
  }

  const targetIdentity = `${user.displayName || "Member"} (${user.username ? `@${user.username}` : user.id})`;

  return (
    <div className="grid gap-6">
      <div className="flex items-center justify-between">
        <Link
          href="/admin/users"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--ink-secondary)] hover:text-[var(--ink)]"
        >
          <ArrowLeft className="h-4 w-4" weight="regular" aria-hidden="true" />
          <span>Back to users</span>
        </Link>
        <span className="font-mono text-xs text-[var(--ink-muted)]">{user.id}</span>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1.2fr_1fr]">
        <div className="grid gap-4">
          <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h2 className="text-base font-extrabold text-[var(--ink)]">
                  {user.displayName || "Pending onboarding"}
                </h2>
                <p className="font-mono text-xs text-[var(--ink-muted)]">
                  {user.username ? `@${user.username}` : "No username set"}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <span className="rounded bg-[var(--surface-subtle)] px-2 py-0.5 font-mono text-[11px] font-bold text-[var(--ink)]">
                  {user.role}
                </span>
                <span
                  className={`rounded px-2 py-0.5 font-mono text-[11px] font-bold ${
                    user.status === "SUSPENDED"
                      ? "bg-[var(--danger-soft)] text-[var(--danger)]"
                      : "bg-[var(--success-soft)] text-[var(--success)]"
                  }`}
                >
                  {user.status}
                </span>
              </div>
            </div>

            <div className="mt-4 grid grid-cols-3 gap-2 border-t border-[var(--border)] pt-3 text-xs">
              <div>
                <p className="text-[var(--ink-muted)]">Hosted</p>
                <p className="font-mono font-bold text-[var(--ink)]">{user.counts.hostedExperiences}</p>
              </div>
              <div>
                <p className="text-[var(--ink-muted)]">Clubs active</p>
                <p className="font-mono font-bold text-[var(--ink)]">{user.counts.communityMembers}</p>
              </div>
              <div>
                <p className="text-[var(--ink-muted)]">Reports received</p>
                <p className="font-mono font-bold text-[var(--ink)]">{user.counts.reportsAgainstUser}</p>
              </div>
            </div>
          </section>

          <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4">
            <h2 className="text-xs font-bold uppercase tracking-wider text-[var(--ink-muted)]">
              Account restrictions ({user.restrictions.length})
            </h2>
            {user.restrictions.length === 0 ? (
              <p className="mt-2 text-xs text-[var(--ink-muted)]">No restrictions issued.</p>
            ) : (
              <div className="mt-2 divide-y divide-[var(--border)]">
                {user.restrictions.map((r) => (
                  <div key={r.id} className="grid gap-1 py-3 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-bold text-[var(--ink)]">
                        {r.type.replace(/_/g, " ")} {r.isActive ? "(ACTIVE)" : r.revokedAt ? "(REVOKED)" : "(EXPIRED)"}
                      </span>
                      {r.isActive && (
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          onClick={() => {
                            setDialogError("");
                            setDialogMode({ kind: "reactivate", restrictionId: r.id });
                          }}
                        >
                          Revoke
                        </Button>
                      )}
                    </div>
                    <p className="text-[var(--ink-secondary)]">{r.reason}</p>
                    <p className="font-mono text-[10px] text-[var(--ink-muted)]">
                      Effective {new Date(r.effectiveAt).toLocaleString()}
                      {r.expiresAt ? ` | Expires ${new Date(r.expiresAt).toLocaleString()}` : " | Indefinite"}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>

        <div className="grid gap-4 self-start">
          <section className="grid gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4">
            <h2 className="text-xs font-bold uppercase tracking-wider text-[var(--ink-muted)]">
              Apply restriction or suspension
            </h2>
            <select
              aria-label="Restriction type"
              value={restrictionType}
              onChange={(e) => setRestrictionType(e.target.value as RestrictionType)}
              className="h-9 rounded-lg border border-[var(--border)] bg-[var(--canvas)] px-2.5 text-xs text-[var(--ink)]"
            >
              <option value="MESSAGING_RESTRICTION">Messaging restriction</option>
              <option value="HOSTING_RESTRICTION">Hosting restriction</option>
              <option value="COMMUNITY_RESTRICTION">Community contribution restriction</option>
              <option value="FULL_SUSPENSION">Full account suspension</option>
            </select>
            <select
              aria-label="Duration"
              value={duration}
              onChange={(e) => setDuration(e.target.value)}
              className="h-9 rounded-lg border border-[var(--border)] bg-[var(--canvas)] px-2.5 text-xs text-[var(--ink)]"
            >
              <option value="1">24 hours</option>
              <option value="3">3 days</option>
              <option value="7">7 days</option>
              <option value="30">30 days</option>
              <option value="indefinite">Indefinite</option>
            </select>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant={restrictionType === "FULL_SUSPENSION" ? "danger" : "primary"}
                size="sm"
                onClick={() => {
                  setDialogError("");
                  setDialogMode({ kind: "restrict" });
                }}
              >
                {restrictionType === "FULL_SUSPENSION" ? "Suspend account" : "Apply restriction"}
              </Button>
              {user.status === "SUSPENDED" && (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setDialogError("");
                    setDialogMode({ kind: "reactivate" });
                  }}
                >
                  Reactivate account
                </Button>
              )}
            </div>
          </section>

          {actorRole === "SUPER_ADMIN" && (
            <section className="grid gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4">
              <h2 className="text-xs font-bold uppercase tracking-wider text-[var(--ink-muted)]">
                Platform role (SUPER_ADMIN only)
              </h2>
              <select
                aria-label="Platform role"
                value={roleSelection}
                onChange={(e) => setRoleSelection(e.target.value as PlatformRole)}
                className="h-9 rounded-lg border border-[var(--border)] bg-[var(--canvas)] px-2.5 text-xs text-[var(--ink)]"
              >
                <option value="USER">USER</option>
                <option value="MODERATOR">MODERATOR</option>
                <option value="ADMIN">ADMIN</option>
                <option value="SUPER_ADMIN">SUPER_ADMIN</option>
              </select>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={roleSelection === user.role}
                onClick={() => {
                  setDialogError("");
                  setDialogMode({ kind: "role" });
                }}
              >
                Update platform role
              </Button>
            </section>
          )}
        </div>
      </div>

      <ConfirmReasonDialog
        open={Boolean(dialogMode)}
        title={
          dialogMode?.kind === "role"
            ? "Confirm platform role change"
            : dialogMode?.kind === "reactivate"
              ? "Confirm reactivation / revocation"
              : "Confirm account restriction"
        }
        targetIdentity={targetIdentity}
        resultingAction={
          dialogMode?.kind === "role"
            ? `Change role from ${user.role} to ${roleSelection}`
            : dialogMode?.kind === "reactivate"
              ? "Revoke active restriction(s) and reactivate account if eligible"
              : `Apply ${restrictionType} (${duration === "indefinite" ? "Indefinite" : `${duration} days`})`
        }
        confirmLabel="Confirm action"
        danger={dialogMode?.kind === "restrict" && restrictionType === "FULL_SUSPENSION"}
        busy={dialogBusy}
        error={dialogError}
        onCancel={() => setDialogMode(null)}
        onConfirm={(reason) => void handleDialogConfirm(reason)}
      />
    </div>
  );
}

export function AdminUserDetailPage({ id }: { id: string }) {
  return (
    <AdminShell title="Account Management">
      <UserDetailBody userId={id} />
    </AdminShell>
  );
}
