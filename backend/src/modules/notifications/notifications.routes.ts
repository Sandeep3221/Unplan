import { Router } from "express";
import type { PrismaClient } from "../../generated/prisma/client.ts";
import type { RealtimeService } from "../../lib/realtime.ts";
import { createRateLimiter } from "../../middleware/rate-limit.ts";
import { requireActiveMember, requireOnboardedMember } from "../auth/member.ts";
import { createNotificationsController } from "./notifications.controller.ts";
import type { PushDeliveryService } from "./notifications.push.ts";

export function notificationsRouter(
  db: PrismaClient | undefined,
  authUrl?: string,
  realtime?: RealtimeService,
  pushService?: PushDeliveryService
) {
  const router = Router();
  const controller = createNotificationsController(db, realtime, pushService);
  const memberGuards = [...requireActiveMember(db, authUrl), requireOnboardedMember(db)];

  const mutationLimiter = createRateLimiter({
    windowMs: 60_000,
    max: 60,
    message: "Too many notification updates. Wait a moment and try again.",
  });

  router.get("/account/notifications", ...memberGuards, controller.listNotifications);
  router.get("/account/notifications/unread-count", ...memberGuards, controller.getUnreadCount);
  router.patch(
    "/account/notifications/read-all",
    ...memberGuards,
    mutationLimiter,
    controller.markAllRead
  );
  router.patch(
    "/account/notifications/:id/read",
    ...memberGuards,
    mutationLimiter,
    controller.markRead
  );
  router.delete(
    "/account/notifications/:id",
    ...memberGuards,
    mutationLimiter,
    controller.removeNotification
  );

  router.get("/account/notification-preferences", ...memberGuards, controller.getPreferences);
  router.patch(
    "/account/notification-preferences",
    ...memberGuards,
    mutationLimiter,
    controller.patchPreferences
  );

  router.get("/account/realtime/notifications", ...memberGuards, controller.getRealtime);

  router.post(
    "/account/push-subscriptions",
    ...memberGuards,
    mutationLimiter,
    controller.postPushSubscription
  );
  router.delete(
    "/account/push-subscriptions/:id",
    ...memberGuards,
    mutationLimiter,
    controller.removePushSubscription
  );

  return router;
}
