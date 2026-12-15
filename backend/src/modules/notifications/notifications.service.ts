import {
  NotificationCategory,
  Prisma,
  type PrismaClient,
} from "../../generated/prisma/client.ts";
import { AppError } from "../../lib/http-error.ts";
import type { RealtimeService } from "../../lib/realtime.ts";
import { validatePushEndpoint, type PushDeliveryService } from "./notifications.push.ts";
import {
  decodeNotificationCursor,
  encodeNotificationCursor,
  notificationCategoryValues,
  type MarkAllReadInput,
  type NotificationsListQuery,
  type PushSubscriptionInput,
  type UpdatePreferencesInput,
} from "./notifications.validation.ts";

const CATEGORY_LABELS: Record<
  NotificationCategory,
  { label: string; description: string; essential: boolean }
> = {
  EXPERIENCES: {
    label: "Experiences",
    description: "Schedule changes, venue updates, and cancellations for plans you joined.",
    essential: false,
  },
  PARTICIPATION: {
    label: "Participation",
    description: "Join requests, approvals, declines, and participant updates.",
    essential: false,
  },
  COMMUNITIES: {
    label: "Communities",
    description: "Club join requests, approvals, role updates, and announcements.",
    essential: false,
  },
  SOCIAL: {
    label: "Social interactions",
    description: "Likes and comments on your community posts.",
    essential: false,
  },
  MESSAGING: {
    label: "Messages",
    description: "Direct message requests and unread activity in your chats.",
    essential: false,
  },
  REMINDERS: {
    label: "Experience reminders",
    description: "24-hour and 1-hour reminders before upcoming experiences start.",
    essential: false,
  },
  ACCOUNT: {
    label: "Account & essential updates",
    description: "Important account and service notices that remain active in-app.",
    essential: true,
  },
};

function asMeta(value: Prisma.JsonValue | null | undefined): Record<string, unknown> {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return {};
}

function metaString(meta: Record<string, unknown>, key: string): string | null {
  const val = meta[key];
  return typeof val === "string" && val.trim() ? val.trim() : null;
}

function metaNumber(meta: Record<string, unknown>, key: string): number {
  const val = meta[key];
  return typeof val === "number" && Number.isFinite(val) ? val : 1;
}

function actorLabel(
  actor: { username: string | null; displayName: string | null } | null,
  masked: boolean
): string {
  if (masked || !actor) return "Someone";
  return actor.displayName || (actor.username ? `@${actor.username}` : "A member");
}

function pluralGroup(baseName: string, count: number): string {
  if (count <= 1) return baseName;
  const others = count - 1;
  return `${baseName} and ${others} ${others === 1 ? "other" : "others"}`;
}

export async function listMyNotifications(
  db: PrismaClient,
  userId: string,
  query: NotificationsListQuery
) {
  let cursorWhere: Prisma.NotificationWhereInput = {};
  if (query.beforeCursor) {
    const parsed = decodeNotificationCursor(query.beforeCursor);
    if (!parsed) {
      throw new AppError(400, "INVALID_CURSOR", "Invalid pagination cursor.");
    }
    cursorWhere = {
      OR: [
        { createdAt: { lt: parsed.createdAt } },
        { createdAt: parsed.createdAt, id: { lt: parsed.id } },
      ],
    };
  }

  const where: Prisma.NotificationWhereInput = {
    recipientId: userId,
    ...(query.filter === "unread" ? { readAt: null } : {}),
    ...(query.category ? { category: query.category } : {}),
    ...cursorWhere,
  };

  const rows = await db.notification.findMany({
    where,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: query.limit + 1,
    include: {
      actor: {
        select: { id: true, username: true, displayName: true, profileImageUrl: true },
      },
    },
  });

  const hasMore = rows.length > query.limit;
  const items = hasMore ? rows.slice(0, query.limit) : rows;
  const nextCursor =
    hasMore && items.length > 0
      ? encodeNotificationCursor(
          items[items.length - 1].createdAt,
          items[items.length - 1].id
        )
      : null;

  if (items.length === 0) {
    return { items: [], nextCursor: null, hasMore: false };
  }

  // Batch-load live resource permissions and blocks (zero N+1 queries).
  const expIds = [...new Set(items.map((i) => i.experienceId).filter((v): v is string => Boolean(v)))];
  const commIds = [...new Set(items.map((i) => i.communityId).filter((v): v is string => Boolean(v)))];
  const postIds = [...new Set(items.map((i) => i.postId).filter((v): v is string => Boolean(v)))];
  const convIds = [...new Set(items.map((i) => i.conversationId).filter((v): v is string => Boolean(v)))];
  const actorIds = [...new Set(items.map((i) => i.actorId).filter((v): v is string => Boolean(v)))];

  const [exps, comms, posts, convs, expParts, clubMembers, blocks] = await Promise.all([
    expIds.length
      ? db.experience.findMany({
          where: { id: { in: expIds } },
          select: {
            id: true,
            slug: true,
            title: true,
            status: true,
            moderationStatus: true,
            hostId: true,
            communityId: true,
            community: { select: { id: true, visibility: true, moderationStatus: true } },
          },
        })
      : Promise.resolve([]),
    commIds.length
      ? db.community.findMany({
          where: { id: { in: commIds } },
          select: { id: true, slug: true, name: true, visibility: true, status: true, moderationStatus: true },
        })
      : Promise.resolve([]),
    postIds.length
      ? db.communityPost.findMany({
          where: { id: { in: postIds } },
          select: { id: true, communityId: true, moderationStatus: true },
        })
      : Promise.resolve([]),
    convIds.length
      ? db.conversation.findMany({
          where: { id: { in: convIds } },
          select: {
            id: true,
            type: true,
            experienceId: true,
            communityId: true,
            members: { select: { userId: true } },
          },
        })
      : Promise.resolve([]),
    expIds.length
      ? db.experienceParticipant.findMany({
          where: { userId, experienceId: { in: expIds } },
          select: { experienceId: true, status: true },
        })
      : Promise.resolve([]),
    commIds.length
      ? db.communityMember.findMany({
          where: { userId, communityId: { in: commIds } },
          select: { communityId: true, status: true, role: true },
        })
      : Promise.resolve([]),
    actorIds.length
      ? db.userBlock.findMany({
          where: {
            OR: [
              { blockerId: userId, blockedId: { in: actorIds } },
              { blockedId: userId, blockerId: { in: actorIds } },
            ],
          },
          select: { blockerId: true, blockedId: true },
        })
      : Promise.resolve([]),
  ]);

  const expMap = new Map(exps.map((e) => [e.id, e]));
  const commMap = new Map(comms.map((c) => [c.id, c]));
  const postMap = new Map(posts.map((p) => [p.id, p]));
  const convMap = new Map(convs.map((c) => [c.id, c]));
  const partMap = new Map(expParts.map((p) => [p.experienceId, p]));
  const clubMemberMap = new Map(clubMembers.map((m) => [m.communityId, m]));
  const blockedActors = new Set(
    blocks.map((b) => (b.blockerId === userId ? b.blockedId : b.blockerId))
  );

  // Also fetch club memberships for experiences attached to private communities not already in commIds
  const extraExpCommIds = exps
    .map((e) => e.community?.id)
    .filter((id): id is string => Boolean(id && !clubMemberMap.has(id)));
  if (extraExpCommIds.length > 0) {
    const extraMembers = await db.communityMember.findMany({
      where: { userId, communityId: { in: [...new Set(extraExpCommIds)] } },
      select: { communityId: true, status: true, role: true },
    });
    for (const m of extraMembers) clubMemberMap.set(m.communityId, m);
  }

  const formatted = items.map((row) => {
    const meta = asMeta(row.metadata);
    const actorBlocked = Boolean(row.actorId && blockedActors.has(row.actorId));
    const exp = row.experienceId ? expMap.get(row.experienceId) : undefined;
    const comm = row.communityId ? commMap.get(row.communityId) : undefined;
    const post = row.postId ? postMap.get(row.postId) : undefined;
    const conv = row.conversationId ? convMap.get(row.conversationId) : undefined;

    const expClubMember = exp?.community ? clubMemberMap.get(exp.community.id) : undefined;
    const commMember = comm ? clubMemberMap.get(comm.id) : undefined;
    const expPart = exp ? partMap.get(exp.id) : undefined;

    const expAccessible = Boolean(
      exp &&
        exp.status !== "DRAFT" &&
        exp.moderationStatus === "VISIBLE" &&
        exp.community?.moderationStatus !== "HIDDEN" &&
        (exp.community?.visibility !== "PRIVATE" ||
          exp.hostId === userId ||
          expClubMember?.status === "ACTIVE")
    );
    const commAccessible = Boolean(
      comm &&
        comm.moderationStatus === "VISIBLE" &&
        (comm.visibility === "PUBLIC" || commMember?.status === "ACTIVE")
    );
    const convAccessible = Boolean(
      conv &&
        !actorBlocked &&
        (conv.type === "DIRECT"
          ? conv.members.some((m) => m.userId === userId)
          : conv.type === "EXPERIENCE"
            ? exp &&
              expAccessible &&
              (exp.hostId === userId || expPart?.status === "CONFIRMED")
            : comm && commMember?.status === "ACTIVE")
    );

    const safeActorName = actorLabel(row.actor, actorBlocked);
    const actorCount = metaNumber(meta, "actorCount");
    const msgCount = metaNumber(meta, "messageCount");

    const expTitle = expAccessible
      ? exp?.title || metaString(meta, "experienceTitle") || "your experience"
      : "an activity";
    const commName = commAccessible
      ? comm?.name || metaString(meta, "communityName") || "your club"
      : "a community";
    const convTitle = convAccessible
      ? metaString(meta, "conversationTitle") || "this chat"
      : "a conversation";

    let title = "Notification";
    let body = "You have a new update.";
    let targetHref: string | null = "/notifications";
    let isResourceAccessible = true;

    switch (row.type) {
      case "EXPERIENCE_CANCELLED":
        title = expAccessible ? `Cancelled: ${expTitle}` : "Activity cancelled";
        body = "The host cancelled this upcoming experience.";
        targetHref = expAccessible && exp ? `/experiences/${exp.slug}` : null;
        isResourceAccessible = expAccessible;
        break;
      case "EXPERIENCE_UPDATED":
        title = expAccessible ? `Updated: ${expTitle}` : "Activity updated";
        body = "Important schedule or location details were updated.";
        targetHref = expAccessible && exp ? `/experiences/${exp.slug}` : null;
        isResourceAccessible = expAccessible;
        break;
      case "EXPERIENCE_REMINDER_24H":
        title = expAccessible ? `Tomorrow: ${expTitle}` : "Upcoming activity";
        body = "Starts in 24 hours. Check details and meeting point.";
        targetHref = expAccessible && exp ? `/experiences/${exp.slug}` : "/home/my-activities";
        isResourceAccessible = expAccessible;
        break;
      case "EXPERIENCE_REMINDER_1H":
        title = expAccessible ? `Starting in 1 hour: ${expTitle}` : "Activity starting soon";
        body = "Your experience begins in 1 hour.";
        targetHref = expAccessible && exp ? `/experiences/${exp.slug}` : "/home/my-activities";
        isResourceAccessible = expAccessible;
        break;
      case "PARTICIPATION_REQUESTED":
        title = "New join request";
        body = expAccessible
          ? `${safeActorName} requested to join ${expTitle}.`
          : "Someone requested to join your experience.";
        targetHref = "/home/my-activities";
        isResourceAccessible = Boolean(exp);
        break;
      case "PARTICIPATION_APPROVED":
        title = "Spot confirmed";
        body = expAccessible
          ? `Your request for ${expTitle} was approved.`
          : "Your request to join an activity was approved.";
        targetHref = expAccessible && exp ? `/experiences/${exp.slug}` : "/home/my-activities";
        isResourceAccessible = expAccessible;
        break;
      case "PARTICIPATION_REJECTED":
        title = "Request declined";
        body = expAccessible
          ? `Your request for ${expTitle} was declined.`
          : "Your participation request was declined.";
        targetHref = "/home/my-activities";
        isResourceAccessible = Boolean(exp);
        break;
      case "PARTICIPATION_REMOVED":
        title = "Removed from experience";
        body = expAccessible
          ? `You were removed from ${expTitle}.`
          : "Your participation status changed.";
        targetHref = "/home/my-activities";
        isResourceAccessible = Boolean(exp);
        break;
      case "PARTICIPATION_WITHDRAWN":
        title = "Participant left";
        body = expAccessible
          ? `${safeActorName} left ${expTitle}.`
          : "A confirmed participant left your experience.";
        targetHref = "/home/my-activities";
        isResourceAccessible = Boolean(exp);
        break;
      case "COMMUNITY_JOIN_REQUESTED":
        title = "Club membership request";
        body = commAccessible
          ? `${safeActorName} requested to join ${commName}.`
          : "Someone requested to join your club.";
        targetHref = commAccessible && comm ? `/communities/${comm.slug}` : null;
        isResourceAccessible = commAccessible;
        break;
      case "COMMUNITY_JOIN_APPROVED":
        title = "Club request approved";
        body = commAccessible
          ? `You are now a member of ${commName}.`
          : "Your community membership request was approved.";
        targetHref = commAccessible && comm ? `/communities/${comm.slug}` : null;
        isResourceAccessible = commAccessible;
        break;
      case "COMMUNITY_JOIN_REJECTED":
        title = "Club request declined";
        body = "Your membership request was declined.";
        targetHref = null;
        isResourceAccessible = false;
        break;
      case "COMMUNITY_MEMBER_REMOVED":
        title = "Removed from club";
        body = comm?.visibility === "PUBLIC"
          ? `Your membership in ${comm.name} was removed.`
          : "Your membership in a private club was removed.";
        targetHref = comm?.visibility === "PUBLIC" ? `/communities/${comm.slug}` : null;
        isResourceAccessible = comm?.visibility === "PUBLIC";
        break;
      case "COMMUNITY_ROLE_CHANGED": {
        const newRole = metaString(meta, "newRole");
        title = "Club role updated";
        body = commAccessible
          ? `Your role in ${commName} is now ${newRole === "MODERATOR" ? "Moderator" : "Member"}.`
          : "Your role in a club changed.";
        targetHref = commAccessible && comm ? `/communities/${comm.slug}` : null;
        isResourceAccessible = commAccessible;
        break;
      }
      case "COMMUNITY_ANNOUNCEMENT":
        title = commAccessible ? `Announcement in ${commName}` : "Club announcement";
        body = commAccessible
          ? `${safeActorName} posted a new announcement.`
          : "An organizer posted an announcement.";
        targetHref = commAccessible && comm ? `/communities/${comm.slug}` : null;
        isResourceAccessible = commAccessible;
        break;
      case "COMMUNITY_ARCHIVED":
        title = commAccessible ? `${commName} archived` : "Club archived";
        body = "This club was archived. Existing history stays read-only.";
        targetHref = commAccessible && comm ? `/communities/${comm.slug}` : null;
        isResourceAccessible = commAccessible;
        break;
      case "POST_LIKED":
        title = `${pluralGroup(safeActorName, actorCount)} liked your post`;
        body = commAccessible ? `In ${commName}` : "In a community";
        targetHref = commAccessible && comm && post ? `/communities/${comm.slug}` : null;
        isResourceAccessible = Boolean(commAccessible && post);
        break;
      case "POST_COMMENTED":
        title = `${pluralGroup(safeActorName, actorCount)} commented on your post`;
        body = commAccessible ? `In ${commName}` : "In a community";
        targetHref = commAccessible && comm && post ? `/communities/${comm.slug}` : null;
        isResourceAccessible = Boolean(commAccessible && post);
        break;
      case "DIRECT_MESSAGE_REQUESTED":
        title = "New message request";
        body = convAccessible
          ? `${safeActorName} wants to message you.`
          : "A message request is unavailable.";
        targetHref = convAccessible && conv ? `/messages/${conv.id}` : null;
        isResourceAccessible = convAccessible;
        break;
      case "DIRECT_MESSAGE_ACCEPTED":
        title = "Message request accepted";
        body = convAccessible
          ? `${safeActorName} accepted your message request.`
          : "Conversation unavailable.";
        targetHref = convAccessible && conv ? `/messages/${conv.id}` : null;
        isResourceAccessible = convAccessible;
        break;
      case "NEW_DIRECT_MESSAGE":
        title = convAccessible ? `Message from ${safeActorName}` : "Conversation unavailable";
        body = convAccessible
          ? msgCount > 1
            ? `${msgCount} new messages`
            : "Sent you a new message."
          : "This conversation is no longer accessible.";
        targetHref = convAccessible && conv ? `/messages/${conv.id}` : null;
        isResourceAccessible = convAccessible;
        break;
      case "NEW_EXPERIENCE_MESSAGE":
      case "NEW_COMMUNITY_MESSAGE":
        title = convAccessible ? convTitle : "Chat unavailable";
        body = convAccessible
          ? msgCount > 1
            ? `${msgCount} new messages`
            : `${safeActorName} sent a new message.`
          : "You no longer have access to this chat.";
        targetHref = convAccessible && conv ? `/messages/${conv.id}` : null;
        isResourceAccessible = convAccessible;
        break;
      case "ACCOUNT_ESSENTIAL_NOTICE":
        title = "Welcome to Unplan";
        body = "Your profile is ready. Discover activities and clubs across North Bengal.";
        targetHref = "/home/discover";
        isResourceAccessible = true;
        break;
      case "ACCOUNT_RESTRICTED":
        title = "Account restriction notice";
        body = "A platform restriction was placed on your account. Review details and appeal options.";
        targetHref = "/safety";
        isResourceAccessible = true;
        break;
      case "ACCOUNT_REACTIVATED":
        title = "Account access updated";
        body = "Your account restriction or suspension has been lifted.";
        targetHref = "/safety";
        isResourceAccessible = true;
        break;
      case "CONTENT_MODERATED":
        title = "Content moderation notice";
        body = "Platform moderators reviewed and removed or hid content linked to your account.";
        targetHref = "/safety";
        isResourceAccessible = true;
        break;
      case "APPEAL_UPDATED":
        title = "Appeal status updated";
        body = "A staff reviewer updated your moderation appeal.";
        targetHref = "/safety";
        isResourceAccessible = true;
        break;
    }

    return {
      id: row.id,
      category: row.category,
      type: row.type,
      title,
      body,
      targetHref,
      isResourceAccessible,
      actor:
        row.actor && !actorBlocked
          ? {
              username: row.actor.username,
              displayName: row.actor.displayName,
              profileImageUrl: row.actor.profileImageUrl,
            }
          : null,
      actorCount,
      readAt: row.readAt?.toISOString() ?? null,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  });

  return {
    items: formatted,
    nextCursor,
    hasMore,
  };
}

export async function getUnreadNotificationCount(db: PrismaClient, userId: string) {
  const unreadCount = await db.notification.count({
    where: { recipientId: userId, readAt: null },
  });
  return { unreadCount };
}

export async function markNotificationRead(
  db: PrismaClient,
  userId: string,
  notificationId: string
) {
  const existing = await db.notification.findUnique({
    where: { id: notificationId },
    select: { id: true, recipientId: true, readAt: true },
  });
  if (!existing || existing.recipientId !== userId) {
    throw new AppError(404, "NOTIFICATION_NOT_FOUND", "Notification not found.");
  }

  const now = existing.readAt ?? new Date();
  if (!existing.readAt) {
    await db.notification.updateMany({
      where: { id: notificationId, recipientId: userId, readAt: null },
      data: { readAt: now },
    });
  }

  return { id: notificationId, readAt: now.toISOString() };
}

export async function markAllNotificationsRead(
  db: PrismaClient,
  userId: string,
  input: MarkAllReadInput
) {
  const now = new Date();
  const parsedBefore = input.before ? new Date(input.before) : now;
  const cutoff = parsedBefore.getTime() > now.getTime() ? now : parsedBefore;

  const result = await db.notification.updateMany({
    where: {
      recipientId: userId,
      readAt: null,
      createdAt: { lte: cutoff },
    },
    data: { readAt: now },
  });

  return { markedCount: result.count, cutoff: cutoff.toISOString() };
}

export async function deleteNotification(
  db: PrismaClient,
  userId: string,
  notificationId: string
) {
  const result = await db.notification.deleteMany({
    where: { id: notificationId, recipientId: userId },
  });
  if (result.count !== 1) {
    throw new AppError(404, "NOTIFICATION_NOT_FOUND", "Notification not found.");
  }
  return { deleted: true, id: notificationId };
}

export async function getNotificationPreferences(
  db: PrismaClient,
  userId: string,
  pushService?: PushDeliveryService
) {
  const [rows, subscriptions] = await Promise.all([
    db.notificationPreference.findMany({
      where: { userId },
      select: { category: true, inAppEnabled: true, pushEnabled: true },
    }),
    db.pushSubscription.findMany({
      where: { userId },
      orderBy: [{ createdAt: "desc" }],
      select: { id: true, deviceLabel: true, createdAt: true, updatedAt: true },
    }),
  ]);

  const map = new Map(rows.map((r) => [r.category, r]));

  return {
    pushConfigured: Boolean(pushService?.isConfigured),
    vapidPublicKey: pushService?.publicKey ?? null,
    categories: notificationCategoryValues.map((category) => {
      const meta = CATEGORY_LABELS[category];
      const saved = map.get(category);
      return {
        category,
        label: meta.label,
        description: meta.description,
        essential: meta.essential,
        inAppEnabled: meta.essential ? true : (saved?.inAppEnabled ?? true),
        pushEnabled: saved?.pushEnabled ?? true,
      };
    }),
    subscriptions: subscriptions.map((s) => ({
      id: s.id,
      deviceLabel: s.deviceLabel,
      createdAt: s.createdAt.toISOString(),
      updatedAt: s.updatedAt.toISOString(),
    })),
  };
}

export async function updateNotificationPreferences(
  db: PrismaClient,
  userId: string,
  input: UpdatePreferencesInput,
  pushService?: PushDeliveryService
) {
  await db.$transaction(async (tx) => {
    for (const item of input.preferences) {
      const essential = CATEGORY_LABELS[item.category].essential;
      const existing = await tx.notificationPreference.findUnique({
        where: { userId_category: { userId, category: item.category } },
        select: { inAppEnabled: true, pushEnabled: true },
      });

      const nextInApp = essential ? true : (item.inAppEnabled ?? existing?.inAppEnabled ?? true);
      const nextPush = item.pushEnabled ?? existing?.pushEnabled ?? true;

      await tx.notificationPreference.upsert({
        where: { userId_category: { userId, category: item.category } },
        create: {
          userId,
          category: item.category,
          inAppEnabled: nextInApp,
          pushEnabled: nextPush,
        },
        update: {
          inAppEnabled: nextInApp,
          pushEnabled: nextPush,
        },
      });
    }
  });

  return getNotificationPreferences(db, userId, pushService);
}

export async function registerPushSubscription(
  db: PrismaClient,
  userId: string,
  input: PushSubscriptionInput
) {
  const safeEndpoint = validatePushEndpoint(input.endpoint);

  const sub = await db.pushSubscription.upsert({
    where: { endpoint: safeEndpoint },
    create: {
      userId,
      endpoint: safeEndpoint,
      p256dh: input.keys.p256dh,
      auth: input.keys.auth,
      deviceLabel: input.deviceLabel ?? null,
    },
    update: {
      userId,
      p256dh: input.keys.p256dh,
      auth: input.keys.auth,
      deviceLabel: input.deviceLabel ?? null,
    },
    select: { id: true, deviceLabel: true, createdAt: true, updatedAt: true },
  });

  return {
    id: sub.id,
    deviceLabel: sub.deviceLabel,
    createdAt: sub.createdAt.toISOString(),
    updatedAt: sub.updatedAt.toISOString(),
  };
}

export async function deletePushSubscription(
  db: PrismaClient,
  userId: string,
  subscriptionId: string
) {
  const result = await db.pushSubscription.deleteMany({
    where: { id: subscriptionId, userId },
  });
  if (result.count !== 1) {
    throw new AppError(404, "PUSH_SUBSCRIPTION_NOT_FOUND", "Push subscription not found.");
  }
  return { deleted: true, id: subscriptionId };
}

export async function getNotificationsRealtimeDescriptor(
  userId: string,
  realtime?: RealtimeService
) {
  if (!realtime) {
    return { enabled: false as const, url: null, sealedQuery: null };
  }
  const sealedQuery = await realtime.sealNotificationSignal(userId);
  return {
    enabled: true as const,
    url: realtime.url,
    sealedQuery,
  };
}
