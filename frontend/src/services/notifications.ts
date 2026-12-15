import { apiBaseUrl } from "@/lib/api";
import { apiFetch, notifyAccountAccessLost } from "@/lib/api-client";

import { MessagingApiError } from "@/services/messaging";
import type { RealtimeDescriptor } from "@/types/messaging";
import type {
  NotificationCategory,
  NotificationPreferencesResponse,
  NotificationsPageResponse,
  PushSubscriptionItem,
  UnreadNotificationsResponse,
} from "@/types/notifications";

async function notificationRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  const response = await apiFetch(apiBaseUrl + path, options);

  const payload = (await response.json().catch(() => null)) as
    | { success: true; data: T }
    | { success: false; error?: { code?: string; message?: string } }
    | null;

  if (!response.ok || !payload || !payload.success) {
    if (payload && "error" in payload) notifyAccountAccessLost(payload.error?.code);
    const message = payload && "error" in payload ? payload.error?.message : undefined;
    const code = payload && "error" in payload ? payload.error?.code : undefined;
    throw new MessagingApiError(
      message ?? "Request failed. Please try again.",
      response.status,
      code
    );
  }
  return payload.data;
}

export function listNotifications(params: {
  filter?: "all" | "unread";
  category?: NotificationCategory;
  beforeCursor?: string;
  limit?: number;
} = {}, signal?: AbortSignal): Promise<NotificationsPageResponse> {
  const query = new URLSearchParams();
  query.set("filter", params.filter ?? "all");
  if (params.category) query.set("category", params.category);
  if (params.beforeCursor) query.set("beforeCursor", params.beforeCursor);
  query.set("limit", String(params.limit ?? 20));
  return notificationRequest<NotificationsPageResponse>(
    `/account/notifications?${query.toString()}`, { signal },
  );
}

export function getUnreadNotificationCount(signal?: AbortSignal): Promise<UnreadNotificationsResponse> {
  return notificationRequest<UnreadNotificationsResponse>("/account/notifications/unread-count", { signal });
}

export function markNotificationRead(
  id: string
): Promise<{ id: string; readAt: string }> {
  return notificationRequest(`/account/notifications/${encodeURIComponent(id)}/read`, {
    method: "PATCH",
  });
}

export function markAllNotificationsRead(
  before?: string
): Promise<{ markedCount: number; cutoff: string }> {
  return notificationRequest("/account/notifications/read-all", {
    method: "PATCH",
    body: JSON.stringify(before ? { before } : {}),
  });
}

export function deleteNotification(
  id: string
): Promise<{ deleted: boolean; id: string }> {
  return notificationRequest(`/account/notifications/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
}

export function getNotificationPreferences(signal?: AbortSignal): Promise<NotificationPreferencesResponse> {
  return notificationRequest<NotificationPreferencesResponse>(
    "/account/notification-preferences", { signal }
  );
}

export function updateNotificationPreferences(
  preferences: Array<{
    category: NotificationCategory;
    inAppEnabled?: boolean;
    pushEnabled?: boolean;
  }>
): Promise<NotificationPreferencesResponse> {
  return notificationRequest<NotificationPreferencesResponse>(
    "/account/notification-preferences",
    {
      method: "PATCH",
      body: JSON.stringify({ preferences }),
    }
  );
}

export function getNotificationsRealtime(): Promise<
  RealtimeDescriptor<{ id: string; readAt: string | null; updatedAt: string }>
> {
  return notificationRequest("/account/realtime/notifications");
}

export function registerPushSubscription(payload: {
  endpoint: string;
  keys: { p256dh: string; auth: string };
  deviceLabel?: string | null;
}): Promise<PushSubscriptionItem> {
  return notificationRequest<PushSubscriptionItem>("/account/push-subscriptions", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function deletePushSubscription(
  id: string
): Promise<{ deleted: boolean; id: string }> {
  return notificationRequest(`/account/push-subscriptions/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
}
