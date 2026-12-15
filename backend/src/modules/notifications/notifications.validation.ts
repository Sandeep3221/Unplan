import { z } from "zod";
import { NotificationCategory, NotificationType } from "../../generated/prisma/client.ts";

export const notificationCategoryValues = [
  "EXPERIENCES",
  "PARTICIPATION",
  "COMMUNITIES",
  "SOCIAL",
  "MESSAGING",
  "REMINDERS",
  "ACCOUNT",
] as const satisfies readonly NotificationCategory[];

export const notificationTypeValues = [
  "EXPERIENCE_CANCELLED",
  "EXPERIENCE_UPDATED",
  "EXPERIENCE_REMINDER_24H",
  "EXPERIENCE_REMINDER_1H",
  "PARTICIPATION_REQUESTED",
  "PARTICIPATION_APPROVED",
  "PARTICIPATION_REJECTED",
  "PARTICIPATION_REMOVED",
  "PARTICIPATION_WITHDRAWN",
  "COMMUNITY_JOIN_REQUESTED",
  "COMMUNITY_JOIN_APPROVED",
  "COMMUNITY_JOIN_REJECTED",
  "COMMUNITY_MEMBER_REMOVED",
  "COMMUNITY_ROLE_CHANGED",
  "COMMUNITY_ANNOUNCEMENT",
  "COMMUNITY_ARCHIVED",
  "POST_LIKED",
  "POST_COMMENTED",
  "DIRECT_MESSAGE_REQUESTED",
  "DIRECT_MESSAGE_ACCEPTED",
  "NEW_DIRECT_MESSAGE",
  "NEW_EXPERIENCE_MESSAGE",
  "NEW_COMMUNITY_MESSAGE",
  "ACCOUNT_ESSENTIAL_NOTICE",
] as const satisfies readonly NotificationType[];

export const notificationIdParam = z.object({
  id: z.uuid(),
});

export const pushSubscriptionIdParam = z.object({
  id: z.uuid(),
});

export const notificationsListQuery = z.object({
  filter: z.enum(["all", "unread"]).default("all"),
  category: z.enum(notificationCategoryValues).optional(),
  beforeCursor: z.string().trim().min(1).max(200).optional(),
  limit: z.coerce.number().int().min(1).max(30).default(20),
});

export const markAllReadInput = z.strictObject({
  before: z.iso.datetime({ offset: true }).optional(),
});

export const updatePreferencesInput = z.strictObject({
  preferences: z
    .array(
      z.strictObject({
        category: z.enum(notificationCategoryValues),
        inAppEnabled: z.boolean().optional(),
        pushEnabled: z.boolean().optional(),
      })
    )
    .min(1)
    .max(notificationCategoryValues.length),
});

export const pushSubscriptionInput = z.strictObject({
  endpoint: z.string().trim().min(10).max(2048),
  keys: z.strictObject({
    p256dh: z.string().trim().min(16).max(512),
    auth: z.string().trim().min(8).max(256),
  }),
  deviceLabel: z.preprocess(
    (v) => (typeof v === "string" && v.trim() === "" ? null : v),
    z.string().trim().max(80).nullable().optional()
  ),
});

export const notificationEventPayloadSchema = z.strictObject({
  actorId: z.uuid().nullable().optional(),
  recipientId: z.uuid().optional(),
  experienceId: z.uuid().optional(),
  communityId: z.uuid().optional(),
  postId: z.uuid().optional(),
  conversationId: z.uuid().optional(),
  messageSeq: z.number().int().min(1).optional(),
  changedFields: z.array(z.string().trim().min(1).max(40)).max(10).optional(),
  newRole: z.enum(["OWNER", "MODERATOR", "MEMBER"]).optional(),
  noticeKey: z.string().trim().min(1).max(80).optional(),
});

export type NotificationsListQuery = z.infer<typeof notificationsListQuery>;
export type MarkAllReadInput = z.infer<typeof markAllReadInput>;
export type UpdatePreferencesInput = z.infer<typeof updatePreferencesInput>;
export type PushSubscriptionInput = z.infer<typeof pushSubscriptionInput>;
export type NotificationEventPayload = z.infer<typeof notificationEventPayloadSchema>;

export function encodeNotificationCursor(createdAt: Date, id: string): string {
  return Buffer.from(`${createdAt.toISOString()}|${id}`, "utf8").toString("base64url");
}

export function decodeNotificationCursor(cursor: string): { createdAt: Date; id: string } | null {
  try {
    const decoded = Buffer.from(cursor, "base64url").toString("utf8");
    const sep = decoded.indexOf("|");
    if (sep <= 0) return null;
    const iso = decoded.slice(0, sep);
    const id = decoded.slice(sep + 1);
    if (!z.uuid().safeParse(id).success) return null;
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return null;
    return { createdAt: date, id };
  } catch {
    return null;
  }
}
