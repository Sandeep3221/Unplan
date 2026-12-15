import {
  NotificationCategory,
  NotificationType,
  Prisma,
  type PrismaClient,
} from "../../generated/prisma/client.ts";
import { buildSafePushPayload, type PushDeliveryService } from "./notifications.push.ts";
import {
  notificationEventPayloadSchema,
  type NotificationEventPayload,
} from "./notifications.validation.ts";

const MAX_EVENT_ATTEMPTS = 5;
const LEASE_MS = 30_000;
const BASE_RETRY_MS = 15_000;
const MAX_RETRY_MS = 60 * 60 * 1000;

export interface SafeLogger {
  info(obj: Record<string, unknown>, msg: string): void;
  warn(obj: Record<string, unknown>, msg: string): void;
  error(obj: Record<string, unknown>, msg: string): void;
}

export function categoryForType(type: NotificationType): NotificationCategory {
  switch (type) {
    case "EXPERIENCE_CANCELLED":
    case "EXPERIENCE_UPDATED":
      return "EXPERIENCES";
    case "EXPERIENCE_REMINDER_24H":
    case "EXPERIENCE_REMINDER_1H":
      return "REMINDERS";
    case "PARTICIPATION_REQUESTED":
    case "PARTICIPATION_APPROVED":
    case "PARTICIPATION_REJECTED":
    case "PARTICIPATION_REMOVED":
    case "PARTICIPATION_WITHDRAWN":
      return "PARTICIPATION";
    case "COMMUNITY_JOIN_REQUESTED":
    case "COMMUNITY_JOIN_APPROVED":
    case "COMMUNITY_JOIN_REJECTED":
    case "COMMUNITY_MEMBER_REMOVED":
    case "COMMUNITY_ROLE_CHANGED":
    case "COMMUNITY_ANNOUNCEMENT":
    case "COMMUNITY_ARCHIVED":
      return "COMMUNITIES";
    case "POST_LIKED":
    case "POST_COMMENTED":
      return "SOCIAL";
    case "DIRECT_MESSAGE_REQUESTED":
    case "DIRECT_MESSAGE_ACCEPTED":
    case "NEW_DIRECT_MESSAGE":
    case "NEW_EXPERIENCE_MESSAGE":
    case "NEW_COMMUNITY_MESSAGE":
      return "MESSAGING";
    case "ACCOUNT_ESSENTIAL_NOTICE":
    case "ACCOUNT_RESTRICTED":
    case "ACCOUNT_REACTIVATED":
    case "CONTENT_MODERATED":
    case "APPEAL_UPDATED":
      return "ACCOUNT";
  }
}

interface PushTarget {
  recipientId: string;
  type: NotificationType;
  category: NotificationCategory;
  experienceSlug?: string | null;
  communitySlug?: string | null;
  conversationId?: string | null;
  isPrivateContext?: boolean;
}

interface MaterializeTarget {
  recipientId: string;
  actorId: string | null;
  experienceId?: string | null;
  communityId?: string | null;
  postId?: string | null;
  conversationId?: string | null;
  groupingKey?: string | null;
  groupingMode?: "DISTINCT_ACTORS" | "INCREMENT_COUNT" | "INCREMENT_MESSAGES";
  metadata: Record<string, unknown>;
  experienceSlug?: string | null;
  communitySlug?: string | null;
  isPrivateContext?: boolean;
}

async function resolveMaterializeTargets(
  tx: Prisma.TransactionClient,
  eventType: NotificationType,
  payload: NotificationEventPayload,
  now: Date
): Promise<MaterializeTarget[]> {
  const actorId = payload.actorId ?? null;

  switch (eventType) {
    case "EXPERIENCE_CANCELLED":
    case "EXPERIENCE_UPDATED":
    case "EXPERIENCE_REMINDER_24H":
    case "EXPERIENCE_REMINDER_1H": {
      if (!payload.experienceId) return [];
      const exp = await tx.experience.findUnique({
        where: { id: payload.experienceId },
        select: {
          id: true,
          slug: true,
          title: true,
          status: true,
          moderationStatus: true,
          startsAt: true,
          hostId: true,
          community: { select: { id: true, visibility: true, moderationStatus: true } },
          participants: {
            where: { status: "CONFIRMED" },
            select: { userId: true },
          },
        },
      });
      if (!exp || exp.status === "DRAFT") return [];
      if (exp.moderationStatus === "HIDDEN" || exp.community?.moderationStatus === "HIDDEN") {
        return [];
      }
      if (eventType === "EXPERIENCE_CANCELLED" && exp.status !== "CANCELLED") return [];
      if (eventType !== "EXPERIENCE_CANCELLED" && exp.status !== "PUBLISHED") return [];
      if (
        (eventType === "EXPERIENCE_REMINDER_24H" || eventType === "EXPERIENCE_REMINDER_1H") &&
        (!exp.startsAt || exp.startsAt.getTime() <= now.getTime())
      ) {
        return [];
      }

      const candidateIds = new Set(exp.participants.map((p) => p.userId));
      if (eventType === "EXPERIENCE_REMINDER_24H" || eventType === "EXPERIENCE_REMINDER_1H") {
        candidateIds.add(exp.hostId);
      }
      if (actorId) candidateIds.delete(actorId);

      const isPrivate = exp.community?.visibility === "PRIVATE";
      if (isPrivate && exp.community && candidateIds.size > 0) {
        const activeMembers = await tx.communityMember.findMany({
          where: {
            communityId: exp.community.id,
            status: "ACTIVE",
            userId: { in: [...candidateIds] },
          },
          select: { userId: true },
        });
        const activeSet = new Set(activeMembers.map((m) => m.userId));
        for (const id of [...candidateIds]) {
          if (!activeSet.has(id)) candidateIds.delete(id);
        }
      }

      return [...candidateIds].map((recipientId) => ({
        recipientId,
        actorId,
        experienceId: exp.id,
        communityId: exp.community?.id ?? null,
        experienceSlug: exp.slug,
        isPrivateContext: Boolean(isPrivate),
        metadata: {
          experienceTitle: exp.title ?? "Activity",
          ...(payload.changedFields ? { changedFields: payload.changedFields } : {}),
        },
      }));
    }

    case "PARTICIPATION_REQUESTED":
    case "PARTICIPATION_WITHDRAWN": {
      if (!payload.experienceId) return [];
      const exp = await tx.experience.findUnique({
        where: { id: payload.experienceId },
        select: {
          id: true,
          slug: true,
          title: true,
          hostId: true,
          status: true,
          community: { select: { id: true, visibility: true } },
        },
      });
      if (!exp || exp.status === "DRAFT" || exp.hostId === actorId) return [];
      return [
        {
          recipientId: exp.hostId,
          actorId,
          experienceId: exp.id,
          communityId: exp.community?.id ?? null,
          experienceSlug: exp.slug,
          isPrivateContext: exp.community?.visibility === "PRIVATE",
          metadata: { experienceTitle: exp.title ?? "Activity" },
        },
      ];
    }

    case "PARTICIPATION_APPROVED":
    case "PARTICIPATION_REJECTED":
    case "PARTICIPATION_REMOVED": {
      if (!payload.experienceId || !payload.recipientId) return [];
      const exp = await tx.experience.findUnique({
        where: { id: payload.experienceId },
        select: {
          id: true,
          slug: true,
          title: true,
          moderationStatus: true,
          community: { select: { id: true, visibility: true, moderationStatus: true } },
        },
      });
      if (!exp || exp.moderationStatus === "HIDDEN" || exp.community?.moderationStatus === "HIDDEN") {
        return [];
      }
      if (eventType === "PARTICIPATION_APPROVED" && exp.community?.visibility === "PRIVATE") {
        const clubMember = await tx.communityMember.findUnique({
          where: {
            communityId_userId: { communityId: exp.community.id, userId: payload.recipientId },
          },
          select: { status: true },
        });
        if (!clubMember || clubMember.status !== "ACTIVE") return [];
      }
      return [
        {
          recipientId: payload.recipientId,
          actorId,
          experienceId: exp.id,
          communityId: exp.community?.id ?? null,
          experienceSlug: exp.slug,
          isPrivateContext: exp.community?.visibility === "PRIVATE",
          metadata: { experienceTitle: exp.title ?? "Activity" },
        },
      ];
    }

    case "COMMUNITY_JOIN_REQUESTED": {
      if (!payload.communityId) return [];
      const comm = await tx.community.findUnique({
        where: { id: payload.communityId },
        select: {
          id: true,
          slug: true,
          name: true,
          visibility: true,
          status: true,
          moderationStatus: true,
          members: {
            where: { status: "ACTIVE", role: { in: ["OWNER", "MODERATOR"] } },
            select: { userId: true },
          },
        },
      });
      if (!comm || comm.status === "ARCHIVED" || comm.moderationStatus === "HIDDEN") return [];
      return comm.members
        .filter((m) => m.userId !== actorId)
        .map((m) => ({
          recipientId: m.userId,
          actorId,
          communityId: comm.id,
          communitySlug: comm.slug,
          isPrivateContext: comm.visibility === "PRIVATE",
          metadata: { communityName: comm.name },
        }));
    }

    case "COMMUNITY_JOIN_APPROVED":
    case "COMMUNITY_JOIN_REJECTED":
    case "COMMUNITY_MEMBER_REMOVED":
    case "COMMUNITY_ROLE_CHANGED": {
      if (!payload.communityId || !payload.recipientId) return [];
      const comm = await tx.community.findUnique({
        where: { id: payload.communityId },
        select: { id: true, slug: true, name: true, visibility: true },
      });
      if (!comm) return [];
      return [
        {
          recipientId: payload.recipientId,
          actorId,
          communityId: comm.id,
          communitySlug: comm.slug,
          isPrivateContext: comm.visibility === "PRIVATE",
          metadata: {
            communityName: comm.name,
            ...(payload.newRole ? { newRole: payload.newRole } : {}),
          },
        },
      ];
    }

    case "COMMUNITY_ANNOUNCEMENT":
    case "COMMUNITY_ARCHIVED": {
      if (!payload.communityId) return [];
      const comm = await tx.community.findUnique({
        where: { id: payload.communityId },
        select: {
          id: true,
          slug: true,
          name: true,
          visibility: true,
          moderationStatus: true,
          members: {
            where: { status: "ACTIVE" },
            select: { userId: true },
          },
        },
      });
      if (!comm || comm.moderationStatus === "HIDDEN") return [];
      return comm.members
        .filter((m) => m.userId !== actorId)
        .map((m) => ({
          recipientId: m.userId,
          actorId,
          communityId: comm.id,
          postId: payload.postId ?? null,
          communitySlug: comm.slug,
          isPrivateContext: comm.visibility === "PRIVATE",
          metadata: { communityName: comm.name },
        }));
    }

    case "POST_LIKED":
    case "POST_COMMENTED": {
      if (!payload.postId || !actorId) return [];
      const post = await tx.communityPost.findUnique({
        where: { id: payload.postId },
        select: {
          id: true,
          authorId: true,
          moderationStatus: true,
          community: {
            select: {
              id: true,
              slug: true,
              name: true,
              visibility: true,
              status: true,
              moderationStatus: true,
            },
          },
        },
      });
      if (
        !post ||
        post.moderationStatus === "HIDDEN" ||
        post.community.moderationStatus === "HIDDEN" ||
        post.authorId === actorId ||
        post.community.status === "ARCHIVED"
      ) {
        return [];
      }
      if (post.community.visibility === "PRIVATE") {
        const authorMembership = await tx.communityMember.findUnique({
          where: {
            communityId_userId: { communityId: post.community.id, userId: post.authorId },
          },
          select: { status: true },
        });
        if (!authorMembership || authorMembership.status !== "ACTIVE") return [];
      }
      return [
        {
          recipientId: post.authorId,
          actorId,
          communityId: post.community.id,
          postId: post.id,
          communitySlug: post.community.slug,
          isPrivateContext: post.community.visibility === "PRIVATE",
          groupingKey:
            eventType === "POST_LIKED" ? `post-like:${post.id}` : `post-comment:${post.id}`,
          groupingMode: eventType === "POST_LIKED" ? "DISTINCT_ACTORS" : "INCREMENT_COUNT",
          metadata: {
            communityName: post.community.name,
            actorCount: 1,
            recentActorIds: [actorId],
          },
        },
      ];
    }

    case "DIRECT_MESSAGE_REQUESTED":
    case "DIRECT_MESSAGE_ACCEPTED": {
      if (!payload.conversationId || !payload.recipientId) return [];
      const conv = await tx.conversation.findUnique({
        where: { id: payload.conversationId },
        select: {
          id: true,
          type: true,
          directRequestStatus: true,
          members: { select: { userId: true, muted: true } },
        },
      });
      if (!conv || conv.type !== "DIRECT") return [];
      const member = conv.members.find((m) => m.userId === payload.recipientId);
      if (!member || member.muted) return [];
      return [
        {
          recipientId: payload.recipientId,
          actorId,
          conversationId: conv.id,
          metadata: {},
        },
      ];
    }

    case "NEW_DIRECT_MESSAGE":
    case "NEW_EXPERIENCE_MESSAGE":
    case "NEW_COMMUNITY_MESSAGE": {
      if (!payload.conversationId || !actorId) return [];
      const conv = await tx.conversation.findUnique({
        where: { id: payload.conversationId },
        select: {
          id: true,
          type: true,
          directRequestStatus: true,
          members: { select: { userId: true, muted: true, lastReadSeq: true } },
          experience: {
            select: {
              id: true,
              slug: true,
              title: true,
              hostId: true,
              status: true,
              moderationStatus: true,
              community: { select: { id: true, visibility: true, moderationStatus: true } },
              participants: {
                where: { status: "CONFIRMED" },
                select: { userId: true },
              },
            },
          },
          community: {
            select: {
              id: true,
              slug: true,
              name: true,
              visibility: true,
              status: true,
              moderationStatus: true,
              members: {
                where: { status: "ACTIVE" },
                select: { userId: true },
              },
            },
          },
        },
      });
      if (!conv) return [];

      const memberState = new Map(conv.members.map((m) => [m.userId, m]));
      const msgSeq = payload.messageSeq ?? 0;
      let eligibleIds: string[] = [];
      let title = "Chat";
      let experienceId: string | null = null;
      let communityId: string | null = null;
      let experienceSlug: string | null = null;
      let communitySlug: string | null = null;
      let isPrivateContext = false;

      if (conv.type === "DIRECT") {
        if (conv.directRequestStatus !== "ACCEPTED") return [];
        eligibleIds = conv.members.map((m) => m.userId).filter((id) => id !== actorId);
      } else if (conv.type === "EXPERIENCE" && conv.experience) {
        if (
          conv.experience.status === "DRAFT" ||
          conv.experience.moderationStatus === "HIDDEN" ||
          conv.experience.community?.moderationStatus === "HIDDEN"
        ) {
          return [];
        }
        experienceId = conv.experience.id;
        experienceSlug = conv.experience.slug;
        title = conv.experience.title ?? "Experience chat";
        isPrivateContext = conv.experience.community?.visibility === "PRIVATE";
        const rawIds = new Set([
          conv.experience.hostId,
          ...conv.experience.participants.map((p) => p.userId),
        ]);
        rawIds.delete(actorId);
        if (isPrivateContext && conv.experience.community && rawIds.size > 0) {
          const activeClub = await tx.communityMember.findMany({
            where: {
              communityId: conv.experience.community.id,
              status: "ACTIVE",
              userId: { in: [...rawIds] },
            },
            select: { userId: true },
          });
          const activeSet = new Set(activeClub.map((m) => m.userId));
          eligibleIds = [...rawIds].filter((id) => activeSet.has(id));
        } else {
          eligibleIds = [...rawIds];
        }
      } else if (conv.type === "COMMUNITY" && conv.community) {
        if (conv.community.moderationStatus === "HIDDEN") return [];
        communityId = conv.community.id;
        communitySlug = conv.community.slug;
        title = conv.community.name;
        isPrivateContext = conv.community.visibility === "PRIVATE";
        eligibleIds = conv.community.members
          .map((m) => m.userId)
          .filter((id) => id !== actorId);
      }

      return eligibleIds
        .filter((recipientId) => {
          const state = memberState.get(recipientId);
          if (state?.muted) return false;
          if (state && msgSeq > 0 && state.lastReadSeq >= msgSeq) return false;
          return true;
        })
        .map((recipientId) => ({
          recipientId,
          actorId,
          experienceId,
          communityId,
          conversationId: conv.id,
          experienceSlug,
          communitySlug,
          isPrivateContext,
          groupingKey: `conv-msg:${conv.id}`,
          groupingMode: "INCREMENT_MESSAGES",
          metadata: {
            conversationTitle: title,
            messageCount: 1,
            actorCount: 1,
            recentActorIds: [actorId],
          },
        }));
    }

    case "ACCOUNT_ESSENTIAL_NOTICE":
    case "ACCOUNT_RESTRICTED":
    case "ACCOUNT_REACTIVATED":
    case "CONTENT_MODERATED":
    case "APPEAL_UPDATED": {
      if (!payload.recipientId) return [];
      return [
        {
          recipientId: payload.recipientId,
          actorId: null,
          experienceId: payload.experienceId ?? null,
          communityId: payload.communityId ?? null,
          metadata: {
            noticeKey: payload.noticeKey ?? "notice",
            ...(payload.restrictionType ? { restrictionType: payload.restrictionType } : {}),
            ...(payload.appealStatus ? { appealStatus: payload.appealStatus } : {}),
            ...(payload.targetType ? { targetType: payload.targetType } : {}),
          },
        },
      ];
    }
  }
}

function asMetaRecord(value: Prisma.JsonValue | null | undefined): Record<string, unknown> {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return { ...(value as Record<string, unknown>) };
  }
  return {};
}

async function materializeNotificationEvent(
  tx: Prisma.TransactionClient,
  event: {
    id: string;
    eventType: NotificationType;
    payload: Prisma.JsonValue;
    dedupKey: string;
  }
): Promise<PushTarget[]> {
  const parsedPayload = notificationEventPayloadSchema.safeParse(event.payload);
  if (!parsedPayload.success) {
    throw new Error("INVALID_EVENT_PAYLOAD");
  }

  const category = categoryForType(event.eventType);
  const now = new Date();

  if (event.eventType === "EXPERIENCE_REMINDER_24H" || event.eventType === "EXPERIENCE_REMINDER_1H") {
    const id = parsedPayload.data.experienceId;
    if (!id) return [];
    const reminder = await tx.scheduledReminder.findUnique({
      where: { dedupKey: event.dedupKey }, select: { status: true },
    });
    if (reminder?.status !== "SENT") return [];
  }

  const rawTargets = await resolveMaterializeTargets(
    tx,
    event.eventType,
    parsedPayload.data,
    now
  );
  if (rawTargets.length === 0) return [] as PushTarget[];

  const recipientIds = [...new Set(rawTargets.map((t) => t.recipientId))];
  const actorId = parsedPayload.data.actorId ?? null;

  const [users, prefs, blocks] = await Promise.all([
    tx.user.findMany({
      where: { id: { in: recipientIds }, status: "ACTIVE" },
      select: { id: true },
    }),
    tx.notificationPreference.findMany({
      where: { userId: { in: recipientIds }, category },
      select: { userId: true, inAppEnabled: true, pushEnabled: true },
    }),
    actorId
      ? tx.userBlock.findMany({
          where: {
            OR: [
              { blockerId: actorId, blockedId: { in: recipientIds } },
              { blockedId: actorId, blockerId: { in: recipientIds } },
            ],
          },
          select: { blockerId: true, blockedId: true },
        })
      : Promise.resolve([]),
  ]);

  const activeUserSet = new Set(users.map((u) => u.id));
  const prefMap = new Map(prefs.map((p) => [p.userId, p]));
  const blockedSet = new Set(
    blocks.map((b) => (b.blockerId === actorId ? b.blockedId : b.blockerId))
  );

  const eligiblePush: PushTarget[] = [];

  for (const target of rawTargets.sort((a, b) => a.recipientId.localeCompare(b.recipientId))) {
    if (!activeUserSet.has(target.recipientId)) continue;
    if (blockedSet.has(target.recipientId)) continue;

    const pref = prefMap.get(target.recipientId);
    const inAppEnabled = category === "ACCOUNT" ? true : (pref?.inAppEnabled ?? true);
    const pushEnabled = pref?.pushEnabled ?? true;
    const rowDedupKey = `${event.dedupKey}:${target.recipientId}`;

    if (inAppEnabled) {
      if (target.groupingKey) {
        // Serialize unread group changes by recipient across workers.
        await tx.$executeRaw `SELECT pg_advisory_xact_lock(hashtext(${target.recipientId}), 9107)`;
        const existingUnread = await tx.notification.findFirst({
          where: {
            recipientId: target.recipientId,
            groupingKey: target.groupingKey,
            readAt: null,
          },
          orderBy: [{ createdAt: "desc" }],
          select: { id: true, dedupKey: true, metadata: true },
        });

        if (existingUnread) {
          if (existingUnread.dedupKey !== rowDedupKey) {
            const prevMeta = asMetaRecord(existingUnread.metadata);
            const prevActors = Array.isArray(prevMeta.recentActorIds)
              ? prevMeta.recentActorIds.filter((v): v is string => typeof v === "string")
              : [];
            const mergedActors =
              target.actorId && !prevActors.includes(target.actorId)
                ? [...prevActors, target.actorId].slice(-10)
                : prevActors;

            const prevActorCount =
              typeof prevMeta.actorCount === "number" ? prevMeta.actorCount : 1;
            const prevMsgCount =
              typeof prevMeta.messageCount === "number" ? prevMeta.messageCount : 1;

            const nextActorCount =
              target.groupingMode === "DISTINCT_ACTORS"
                ? target.actorId && !prevActors.includes(target.actorId)
                  ? prevActorCount + 1
                  : prevActorCount
                : target.groupingMode === "INCREMENT_COUNT"
                  ? prevActorCount + 1
                  : mergedActors.length || 1;

            const nextMessageCount =
              target.groupingMode === "INCREMENT_MESSAGES"
                ? prevMsgCount + 1
                : undefined;

            await tx.notification.update({
              where: { id: existingUnread.id },
              data: {
                ...(target.actorId ? { actorId: target.actorId } : {}),
                metadata: {
                  ...prevMeta,
                  ...target.metadata,
                  recentActorIds: mergedActors,
                  actorCount: nextActorCount,
                  ...(nextMessageCount !== undefined ? { messageCount: nextMessageCount } : {}),
                } as Prisma.InputJsonValue,
                updatedAt: now,
              },
            });
          }
        } else {
          await tx.notification.upsert({
            where: { dedupKey: rowDedupKey },
            create: {
              recipientId: target.recipientId,
              actorId: target.actorId,
              category,
              type: event.eventType,
              experienceId: target.experienceId ?? null,
              communityId: target.communityId ?? null,
              postId: target.postId ?? null,
              conversationId: target.conversationId ?? null,
              groupingKey: target.groupingKey,
              dedupKey: rowDedupKey,
              metadata: target.metadata as Prisma.InputJsonValue,
            },
            update: {},
          });
        }
      } else {
        await tx.notification.upsert({
          where: { dedupKey: rowDedupKey },
          create: {
            recipientId: target.recipientId,
            actorId: target.actorId,
            category,
            type: event.eventType,
            experienceId: target.experienceId ?? null,
            communityId: target.communityId ?? null,
            postId: target.postId ?? null,
            conversationId: target.conversationId ?? null,
            groupingKey: null,
            dedupKey: rowDedupKey,
            metadata: target.metadata as Prisma.InputJsonValue,
          },
          update: {},
        });
      }
    }

    if (pushEnabled) {
      eligiblePush.push({
        recipientId: target.recipientId,
        type: event.eventType,
        category,
        experienceSlug: target.experienceSlug,
        communitySlug: target.communitySlug,
        conversationId: target.conversationId,
        isPrivateContext: target.isPrivateContext,
      });
    }
  }

  return eligiblePush;
}

async function deliverPush(db: PrismaClient, pushTargets: PushTarget[], pushService: PushDeliveryService, logger?: SafeLogger) {

  // External Web Push delivery happens strictly outside DB transactions.
  if (pushTargets.length === 0) return;
  const subs = await db.pushSubscription.findMany({
    where: { userId: { in: pushTargets.map((t) => t.recipientId) } },
    select: { id: true, userId: true, endpoint: true, p256dh: true, auth: true },
  });

  const subsByUser = new Map<string, typeof subs>();
  for (const sub of subs) {
    const list = subsByUser.get(sub.userId) ?? [];
    list.push(sub);
    subsByUser.set(sub.userId, list);
  }

  const expiredIds: string[] = [];
  for (const target of pushTargets) {
    const userSubs = subsByUser.get(target.recipientId);
    if (!userSubs || userSubs.length === 0) continue;

    const payload = buildSafePushPayload(target);
    for (const sub of userSubs) {
      const outcome = await pushService.send(sub, payload);
      if (outcome === "expired") {
        expiredIds.push(sub.id);
      }
    }
  }

  if (expiredIds.length > 0) {
    await db.pushSubscription.deleteMany({
      where: { id: { in: expiredIds } },
    });
    logger?.info({ expiredCount: expiredIds.length }, "Removed expired Web Push subscriptions");
  }
}

export async function processPendingNotificationEvents(
  db: PrismaClient,
  options: {
    batchSize?: number;
    pushService?: PushDeliveryService;
    logger?: SafeLogger;
    now?: Date;
  } = {}
): Promise<{ claimed: number; processed: number; failed: number }> {
  const batchSize = Math.max(1, Math.min(100, options.batchSize ?? 20));
  const now = options.now ?? new Date();
  const leaseUntil = new Date(now.getTime() + LEASE_MS);

  const claimed = await db.$transaction(async (tx) => {
    const dueRows = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT id
      FROM "public"."NotificationEvent"
      WHERE (status = 'PENDING' AND "nextAttemptAt" <= ${now})
         OR (status = 'PROCESSING' AND "leaseExpiresAt" < ${now})
      ORDER BY "createdAt" ASC
      LIMIT ${batchSize}
      FOR UPDATE SKIP LOCKED
    `;
    if (dueRows.length === 0) return [];

    const ids = dueRows.map((r) => r.id);
    await tx.notificationEvent.updateMany({
      where: { id: { in: ids } },
      data: {
        status: "PROCESSING",
        leaseExpiresAt: leaseUntil,
        attemptCount: { increment: 1 },
      },
    });

    return tx.notificationEvent.findMany({
      where: { id: { in: ids } },
      orderBy: [{ createdAt: "asc" }],
    });
  });

  if (claimed.length === 0) {
    return { claimed: 0, processed: 0, failed: 0 };
  }

  let processed = 0;
  let failed = 0;

  for (const event of claimed) {
    const ownedClaim = () => ({
      id: event.id, status: "PROCESSING" as const, attemptCount: event.attemptCount,
      AND: [{ leaseExpiresAt: leaseUntil }, { leaseExpiresAt: { gt: options.now ?? new Date() } }],
    });
    let pushTargets: PushTarget[] | null;
    try {
      pushTargets = await db.$transaction(async (tx) => {
        // Hold the claim lock until notification writes and completion commit together.
        const completed = await tx.notificationEvent.updateMany({
          where: ownedClaim(),
          data: { status: "PROCESSED", processedAt: new Date(), leaseExpiresAt: null, lastError: null },
        });
        if (!completed.count) return null;
        if (event.attemptCount > MAX_EVENT_ATTEMPTS) throw Error("Attempts exhausted");
        return materializeNotificationEvent(tx, event);
      });
    } catch {
      const exhausted = event.attemptCount >= MAX_EVENT_ATTEMPTS;
      const delayMs = Math.min(MAX_RETRY_MS, BASE_RETRY_MS * 2 ** (event.attemptCount - 1));
      const updated = await db.notificationEvent.updateMany({
        where: ownedClaim(),
        data: {
          status: exhausted ? "FAILED" : "PENDING",
          ...(!exhausted && { nextAttemptAt: new Date(Date.now() + delayMs) }),
          leaseExpiresAt: null, lastError: "Notification materialization failed",
        },
      });
      if (updated.count) {
        failed++;
        options.logger?.warn({ eventId: event.id, attemptCount: event.attemptCount, exhausted }, "Notification processing failed");
      }
      continue;
    }
    if (pushTargets === null) continue;
    processed++;
    if (options.pushService?.isConfigured) {
      try {
        await deliverPush(db, pushTargets, options.pushService, options.logger);
      } catch {
        options.logger?.warn({ eventId: event.id }, "Web Push delivery failed after notification commit");
      }
    }
  }

  return { claimed: claimed.length, processed, failed };
}

export async function processDueReminders(
  db: PrismaClient,
  options: {
    batchSize?: number;
    logger?: SafeLogger;
    now?: Date;
  } = {}
): Promise<{ claimed: number; enqueued: number; skipped: number }> {
  const batchSize = Math.max(1, Math.min(100, options.batchSize ?? 25));
  const now = options.now ?? new Date();
  const leaseUntil = new Date(now.getTime() + LEASE_MS);

  const claimed = await db.$transaction(async (tx) => {
    const dueRows = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT id
      FROM "public"."ScheduledReminder"
      WHERE (status = 'PENDING' AND "scheduledFor" <= ${now})
         OR (status = 'PROCESSING' AND "leaseExpiresAt" < ${now})
      ORDER BY "scheduledFor" ASC
      LIMIT ${batchSize}
      FOR UPDATE SKIP LOCKED
    `;
    if (dueRows.length === 0) return [];

    const ids = dueRows.map((r) => r.id);
    await tx.scheduledReminder.updateMany({
      where: { id: { in: ids } },
      data: {
        status: "PROCESSING",
        leaseExpiresAt: leaseUntil,
      },
    });

    return tx.scheduledReminder.findMany({
      where: { id: { in: ids } },
      orderBy: [{ scheduledFor: "asc" }],
    });
  });

  if (claimed.length === 0) {
    return { claimed: 0, enqueued: 0, skipped: 0 };
  }

  let enqueued = 0;
  let skipped = 0;

  for (const reminder of claimed) {
    const outcome = await db.$transaction(async (tx) => {
      // Match the lock order used by experience edits before checking the reminder claim.
      await tx.$queryRaw `SELECT id FROM "public"."Experience" WHERE id = ${reminder.experienceId}::uuid FOR UPDATE`;
      const currentTime = options.now ?? new Date();
      const exp = await tx.experience.findUnique({
        where: { id: reminder.experienceId },
        select: { id: true, status: true, startsAt: true },
      });
      const shouldSend = exp?.status === "PUBLISHED" && exp.startsAt && exp.startsAt > currentTime;
      const completed = await tx.scheduledReminder.updateMany({
        where: {
          id: reminder.id, status: "PROCESSING", dedupKey: reminder.dedupKey,
          AND: [{ leaseExpiresAt: leaseUntil }, { leaseExpiresAt: { gt: currentTime } }],
        },
        data: {
          status: shouldSend ? "SENT" : exp?.status === "CANCELLED" ? "CANCELLED" : "SKIPPED",
          leaseExpiresAt: null, processedAt: currentTime,
        },
      });
      if (!completed.count) return null;
      if (!shouldSend || !exp) return "skipped";
      await tx.notificationEvent.upsert({
        where: { dedupKey: reminder.dedupKey },
        create: {
          eventType: reminder.reminderType === "REMINDER_24H" ? "EXPERIENCE_REMINDER_24H" : "EXPERIENCE_REMINDER_1H",
          payload: { experienceId: exp.id },
          dedupKey: reminder.dedupKey, status: "PENDING", nextAttemptAt: currentTime,
        },
        update: {},
      });
      return "enqueued";
    });
    if (outcome === "enqueued") enqueued++;
    if (outcome === "skipped") skipped++;
  }

  if (enqueued > 0 || skipped > 0) {
    options.logger?.info({ enqueued, skipped }, "Processed due experience reminders");
  }

  return { claimed: claimed.length, enqueued, skipped };
}

export async function cleanupNotificationData(
  db: PrismaClient,
  retentionDays = 90,
  now = new Date()
) {
  const eventCutoff = new Date(now.getTime() - 14 * 24 * 60 * 60 * 1000);
  const reminderCutoff = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
  const readNotifCutoff = new Date(now.getTime() - retentionDays * 24 * 60 * 60 * 1000);

  const [, events, reminders, notifications] = await db.$transaction([
    db.report.updateMany({
      where: { evidenceExpiresAt: { lte: now }, evidenceSnapshot: { not: Prisma.DbNull } },
      data: { evidenceSnapshot: Prisma.DbNull },
    }),
    db.notificationEvent.deleteMany({
      where: { status: "PROCESSED", processedAt: { lt: eventCutoff } },
    }),
    db.scheduledReminder.deleteMany({
      where: {
        status: { in: ["SENT", "CANCELLED", "SKIPPED"] },
        updatedAt: { lt: reminderCutoff },
      },
    }),
    db.notification.deleteMany({
      where: {
        readAt: { not: null, lt: readNotifCutoff },
      },
    }),
  ]);

  return {
    deletedEvents: events.count,
    deletedReminders: reminders.count,
    deletedNotifications: notifications.count,
  };
}
