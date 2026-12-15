import { createContext, useContext, useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { getInboxRealtime } from "@/services/messaging";
import { getNotificationsRealtime } from "@/services/notifications";
import { subscribeMessagesUpdated, subscribeNotificationsUpdated, subscribeRealtimeSignal, type SyncStatus } from "@/lib/realtime/client";
import { memberKey, useMemberIdentity } from "./member-queries";

export const MemberRealtime = createContext({ inbox: "connecting", notifications: "connecting" } as Record<"inbox" | "notifications", SyncStatus>);

export function useRealtimeStatus(scope: "inbox" | "notifications") {
  return useContext(MemberRealtime)[scope];
}

export function useMemberRealtime(enabled: boolean) {
  const identity = useMemberIdentity();
  const client = useQueryClient();
  const [inbox, setInbox] = useState<SyncStatus>("connecting");
  const [notifications, setNotifications] = useState<SyncStatus>("connecting");

  useEffect(() => {
    if (!enabled) return;

    function reconcile(scope: "inbox" | "notifications") {
      return client.invalidateQueries({ queryKey: memberKey(identity, scope) }, { cancelRefetch: false, throwOnError: true });
    }

    const inboxSignal = () => reconcile("inbox");
    const notificationSignal = () => reconcile("notifications");
    const stopLocalMessages = subscribeMessagesUpdated(() => void inboxSignal().catch(() => {}));
    const stopLocalNotifications = subscribeNotificationsUpdated(() => void notificationSignal().catch(() => {}));
    const stopInbox = subscribeRealtimeSignal({
      fetchDescriptor: getInboxRealtime, onSignal: inboxSignal, onStatusChange: setInbox,
      onAccessRevoked: () => void client.resetQueries({ queryKey: memberKey(identity, "inbox") }),
      fallbackIntervalMs: 15_000,
    });
    const stopNotifications = subscribeRealtimeSignal({
      fetchDescriptor: getNotificationsRealtime, onSignal: notificationSignal, onStatusChange: setNotifications,
      onAccessRevoked: () => void client.resetQueries({ queryKey: memberKey(identity, "notifications") }),
      fallbackIntervalMs: 15_000,
    });
    return () => {
      stopLocalMessages();
      stopLocalNotifications();
      stopInbox();
      stopNotifications();
    };
  }, [client, enabled, identity]);

  return { inbox, notifications };
}
