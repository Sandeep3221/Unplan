"use client";

import {
  createRealtimeClient,
  QueryRefreshController,
  type RawLiveQuerySubscription,
  type RealtimeClient,
  type SealedLiveQuery,
} from "@neon/realtime/client";
import { MessagingApiError } from "@/services/messaging";
import type { RealtimeDescriptor } from "@/types/messaging";

export type SyncStatus = "connecting" | "live" | "reconnecting" | "polling";

let sharedClient: RealtimeClient | null = null;
let sharedClientUrl: string | null = null;

function getOrCreateClient(url: string): RealtimeClient {
  if (sharedClient && sharedClientUrl === url) {
    return sharedClient;
  }
  if (sharedClient) {
    sharedClient.close();
  }
  sharedClient = createRealtimeClient({ url, logLevel: "silent" });
  sharedClientUrl = url;
  return sharedClient;
}

export function closeRealtimeClient(): void {
  if (sharedClient) {
    sharedClient.close();
    sharedClient = null;
    sharedClientUrl = null;
  }
}

const MESSAGES_UPDATED_EVENT = "unplan:messages-updated";
const NOTIFICATIONS_UPDATED_EVENT = "unplan:notifications-updated";

export function notifyMessagesUpdated(): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(MESSAGES_UPDATED_EVENT));
  }
}

export function subscribeMessagesUpdated(listener: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener(MESSAGES_UPDATED_EVENT, listener);
  return () => window.removeEventListener(MESSAGES_UPDATED_EVENT, listener);
}

export function notifyNotificationsUpdated(): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(NOTIFICATIONS_UPDATED_EVENT));
  }
}

export function subscribeNotificationsUpdated(listener: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener(NOTIFICATIONS_UPDATED_EVENT, listener);
  return () => window.removeEventListener(NOTIFICATIONS_UPDATED_EVENT, listener);
}

function isRevokedAuthError(error: unknown): boolean {
  if (error instanceof MessagingApiError) {
    return error.status === 401 || error.status === 403 || error.status === 404;
  }
  return false;
}

export function subscribeRealtimeSignal<Row>({
  fetchDescriptor,
  onSignal,
  onStatusChange,
  onAccessRevoked,
  fallbackIntervalMs = 6000,
}: {
  fetchDescriptor: () => Promise<RealtimeDescriptor<Row>>;
  onSignal: () => Promise<void> | void;
  onStatusChange?: (status: SyncStatus) => void;
  onAccessRevoked?: () => void;
  fallbackIntervalMs?: number;
}): () => void {
  let disposed = false;
  let pollingTimer: number | null = null;
  let reconnectTimer: number | null = null;
  let subscription: RawLiveQuerySubscription<Row> | null = null;
  let refreshController: QueryRefreshController<Row> | null = null;
  let unsubUpdate: (() => void) | null = null;
  let unsubState: (() => void) | null = null;
  let wasLive = false;
  let sawInitialRows = false;
  let reconnectAttempt = 0;
  let signalInFlight = false;
  let signalQueued = false;

  function revokeAndDispose() {
    if (disposed) return;
    disposed = true;
    document.removeEventListener("visibilitychange", onVisibilityChange);
    stopPolling();
    if (reconnectTimer !== null) {
      window.clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
    tearDownSubscription();
    onAccessRevoked?.();
  }

  async function runSignal() {
    if (disposed) return;
    if (signalInFlight) {
      signalQueued = true;
      return;
    }
    signalInFlight = true;
    try {
      await onSignal();
    } catch (err) {
      if (isRevokedAuthError(err)) {
        revokeAndDispose();
        return;
      }
      // Transient errors handled cleanly by callers during REST sync
    } finally {
      signalInFlight = false;
      if (signalQueued && !disposed) {
        signalQueued = false;
        void runSignal();
      }
    }
  }

  function stopPolling() {
    if (pollingTimer !== null) {
      window.clearInterval(pollingTimer);
      pollingTimer = null;
    }
  }

  function startPolling(status: SyncStatus) {
    if (disposed) return;
    onStatusChange?.(status);
    if (pollingTimer !== null) return;
    pollingTimer = window.setInterval(() => {
      if (!disposed && document.visibilityState === "visible") {
        void runSignal();
      }
    }, fallbackIntervalMs);
  }

  function tearDownSubscription() {
    refreshController?.stop();
    refreshController = null;
    unsubUpdate?.();
    unsubUpdate = null;
    unsubState?.();
    unsubState = null;
    subscription?.unsubscribe();
    subscription = null;
    sawInitialRows = false;
  }

  function scheduleReconnect() {
    if (disposed || reconnectTimer !== null) return;
    const exp = Math.min(30_000, 1500 * Math.pow(2, reconnectAttempt));
    const jitter = Math.floor(Math.random() * 900);
    reconnectAttempt = Math.min(reconnectAttempt + 1, 5);
    reconnectTimer = window.setTimeout(() => {
      reconnectTimer = null;
      if (!disposed) {
        void start();
      }
    }, exp + jitter);
  }

  function onVisibilityChange() {
    if (!disposed && document.visibilityState === "visible") {
      void runSignal();
      if (!subscription && reconnectTimer !== null) {
        window.clearTimeout(reconnectTimer);
        reconnectTimer = null;
        void start();
      }
    }
  }
  document.addEventListener("visibilitychange", onVisibilityChange);

  async function start() {
    if (disposed) return;
    tearDownSubscription();
    onStatusChange?.(wasLive ? "reconnecting" : "connecting");

    try {
      const descriptor = await fetchDescriptor();
      if (disposed) return;

      if (!descriptor.enabled || !descriptor.url || !descriptor.sealedQuery) {
        startPolling("polling");
        return;
      }

      const client = getOrCreateClient(descriptor.url);
      const sealed = descriptor.sealedQuery as SealedLiveQuery<Row>;
      const sub = client.subscribe<Row>(sealed, { materialize: false });
      subscription = sub;

      unsubUpdate = sub.onUpdate((update) => {
        if (disposed) return;
        if (update.type === "rows" && !sawInitialRows) {
          sawInitialRows = true;
          return;
        }
        void runSignal();
      });

      unsubState = sub.onStateChange((state) => {
        if (disposed) return;
        if (state.status === "live") {
          const recovering = wasLive || reconnectAttempt > 0;
          wasLive = true;
          reconnectAttempt = 0;
          stopPolling();
          onStatusChange?.("live");
          if (recovering) {
            void runSignal();
          }
        } else if (state.status === "connecting" || state.status === "stale") {
          if (wasLive) {
            onStatusChange?.("reconnecting");
            startPolling("reconnecting");
          }
        } else if (state.status === "error" || state.status === "closed") {
          startPolling(wasLive ? "reconnecting" : "polling");
          tearDownSubscription();
          scheduleReconnect();
        }
      });

      const controller = new QueryRefreshController<Row>({
        query: sealed,
        subscription: sub,
        refreshQuery: async () => {
          try {
            const next = await fetchDescriptor();
            if (!next.enabled || !next.sealedQuery) {
              throw Error("Realtime disabled");
            }
            return next.sealedQuery as SealedLiveQuery<Row>;
          } catch (err) {
            if (isRevokedAuthError(err)) {
              revokeAndDispose();
            }
            throw err;
          }
        },
        renewSubscription: (nextQuery) => sub.renew(nextQuery),
        onRefreshExhausted: (err) => {
          if (disposed) return;
          if (isRevokedAuthError(err)) {
            revokeAndDispose();
          } else {
            tearDownSubscription();
            startPolling(wasLive ? "reconnecting" : "polling");
            scheduleReconnect();
          }
        },
      });
      refreshController = controller;
      controller.start();
    } catch (err) {
      if (disposed) return;
      if (isRevokedAuthError(err)) {
        revokeAndDispose();
      } else {
        startPolling(wasLive ? "reconnecting" : "polling");
        scheduleReconnect();
      }
    }
  }

  void start();

  return () => {
    disposed = true;
    document.removeEventListener("visibilitychange", onVisibilityChange);
    stopPolling();
    if (reconnectTimer !== null) {
      window.clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
    tearDownSubscription();
  };
}
