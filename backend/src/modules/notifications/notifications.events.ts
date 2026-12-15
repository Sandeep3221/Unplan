import type {
  NotificationType,
  Prisma,
  PrismaClient,
} from "../../generated/prisma/client.ts";
import {
  notificationEventPayloadSchema,
  type NotificationEventPayload,
} from "./notifications.validation.ts";

const REMINDER_24H_MS = 24 * 60 * 60 * 1000;
const REMINDER_1H_MS = 60 * 60 * 1000;

type DbExecutor = Prisma.TransactionClient | PrismaClient;

export async function recordNotificationEvent(
  db: DbExecutor,
  params: {
    eventType: NotificationType;
    payload: NotificationEventPayload;
    dedupKey: string;
  }
) {
  const validated = notificationEventPayloadSchema.parse(params.payload);

  await db.notificationEvent.upsert({
    where: { dedupKey: params.dedupKey },
    create: {
      eventType: params.eventType,
      payload: validated as Prisma.InputJsonValue,
      dedupKey: params.dedupKey,
      status: "PENDING",
      nextAttemptAt: new Date(),
    },
    update: {},
  });
}

export async function cancelExperienceReminders(db: DbExecutor, experienceId: string) {
  await db.scheduledReminder.updateMany({
    where: {
      experienceId,
      status: { in: ["PENDING", "PROCESSING"] },
    },
    data: {
      status: "CANCELLED",
      leaseExpiresAt: null,
    },
  });
}

export async function syncExperienceReminders(
  db: DbExecutor,
  params: {
    experienceId: string;
    status: "DRAFT" | "PUBLISHED" | "CANCELLED";
    startsAt: Date | null;
    now?: Date;
  }
) {
  const now = params.now ?? new Date();
  if (params.status !== "PUBLISHED" || !params.startsAt) {
    await cancelExperienceReminders(db, params.experienceId);
    return;
  }

  const targets = [
    {
      reminderType: "REMINDER_24H" as const,
      scheduledFor: new Date(params.startsAt.getTime() - REMINDER_24H_MS),
    },
    {
      reminderType: "REMINDER_1H" as const,
      scheduledFor: new Date(params.startsAt.getTime() - REMINDER_1H_MS),
    },
  ];

  for (const target of targets) {
    const existing = await db.scheduledReminder.findUnique({
      where: {
        experienceId_reminderType: {
          experienceId: params.experienceId,
          reminderType: target.reminderType,
        },
      },
      select: { id: true, scheduledFor: true, status: true },
    });

    if (target.scheduledFor.getTime() <= now.getTime()) {
      if (existing && (existing.status === "PENDING" || existing.status === "PROCESSING")) {
        await db.scheduledReminder.update({
          where: { id: existing.id },
          data: { status: "CANCELLED", leaseExpiresAt: null },
        });
      }
      continue;
    }

    const dedupKey = `rem:${params.experienceId}:${target.reminderType}:${target.scheduledFor.getTime()}`;

    if (!existing) {
      await db.scheduledReminder.create({
        data: {
          experienceId: params.experienceId,
          reminderType: target.reminderType,
          scheduledFor: target.scheduledFor,
          status: "PENDING",
          dedupKey,
        },
      });
      continue;
    }

    const sameTime = existing.scheduledFor.getTime() === target.scheduledFor.getTime();
    if (sameTime && existing.status === "SENT") {
      continue;
    }

    await db.scheduledReminder.update({
      where: { id: existing.id },
      data: {
        scheduledFor: target.scheduledFor,
        status: "PENDING",
        dedupKey,
        leaseExpiresAt: null,
        processedAt: null,
      },
    });
  }
}

export async function markConversationMessageNotificationsRead(
  db: DbExecutor,
  recipientId: string,
  conversationId: string,
  now = new Date()
) {
  await db.notification.updateMany({
    where: {
      recipientId,
      groupingKey: `conv-msg:${conversationId}`,
      readAt: null,
      type: {
        in: ["NEW_DIRECT_MESSAGE", "NEW_EXPERIENCE_MESSAGE", "NEW_COMMUNITY_MESSAGE"],
      },
    },
    data: { readAt: now },
  });
}
