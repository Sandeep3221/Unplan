import type { NextFunction, Request, Response } from "express";
import type { PrismaClient } from "../../generated/prisma/client.ts";
import { sendSuccess } from "../../lib/api-response.ts";
import { AppError } from "../../lib/http-error.ts";
import type { RealtimeService } from "../../lib/realtime.ts";
import type { PushDeliveryService } from "./notifications.push.ts";
import {
  deleteNotification,
  deletePushSubscription,
  getNotificationPreferences,
  getNotificationsRealtimeDescriptor,
  getUnreadNotificationCount,
  listMyNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  registerPushSubscription,
  updateNotificationPreferences,
} from "./notifications.service.ts";
import {
  markAllReadInput,
  notificationIdParam,
  notificationsListQuery,
  pushSubscriptionIdParam,
  pushSubscriptionInput,
  updatePreferencesInput,
} from "./notifications.validation.ts";

function dbRequired(db: PrismaClient | undefined): PrismaClient {
  if (!db) throw new AppError(503, "DATABASE_UNAVAILABLE", "Database connection unavailable.");
  return db;
}

function userIdRequired(res: Response): string {
  const userId = res.locals.userId as string | undefined;
  if (!userId) throw new AppError(401, "UNAUTHORIZED", "Authentication required.");
  return userId;
}

export function createNotificationsController(
  db?: PrismaClient,
  realtime?: RealtimeService,
  pushService?: PushDeliveryService
) {
  return {
    async listNotifications(req: Request, res: Response, next: NextFunction) {
      try {
        const query = notificationsListQuery.parse(req.query);
        const data = await listMyNotifications(dbRequired(db), userIdRequired(res), query);
        res.setHeader("Cache-Control", "private, no-store");
        sendSuccess(res, data);
      } catch (error) {
        next(error);
      }
    },

    async getUnreadCount(_req: Request, res: Response, next: NextFunction) {
      try {
        const data = await getUnreadNotificationCount(dbRequired(db), userIdRequired(res));
        res.setHeader("Cache-Control", "private, no-store");
        sendSuccess(res, data);
      } catch (error) {
        next(error);
      }
    },

    async markRead(req: Request, res: Response, next: NextFunction) {
      try {
        const { id } = notificationIdParam.parse(req.params);
        const data = await markNotificationRead(dbRequired(db), userIdRequired(res), id);
        res.setHeader("Cache-Control", "private, no-store");
        sendSuccess(res, data);
      } catch (error) {
        next(error);
      }
    },

    async markAllRead(req: Request, res: Response, next: NextFunction) {
      try {
        const input = markAllReadInput.parse(req.body ?? {});
        const data = await markAllNotificationsRead(dbRequired(db), userIdRequired(res), input);
        res.setHeader("Cache-Control", "private, no-store");
        sendSuccess(res, data);
      } catch (error) {
        next(error);
      }
    },

    async removeNotification(req: Request, res: Response, next: NextFunction) {
      try {
        const { id } = notificationIdParam.parse(req.params);
        const data = await deleteNotification(dbRequired(db), userIdRequired(res), id);
        res.setHeader("Cache-Control", "private, no-store");
        sendSuccess(res, data);
      } catch (error) {
        next(error);
      }
    },

    async getPreferences(_req: Request, res: Response, next: NextFunction) {
      try {
        const data = await getNotificationPreferences(
          dbRequired(db),
          userIdRequired(res),
          pushService
        );
        res.setHeader("Cache-Control", "private, no-store");
        sendSuccess(res, data);
      } catch (error) {
        next(error);
      }
    },

    async patchPreferences(req: Request, res: Response, next: NextFunction) {
      try {
        const input = updatePreferencesInput.parse(req.body ?? {});
        const data = await updateNotificationPreferences(
          dbRequired(db),
          userIdRequired(res),
          input,
          pushService
        );
        res.setHeader("Cache-Control", "private, no-store");
        sendSuccess(res, data);
      } catch (error) {
        next(error);
      }
    },

    async getRealtime(_req: Request, res: Response, next: NextFunction) {
      try {
        const data = await getNotificationsRealtimeDescriptor(userIdRequired(res), realtime);
        res.setHeader("Cache-Control", "private, no-store");
        sendSuccess(res, data);
      } catch (error) {
        next(error);
      }
    },

    async postPushSubscription(req: Request, res: Response, next: NextFunction) {
      try {
        const input = pushSubscriptionInput.parse(req.body ?? {});
        const data = await registerPushSubscription(dbRequired(db), userIdRequired(res), input);
        res.setHeader("Cache-Control", "private, no-store");
        res.status(201).json({ success: true, data });
      } catch (error) {
        next(error);
      }
    },

    async removePushSubscription(req: Request, res: Response, next: NextFunction) {
      try {
        const { id } = pushSubscriptionIdParam.parse(req.params);
        const data = await deletePushSubscription(dbRequired(db), userIdRequired(res), id);
        res.setHeader("Cache-Control", "private, no-store");
        sendSuccess(res, data);
      } catch (error) {
        next(error);
      }
    },
  };
}
