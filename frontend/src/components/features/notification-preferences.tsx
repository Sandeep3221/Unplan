"use client";

import Link from "next/link";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { memberKey, restrictedQuery, useMemberIdentity } from "@/hooks/member-queries";
import {
  ArrowCounterClockwise,
  ArrowLeft,
  Bell,
  BellSlash,
  DeviceMobile,
  LockSimple,
  Trash,
  WarningCircle,
} from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import { formatChatRelativeTime } from "@/lib/date-time";
import {
  disableDevicePush,
  enableDevicePush,
  getBrowserPermissionState,
  isPushSupported,
  type BrowserPermissionState,
} from "@/lib/push/client";
import {
  deletePushSubscription,
  getNotificationPreferences,
  updateNotificationPreferences,
} from "@/services/notifications";
import type {
  NotificationCategory,
  NotificationPreferencesResponse,
} from "@/types/notifications";

type LoadState = "loading" | "error" | "success";

function ToggleSwitch({
  checked,
  disabled,
  label,
  onToggle,
}: {
  checked: boolean;
  disabled?: boolean;
  label: string;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={onToggle}
      className="inline-flex min-h-11 w-12 shrink-0 items-center rounded-lg disabled:cursor-not-allowed disabled:opacity-60"
    >
      <span aria-hidden="true" className={`flex h-7 w-full items-center rounded-full border ${
        checked ? "border-[var(--accent)] bg-[var(--accent)]" : "border-[var(--border-control)] bg-[var(--surface-tint)]"
      }`}>
        <span className={`size-5 rounded-full transition-transform ${
          checked ? "translate-x-6 bg-[var(--accent-ink)]" : "translate-x-0.5 bg-[var(--ink-muted)]"
        }`} />
      </span>
    </button>
  );
}

export function NotificationPreferencesView() {
  const client = useQueryClient();
  const identity = useMemberIdentity();
  const queryKey = memberKey(identity, "notification-preferences");
  const preferences = useQuery({
    ...restrictedQuery, queryKey,
    queryFn: ({ signal }) => getNotificationPreferences(signal),
  });
  const data = preferences.data;
  const loadState: LoadState = preferences.isPending || (preferences.isFetching && !data) ? "loading" : preferences.isError ? "error" : "success";
  const error = preferences.error?.message ?? "";
  function setData(update: NotificationPreferencesResponse | ((data: NotificationPreferencesResponse | undefined) => NotificationPreferencesResponse | undefined)) {
    client.setQueryData(queryKey, update);
  }
  const [savingCategory, setSavingCategory] = useState<NotificationCategory | null>(null);
  const [pushBusy, setPushBusy] = useState(false);
  const [removingSubId, setRemovingSubId] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const [actionError, setActionError] = useState("");
  const [permissionState, setPermissionState] = useState<BrowserPermissionState>(() =>
    getBrowserPermissionState()
  );

  const pushSupported = isPushSupported();

  async function handleToggleCategory(
    category: NotificationCategory,
    channel: "inAppEnabled" | "pushEnabled",
    nextValue: boolean
  ) {
    if (!data || savingCategory) return;
    setSavingCategory(category);
    setActionError("");
    setNotice("");

    await client.cancelQueries({ queryKey, exact: true });
    const previous = data;
    setData({
      ...data,
      categories: data.categories.map((c) =>
        c.category === category ? { ...c, [channel]: nextValue } : c
      ),
    });

    try {
      const updated = await updateNotificationPreferences([
        { category, [channel]: nextValue },
      ]);
      setData(updated);
    } catch (err) {
      setData(previous);
      setActionError(err instanceof Error ? err.message : "Could not save preference.");
    } finally {
      setSavingCategory(null);
    }
  }

  async function handleEnableDevicePush() {
    if (!data?.vapidPublicKey || pushBusy) return;
    setPushBusy(true);
    setActionError("");
    setNotice("");
    try {
      const sub = await enableDevicePush(data.vapidPublicKey);
      setPermissionState(getBrowserPermissionState());
      setData((prev) =>
        prev
          ? {
              ...prev,
              subscriptions: [
                sub,
                ...prev.subscriptions.filter((s) => s.id !== sub.id),
              ],
            }
          : prev
      );
      setNotice("Device notifications enabled for this browser.");
    } catch (err) {
      setPermissionState(getBrowserPermissionState());
      setActionError(
        err instanceof Error ? err.message : "Could not enable device notifications."
      );
    } finally {
      setPushBusy(false);
    }
  }

  async function handleRemoveSubscription(id: string) {
    if (removingSubId || !data) return;
    setRemovingSubId(id);
    setActionError("");
    setNotice("");
    try {
      await disableDevicePush(id).catch(async () => {
        await deletePushSubscription(id);
      });
      setData((prev) =>
        prev
          ? { ...prev, subscriptions: prev.subscriptions.filter((s) => s.id !== id) }
          : prev
      );
      setNotice("Device subscription removed.");
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Could not remove device.");
    } finally {
      setRemovingSubId(null);
    }
  }

  return (
    <div className="mx-auto grid min-w-0 max-w-2xl gap-4 md:gap-6">
      <div className="grid gap-3">
        <Link
          href="/notifications"
          className="inline-flex min-h-11 w-fit items-center gap-1.5 text-sm font-semibold text-[var(--ink-secondary)] hover:text-[var(--ink)]"
        >
          <ArrowLeft className="h-4 w-4" weight="regular" aria-hidden="true" />
          <span>Notifications</span>
        </Link>
        <div>
          <h1 className="text-2xl leading-tight font-bold tracking-tight text-[var(--ink)] sm:text-3xl">
            Notification preferences
          </h1>
          <p className="mt-1 text-sm text-[var(--ink-secondary)]">
            Choose what appears in-app and on this device.
          </p>
        </div>
      </div>

      {loadState === "loading" && (
        <div className="grid gap-4" role="status" aria-label="Loading preferences">
          <div className="h-32 animate-pulse rounded-2xl bg-[var(--surface-subtle)]" />
          <div className="h-64 animate-pulse rounded-2xl bg-[var(--surface-subtle)]" />
        </div>
      )}

      {loadState === "error" && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[var(--danger)]/25 bg-[var(--danger-soft)] p-5"
        >
          <div className="flex items-start gap-2.5 text-sm text-[var(--danger)]">
            <WarningCircle className="mt-0.5 h-5 w-5 shrink-0" weight="fill" aria-hidden="true" />
            <span>{error}</span>
          </div>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => {
              void preferences.refetch();
            }}
          >
            <ArrowCounterClockwise className="h-3.5 w-3.5" weight="bold" aria-hidden="true" />
            <span>Retry</span>
          </Button>
        </div>
      )}

      {loadState === "success" && data && (
        <div className="grid gap-6">
          {actionError && (
            <div
              role="alert"
              className="rounded-xl border border-[var(--danger)]/25 bg-[var(--danger-soft)] px-4 py-3 text-xs font-medium text-[var(--danger)]"
            >
              {actionError}
            </div>
          )}

          {notice && (
            <div
              role="status"
              className="rounded-xl border border-[var(--success)]/25 bg-[var(--success-soft)] px-4 py-3 text-xs font-medium text-[var(--success)]"
            >
              {notice}
            </div>
          )}

          {/* Device Web Push */}
          <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent)]">
                  {permissionState === "denied" || !pushSupported ? (
                    <BellSlash className="h-5 w-5" weight="regular" aria-hidden="true" />
                  ) : (
                    <Bell className="h-5 w-5" weight="regular" aria-hidden="true" />
                  )}
                </div>
                <div>
                  <h2 className="text-base font-bold text-[var(--ink)]">Device notifications</h2>
                  <p className="mt-1 text-xs leading-relaxed text-[var(--ink-secondary)]">
                    {!pushSupported
                      ? "This browser does not support Web Push notifications."
                      : !data.pushConfigured
                        ? "Web Push keys are not configured on this server. In-app notifications remain active."
                        : permissionState === "denied"
                          ? "Notifications are blocked in your browser site settings. Re-enable them there to receive alerts."
                          : permissionState === "granted"
                            ? "Browser notification permission is granted. Alerts exclude private message text and meeting points."
                            : "Receive discreet browser alerts for new requests, reminders, and messages."}
                  </p>
                </div>
              </div>

              {pushSupported && data.pushConfigured && data.vapidPublicKey && permissionState !== "denied" && (
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  busy={pushBusy}
                  onClick={() => void handleEnableDevicePush()}
                  className="shrink-0"
                >
                  {pushBusy ? "Enabling..." : "Enable device notifications"}
                </Button>
              )}
            </div>

            {data.subscriptions.length > 0 && (
              <div className="mt-4 divide-y divide-[var(--border)] border-t border-[var(--border)] pt-2">
                {data.subscriptions.map((sub) => (
                  <div
                    key={sub.id}
                    className="flex items-center justify-between gap-3 py-2.5 text-xs"
                  >
                    <div className="flex items-center gap-2 text-[var(--ink-secondary)]">
                      <DeviceMobile className="h-4 w-4 text-[var(--ink-muted)]" weight="regular" aria-hidden="true" />
                      <span className="font-semibold text-[var(--ink)]">
                        {sub.deviceLabel || "Registered browser"}
                      </span>
                      <span className="text-[var(--ink-muted)]">
                        · Added {formatChatRelativeTime(sub.createdAt)}
                      </span>
                    </div>
                    <button
                      type="button"
                      aria-label="Remove device"
                      disabled={removingSubId === sub.id}
                      onClick={() => void handleRemoveSubscription(sub.id)}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-full text-[var(--ink-muted)] hover:bg-[var(--danger-soft)] hover:text-[var(--danger)]"
                    >
                      <Trash className="h-4 w-4" weight="regular" aria-hidden="true" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Category Matrix */}
          <section className="grid gap-3">
            <h2 className="text-sm font-semibold text-[var(--ink-muted)]">
              Notification categories
            </h2>
            <div className="divide-y divide-[var(--border)] rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-4 sm:px-5">
              {data.categories.map((cat) => (
                <div
                  key={cat.category}
                  className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 pr-2">
                    <div className="flex items-center gap-2">
                      <p className="text-sm font-bold text-[var(--ink)]">{cat.label}</p>
                      {cat.essential && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-[var(--surface-subtle)] px-2 py-0.5 text-[10px] font-semibold text-[var(--ink-muted)]">
                          <LockSimple className="h-3 w-3" weight="bold" aria-hidden="true" />
                          <span>Essential</span>
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 text-xs text-[var(--ink-secondary)]">{cat.description}</p>
                    {cat.category === "MESSAGING" && (
                      <p className="mt-1 text-xs text-[var(--ink-muted)]">
                        Individual conversations you mute stay quiet even when messaging alerts are enabled.
                      </p>
                    )}
                  </div>

                  <div className="flex shrink-0 items-center gap-5">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-medium text-[var(--ink-secondary)]">In-app</span>
                      <ToggleSwitch
                        checked={cat.inAppEnabled}
                        disabled={cat.essential || savingCategory === cat.category}
                        label={`${cat.label} in-app notifications`}
                        onToggle={() =>
                          void handleToggleCategory(
                            cat.category,
                            "inAppEnabled",
                            !cat.inAppEnabled
                          )
                        }
                      />
                    </div>

                    <div className="flex items-center gap-2">
                      <span className="text-xs font-medium text-[var(--ink-secondary)]">Push</span>
                      <ToggleSwitch
                        checked={cat.pushEnabled}
                        disabled={!data.pushConfigured || savingCategory === cat.category}
                        label={`${cat.label} push notifications`}
                        onToggle={() =>
                          void handleToggleCategory(
                            cat.category,
                            "pushEnabled",
                            !cat.pushEnabled
                          )
                        }
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
