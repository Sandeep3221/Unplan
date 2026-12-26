import { randomUUID } from "node:crypto";
import { Prisma, type PrismaClient } from "../../generated/prisma/client.ts";
import { AppError } from "../../lib/http-error.ts";
import { processImage } from "../../lib/image.ts";
import { conversationAccessConditions, conversationAccessJoins, type RealtimeService } from "../../lib/realtime.ts";
import { buildMessageAttachmentKey, versionedImageUrl, type ObjectStorage } from "../../lib/storage.ts";
import {
  markConversationMessageNotificationsRead,
  recordNotificationEvent,
} from "../notifications/notifications.events.ts";
import { assertNoActiveRestriction } from "../moderation/restrictions.ts";
import {
  conversationAccessInclude,
  evaluateConversationAccess,
  hasBlockBetween,
  loadAuthorizedConversation,
  resolveTargetUser,
  type AccessEvaluation,
} from "./messaging.access.ts";
import type {
  ConversationsListQuery,
  DirectConversationInput,
  EditMessageInput,
  MarkReadInput,
  MessagesListQuery,
  PreferencesInput,
  SendMessageInput,
} from "./messaging.validation.ts";

const EDIT_WINDOW_MS = 15 * 60 * 1000;
const STAGED_ATTACHMENT_TTL_MS = 30 * 60 * 1000;
const MAX_ATTACHMENTS_PER_MESSAGE = 4;

const messageInclude = {
  sender: {
    select: { id: true, username: true, displayName: true, profileImageUrl: true },
  },
  attachments: {
    orderBy: { createdAt: "asc" as const },
    select: {
      id: true,
      mimeType: true,
      fileSize: true,
      width: true,
      height: true,
    },
  },
  replyToMessage: {
    select: {
      id: true,
      seq: true,
      content: true,
      deletedAt: true,
      moderatedAt: true,
      type: true,
      sender: { select: { username: true, displayName: true } },
    },
  },
} as const;

type MessageRow = Prisma.MessageGetPayload<{ include: typeof messageInclude }>;

function formatMessageDto(row: MessageRow) {
  const isModerated = Boolean(row.moderatedAt);
  const isDeleted = Boolean(row.deletedAt) || isModerated;
  const replyModerated = Boolean(row.replyToMessage?.moderatedAt);
  const replyDeleted = Boolean(row.replyToMessage?.deletedAt) || replyModerated;

  return {
    id: row.id,
    conversationId: row.conversationId,
    seq: row.seq,
    clientMutationId: row.clientMutationId,
    type: row.type,
    content: isDeleted ? null : row.content,
    sender: {
      username: row.sender.username,
      displayName: row.sender.displayName,
      profileImageUrl: row.sender.profileImageUrl,
    },
    isDeleted,
    isModerated,
    attachments: isDeleted
      ? []
      : row.attachments.map((att) => ({
          id: att.id,
          mimeType: att.mimeType,
          fileSize: att.fileSize,
          width: att.width,
          height: att.height,
          url: `/api/v1/messages/${row.id}/attachments/${att.id}`,
        })),
    replyTo: row.replyToMessage
      ? {
          id: row.replyToMessage.id,
          seq: row.replyToMessage.seq,
          type: row.replyToMessage.type,
          isDeleted: replyDeleted,
          content: replyDeleted ? null : row.replyToMessage.content,
          sender: row.replyToMessage.sender,
        }
      : null,
    createdAt: row.createdAt.toISOString(),
    editedAt: row.editedAt?.toISOString() ?? null,
    deletedAt: row.deletedAt?.toISOString() ?? null,
  };
}

function formatConversationMeta(
  evaluation: AccessEvaluation,
  userId: string
) {
  const c = evaluation.conversation;
  const myMember = c.members.find((m) => m.userId === userId);
  const otherDirect =
    c.type === "DIRECT" ? c.members.find((m) => m.userId !== userId) : undefined;

  let title = "Conversation";
  let subtitle: string | null = null;
  let avatarUrl: string | null = null;
  let contextHref: string | null = null;

  if (c.type === "DIRECT" && otherDirect) {
    title =
      otherDirect.user.displayName ||
      (otherDirect.user.username ? `@${otherDirect.user.username}` : "Member");
    subtitle = otherDirect.user.username ? `@${otherDirect.user.username}` : null;
    avatarUrl = otherDirect.user.profileImageUrl;
    contextHref = otherDirect.user.username ? `/users/${otherDirect.user.username}` : null;
  } else if (c.type === "EXPERIENCE" && c.experience) {
    title = c.experience.title || "Experience group chat";
    subtitle = "Experience group chat";
    avatarUrl = c.experience.coverImage
      ? versionedImageUrl(`/api/v1/experiences/${c.experience.id}/cover`, c.experience.coverImage.storageKey) + "&size=card"
      : null;
    contextHref = `/experiences/${c.experience.slug}`;
  } else if (c.type === "COMMUNITY" && c.community) {
    title = c.community.name;
    subtitle = "Community chat";
    avatarUrl = c.community.avatarStorageKey
      ? versionedImageUrl(`/api/v1/communities/${c.community.id}/avatar`, c.community.avatarStorageKey)
      : c.community.coverStorageKey
        ? versionedImageUrl(`/api/v1/communities/${c.community.id}/cover`, c.community.coverStorageKey) + "&size=card"
        : null;
    contextHref = `/communities/${c.community.slug}`;
  }

  return {
    id: c.id,
    type: c.type,
    title,
    subtitle,
    avatarUrl,
    contextHref,
    isPrivateContext:
      c.type === "EXPERIENCE"
        ? c.experience?.community?.visibility === "PRIVATE"
        : c.type === "COMMUNITY"
          ? c.community?.visibility === "PRIVATE"
          : false,
    directRequestStatus: c.directRequestStatus,
    isRequestRecipient:
      c.type === "DIRECT" &&
      c.directRequestStatus === "PENDING" &&
      c.createdById !== userId,
    canWrite: evaluation.canWrite,
    readOnlyReason: evaluation.readOnlyReason,
    lastMessageSeq: c.lastMessageSeq,
    myLastReadSeq: myMember?.lastReadSeq ?? 0,
    otherMemberLastReadSeq:
      c.type === "DIRECT" ? (otherDirect?.lastReadSeq ?? 0) : null,
    muted: myMember?.muted ?? false,
    archived: myMember?.archived ?? false,
    otherUser:
      c.type === "DIRECT" && otherDirect
        ? {
            id: otherDirect.user.id,
            username: otherDirect.user.username,
            displayName: otherDirect.user.displayName,
            profileImageUrl: otherDirect.user.profileImageUrl,
          }
        : null,
    lastActivityAt: c.lastActivityAt.toISOString(),
    createdAt: c.createdAt.toISOString(),
    updatedAt: c.updatedAt.toISOString(),
  };
}

export async function createOrOpenDirectConversation(
  db: PrismaClient,
  senderId: string,
  input: DirectConversationInput
) {
  await assertNoActiveRestriction(db, senderId, "MESSAGING_RESTRICTION", "start direct messages");
  const identifier = input.recipientId ?? input.recipientUsername ?? "";
  const target = await resolveTargetUser(db, identifier);

  if (target.id === senderId) {
    throw new AppError(400, "CANNOT_MESSAGE_SELF", "You cannot message yourself.");
  }

  if (await hasBlockBetween(db, senderId, target.id)) {
    throw new AppError(403, "USER_BLOCKED", "Messaging between these users is unavailable.");
  }

  const pairKey = [senderId, target.id].sort().join(":");

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const result = await db.$transaction(async (tx) => {
        const existing = await tx.conversation.findUnique({
          where: { directPairKey: pairKey },
          include: conversationAccessInclude(senderId),
        });

        if (existing) {
          if (existing.directRequestStatus === "DECLINED" && existing.createdById === senderId) {
            throw new AppError(
              403,
              "REQUEST_DECLINED",
              "Your previous message request was declined."
            );
          }

          let refreshed = existing;
          if (existing.directRequestStatus === "DECLINED" && existing.createdById !== senderId) {
            // Original recipient is choosing to re-open a conversation cleanly.
            const reopenNow = new Date();
            const intro = input.initialMessage?.trim() || null;
            const nextSeq = existing.lastMessageSeq + (intro ? 1 : 0);
            refreshed = await tx.conversation.update({
              where: { id: existing.id },
              data: {
                directRequestStatus: "PENDING",
                createdById: senderId,
                ...(intro ? { lastMessageSeq: nextSeq, lastActivityAt: reopenNow } : {}),
                updatedAt: reopenNow,
              },
              include: conversationAccessInclude(senderId),
            });
            if (intro) {
              await tx.message.create({
                data: {
                  conversationId: existing.id,
                  senderId,
                  seq: nextSeq,
                  clientMutationId: input.clientMutationId ?? randomUUID(),
                  type: "TEXT",
                  content: intro,
                },
              });
              await tx.conversationMember.updateMany({
                where: { conversationId: existing.id, userId: senderId },
                data: { lastReadSeq: nextSeq, lastReadAt: reopenNow, archived: false },
              });
              await recordNotificationEvent(tx, {
                eventType: "DIRECT_MESSAGE_REQUESTED",
                payload: {
                  actorId: senderId,
                  recipientId: target.id,
                  conversationId: existing.id,
                },
                dedupKey: `dm-req:${existing.id}:${reopenNow.getTime()}`,
              });
            }
          }

          await tx.conversationMember.updateMany({
            where: { conversationId: existing.id, userId: senderId, archived: true },
            data: { archived: false },
          });

          const evaluation = await evaluateConversationAccess(tx, refreshed, senderId);
          return formatConversationMeta(evaluation, senderId);
        }

        const now = new Date();
        const intro = input.initialMessage?.trim() || null;
        const conversation = await tx.conversation.create({
          data: {
            type: "DIRECT",
            directPairKey: pairKey,
            directRequestStatus: "PENDING",
            createdById: senderId,
            lastMessageSeq: intro ? 1 : 0,
            lastActivityAt: now,
            members: {
              create: [
                { userId: senderId, lastReadSeq: intro ? 1 : 0, lastReadAt: intro ? now : null },
                { userId: target.id, lastReadSeq: 0 },
              ],
            },
          },
        });

        if (intro) {
          const introMsg = await tx.message.create({
            data: {
              conversationId: conversation.id,
              senderId,
              seq: 1,
              clientMutationId: input.clientMutationId ?? randomUUID(),
              type: "TEXT",
              content: intro,
            },
          });
          await recordNotificationEvent(tx, {
            eventType: "DIRECT_MESSAGE_REQUESTED",
            payload: {
              actorId: senderId,
              recipientId: target.id,
              conversationId: conversation.id,
            },
            dedupKey: `dm-req:${introMsg.id}`,
          });
        }

        const loaded = await tx.conversation.findUniqueOrThrow({
          where: { id: conversation.id },
          include: conversationAccessInclude(senderId),
        });
        const evaluation = await evaluateConversationAccess(tx, loaded, senderId);
        return formatConversationMeta(evaluation, senderId);
      });

      return result;
    } catch (error) {
      if (
        attempt === 0 &&
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2002"
      ) {
        continue;
      }
      throw error;
    }
  }

  throw new AppError(409, "CONVERSATION_CONFLICT", "Could not initialize conversation. Retry.");
}

export async function ensureExperienceConversation(
  db: PrismaClient,
  experienceId: string,
  userId: string
) {
  const experience = await db.experience.findUnique({
    where: { id: experienceId },
    select: {
      id: true,
      hostId: true,
      status: true,
      moderationStatus: true,
      community: { select: { id: true, visibility: true, moderationStatus: true } },
    },
  });

  if (
    !experience ||
    experience.status === "DRAFT" ||
    experience.moderationStatus === "HIDDEN" ||
    experience.community?.moderationStatus === "HIDDEN"
  ) {
    throw new AppError(404, "EXPERIENCE_NOT_FOUND", "Experience not found.");
  }

  if (experience.hostId !== userId) {
    const participant = await db.experienceParticipant.findUnique({
      where: { experienceId_userId: { experienceId, userId } },
      select: { status: true },
    });
    if (!participant || participant.status !== "CONFIRMED") {
      throw new AppError(
        403,
        "CONVERSATION_ACCESS_DENIED",
        "Only confirmed participants and the host can access this group chat."
      );
    }
  }

  if (experience.community?.visibility === "PRIVATE") {
    const member = await db.communityMember.findUnique({
      where: { communityId_userId: { communityId: experience.community.id, userId } },
      select: { status: true },
    });
    if (!member || member.status !== "ACTIVE") {
      throw new AppError(
        403,
        "CONVERSATION_ACCESS_DENIED",
        "Active community membership is required for this private club experience chat."
      );
    }
  }

  const convo = await db.conversation.upsert({
    where: { experienceId },
    create: {
      type: "EXPERIENCE",
      experienceId,
      createdById: experience.hostId,
    },
    update: {},
    select: { id: true },
  });

  await db.conversationMember.upsert({
    where: { conversationId_userId: { conversationId: convo.id, userId } },
    create: { conversationId: convo.id, userId, lastReadSeq: 0 },
    update: { archived: false },
  });

  const evaluation = await loadAuthorizedConversation(db, convo.id, userId, true);
  return formatConversationMeta(evaluation, userId);
}

export async function ensureCommunityConversation(
  db: PrismaClient,
  communityId: string,
  userId: string
) {
  const community = await db.community.findUnique({
    where: { id: communityId },
    select: { id: true, ownerId: true, status: true, moderationStatus: true },
  });
  if (!community || community.moderationStatus === "HIDDEN") {
    throw new AppError(404, "COMMUNITY_NOT_FOUND", "Community not found.");
  }

  const member = await db.communityMember.findUnique({
    where: { communityId_userId: { communityId, userId } },
    select: { status: true },
  });
  if (!member || member.status !== "ACTIVE") {
    throw new AppError(
      403,
      "CONVERSATION_ACCESS_DENIED",
      "Only active community members can access this chat room."
    );
  }

  const existing = await db.conversation.findUnique({
    where: { communityId },
    select: { id: true },
  });
  if (!existing && community.status === "ARCHIVED") {
    throw new AppError(
      409,
      "COMMUNITY_ARCHIVED",
      "Archived communities cannot open new chat rooms."
    );
  }

  const convo =
    existing ??
    (await db.conversation.upsert({
      where: { communityId },
      create: {
        type: "COMMUNITY",
        communityId,
        createdById: community.ownerId,
      },
      update: {},
      select: { id: true },
    }));

  await db.conversationMember.upsert({
    where: { conversationId_userId: { conversationId: convo.id, userId } },
    create: { conversationId: convo.id, userId, lastReadSeq: 0 },
    update: { archived: false },
  });

  const evaluation = await loadAuthorizedConversation(db, convo.id, userId, true);
  return formatConversationMeta(evaluation, userId);
}

export async function getConversationDetail(
  db: PrismaClient,
  conversationId: string,
  userId: string
) {
  const evaluation = await loadAuthorizedConversation(db, conversationId, userId, true);
  return formatConversationMeta(evaluation, userId);
}

export async function respondToDirectRequest(
  db: PrismaClient,
  conversationId: string,
  userId: string,
  decision: "ACCEPTED" | "DECLINED"
) {
  if (decision === "ACCEPTED") {
    await assertNoActiveRestriction(db, userId, "MESSAGING_RESTRICTION", "accept message requests");
  }
  return db.$transaction(async (tx) => {
    const existing = await tx.conversation.findUnique({
      where: { id: conversationId },
      include: conversationAccessInclude(userId),
    });
    if (!existing || existing.type !== "DIRECT") {
      throw new AppError(404, "CONVERSATION_NOT_FOUND", "Direct conversation not found.");
    }
    if (!existing.members.some((m) => m.userId === userId)) {
      throw new AppError(403, "CONVERSATION_ACCESS_DENIED", "You do not have access to this conversation.");
    }
    if (existing.createdById === userId) {
      throw new AppError(403, "FORBIDDEN", "Only the recipient can accept or decline this request.");
    }

    const other = existing.members.find((m) => m.userId !== userId);
    if (other && (await hasBlockBetween(tx, userId, other.userId))) {
      throw new AppError(403, "USER_BLOCKED", "Action unavailable because one user has blocked the other.");
    }

    if (existing.directRequestStatus !== "PENDING") {
      throw new AppError(409, "INVALID_REQUEST_STATE", "This message request has already been decided.");
    }

    const now = new Date();
    const res = await tx.conversation.updateMany({
      where: { id: conversationId, directRequestStatus: "PENDING" },
      data: { directRequestStatus: decision, lastActivityAt: now },
    });
    if (res.count !== 1) {
      throw new AppError(409, "LIFECYCLE_CONFLICT", "Request state changed concurrently.");
    }

    const refreshed = await tx.conversation.findUniqueOrThrow({
      where: { id: conversationId },
      include: conversationAccessInclude(userId),
    });
    if (decision === "ACCEPTED") {
      await recordNotificationEvent(tx, {
        eventType: "DIRECT_MESSAGE_ACCEPTED",
        payload: {
          actorId: userId,
          recipientId: existing.createdById,
          conversationId,
        },
        dedupKey: `dm-acc:${conversationId}:${now.getTime()}`,
      });
    }
    const evaluation = await evaluateConversationAccess(tx, refreshed, userId, now);
    return formatConversationMeta(evaluation, userId);
  });
}

async function countPendingIncomingDirectRequests(
  db: PrismaClient,
  userId: string
): Promise<number> {
  const pendingRows = await db.conversationMember.findMany({
    where: {
      userId,
      archived: false,
      conversation: {
        type: "DIRECT",
        directRequestStatus: "PENDING",
        createdById: { not: userId },
      },
    },
    select: {
      conversation: {
        select: {
          members: { select: { userId: true } },
        },
      },
    },
  });
  if (pendingRows.length === 0) return 0;

  const blocks = await db.userBlock.findMany({
    where: { OR: [{ blockerId: userId }, { blockedId: userId }] },
    select: { blockerId: true, blockedId: true },
  });
  const blockedUserIds = new Set(
    blocks.map((b) => (b.blockerId === userId ? b.blockedId : b.blockerId))
  );
  return pendingRows.filter((row) => {
    const other = row.conversation.members.find((m) => m.userId !== userId);
    return !other || !blockedUserIds.has(other.userId);
  }).length;
}

async function resolveAccessibleMemberConversations(
  db: PrismaClient,
  userId: string,
  filter: ConversationsListQuery["filter"] = "all"
) {
  const conversationFilter: Prisma.ConversationWhereInput =
    filter === "requests"
      ? { type: "DIRECT", directRequestStatus: "PENDING" }
      : filter === "direct"
        ? { type: "DIRECT", directRequestStatus: { not: "DECLINED" } }
        : filter === "experiences"
          ? { type: "EXPERIENCE" }
          : filter === "communities"
            ? { type: "COMMUNITY" }
            : filter === "all"
              ? { OR: [{ type: { not: "DIRECT" } }, { directRequestStatus: { not: "DECLINED" } }] }
              : {};

  const memberships = await db.conversationMember.findMany({
    where: {
      userId,
      archived: filter === "archived",
      ...(Object.keys(conversationFilter).length > 0 ? { conversation: conversationFilter } : {}),
    },
    include: {
      conversation: {
        include: conversationAccessInclude(userId),
      },
    },
    orderBy: [{ conversation: { lastActivityAt: "desc" } }],
  });

  if (memberships.length === 0) return [];

  const experienceIds = memberships
    .map((m) => m.conversation.experienceId)
    .filter((id): id is string => Boolean(id));
  const privateClubIds = [
    ...new Set(
      memberships.flatMap((m) => {
        const ids: string[] = [];
        if (m.conversation.communityId) ids.push(m.conversation.communityId);
        if (m.conversation.experience?.community?.visibility === "PRIVATE") {
          ids.push(m.conversation.experience.community.id);
        }
        return ids;
      })
    ),
  ];

  const [blocks, participations, clubMemberships] = await Promise.all([
    db.userBlock.findMany({
      where: { OR: [{ blockerId: userId }, { blockedId: userId }] },
      select: { blockerId: true, blockedId: true },
    }),
    experienceIds.length
      ? db.experienceParticipant.findMany({
          where: { userId, experienceId: { in: experienceIds }, status: "CONFIRMED" },
          select: { experienceId: true },
        })
      : Promise.resolve([]),
    privateClubIds.length
      ? db.communityMember.findMany({
          where: { userId, communityId: { in: privateClubIds }, status: "ACTIVE" },
          select: { communityId: true },
        })
      : Promise.resolve([]),
  ]);

  const blockedUserIds = new Set(
    blocks.map((b) => (b.blockerId === userId ? b.blockedId : b.blockerId))
  );
  const confirmedExpIds = new Set(participations.map((p) => p.experienceId));
  const activeClubIds = new Set(clubMemberships.map((c) => c.communityId));
  const now = new Date();

  const valid: Array<{
    membership: (typeof memberships)[number];
    evaluation: AccessEvaluation;
  }> = [];

  for (const membership of memberships) {
    const c = membership.conversation;
    if (c.type === "DIRECT") {
      const other = c.members.find((m) => m.userId !== userId);
      if (other && blockedUserIds.has(other.userId)) continue;
      const canWrite = c.directRequestStatus === "ACCEPTED";
      valid.push({
        membership,
        evaluation: {
          conversation: c,
          canWrite,
          readOnlyReason:
            c.directRequestStatus === "DECLINED"
              ? "This message request was declined."
              : c.directRequestStatus === "PENDING"
                ? c.createdById === userId
                  ? "Waiting for recipient to accept your message request."
                  : "Accept this message request to reply."
                : null,
          otherDirectUserId: other?.userId ?? null,
        },
      });
    } else if (c.type === "EXPERIENCE" && c.experience) {
      const exp = c.experience;
      if (exp.status === "DRAFT" || exp.moderationStatus === "HIDDEN" || exp.community?.moderationStatus === "HIDDEN") {
        continue;
      }
      if (exp.hostId !== userId && !confirmedExpIds.has(exp.id)) continue;
      if (exp.community?.visibility === "PRIVATE" && !activeClubIds.has(exp.community.id)) {
        continue;
      }
      const readOnly =
        exp.status === "CANCELLED" ||
        Boolean(exp.endsAt && exp.endsAt.getTime() + 7 * 86_400_000 < now.getTime());
      valid.push({
        membership,
        evaluation: {
          conversation: c,
          canWrite: !readOnly,
          readOnlyReason:
            exp.status === "CANCELLED"
              ? "This experience was cancelled. Chat is read-only."
              : readOnly
                ? "Group chat closed 7 days after this experience ended."
                : null,
          otherDirectUserId: null,
        },
      });
    } else if (c.type === "COMMUNITY" && c.community) {
      const comm = c.community;
      if (comm.moderationStatus === "HIDDEN") continue;
      if (!activeClubIds.has(comm.id)) continue;
      const archived = comm.status === "ARCHIVED";
      valid.push({
        membership,
        evaluation: {
          conversation: c,
          canWrite: !archived,
          readOnlyReason: archived
            ? "This community is archived. Chat history is read-only."
            : null,
          otherDirectUserId: null,
        },
      });
    }
  }

  return valid;
}

export async function listMyConversations(
  db: PrismaClient,
  userId: string,
  query: ConversationsListQuery
) {
  const needsSeparatePendingCount =
    query.filter === "archived" ||
    query.filter === "experiences" ||
    query.filter === "communities";

  const [valid, separatePendingCount] = await Promise.all([
    resolveAccessibleMemberConversations(db, userId, query.filter),
    needsSeparatePendingCount
      ? countPendingIncomingDirectRequests(db, userId)
      : Promise.resolve(0),
  ]);

  const pendingRequestCount = needsSeparatePendingCount
    ? separatePendingCount
    : valid.filter(
        ({ evaluation }) =>
          evaluation.conversation.type === "DIRECT" &&
          evaluation.conversation.directRequestStatus === "PENDING" &&
          evaluation.conversation.createdById !== userId
      ).length;

  const filteredByTab = valid.filter(({ membership, evaluation }) => {
    const c = evaluation.conversation;
    if (query.filter === "archived") return membership.archived;
    if (membership.archived) return false;

    if (query.filter === "requests") {
      return c.type === "DIRECT" && c.directRequestStatus === "PENDING";
    }
    if (c.type === "DIRECT" && c.directRequestStatus === "DECLINED") {
      return false;
    }
    if (c.type === "DIRECT" && c.directRequestStatus === "PENDING" && c.createdById !== userId) {
      // Show incoming pending requests in "requests" (and also allow finding in "direct" if desired, keep clean in "requests" or "all")
      return query.filter === "all" || query.filter === "direct";
    }
    if (query.filter === "direct") return c.type === "DIRECT";
    if (query.filter === "experiences") return c.type === "EXPERIENCE";
    if (query.filter === "communities") return c.type === "COMMUNITY";
    return true;
  });

  const skip = (query.page - 1) * query.limit;
  // Text search still needs the latest preview from every accessible candidate.
  const candidates = query.q ? filteredByTab : filteredByTab.slice(skip, skip + query.limit);
  const conversationIds = candidates.map((entry) => entry.evaluation.conversation.id);
  const unreadMap = new Map<string, number>();
  const latestMsgMap = new Map<
    string,
    {
      id: string;
      seq: number;
      type: string;
      content: string | null;
      isDeleted: boolean;
      senderUsername: string | null;
      senderDisplayName: string | null;
      createdAt: string;
    }
  >();

  if (conversationIds.length > 0) {
    const [unreadRows, latestRows] = await Promise.all([
      db.$queryRaw<Array<{ conversationId: string; unreadCount: number }>>`
        SELECT m."conversationId" AS "conversationId", COUNT(*)::int AS "unreadCount"
        FROM "public"."Message" m
        JOIN "public"."ConversationMember" cm
          ON cm."conversationId" = m."conversationId" AND cm."userId" = ${userId}::uuid
        WHERE m."conversationId" = ANY(${conversationIds}::uuid[])
          AND m."senderId" <> ${userId}::uuid
          AND m."deletedAt" IS NULL
          AND m."moderatedAt" IS NULL
          AND m.seq > cm."lastReadSeq"
        GROUP BY m."conversationId"
      `,
      db.$queryRaw<
        Array<{
          conversationId: string;
          id: string;
          seq: number;
          type: string;
          content: string | null;
          deletedAt: Date | null;
          moderatedAt: Date | null;
          senderUsername: string | null;
          senderDisplayName: string | null;
          createdAt: Date;
        }>
      >`
        SELECT
          m."conversationId" AS "conversationId",
          m.id,
          m.seq,
          m.type::text AS type,
          m.content,
          m."deletedAt" AS "deletedAt",
          m."moderatedAt" AS "moderatedAt",
          u.username AS "senderUsername",
          u."displayName" AS "senderDisplayName",
          m."createdAt" AS "createdAt"
        FROM unnest(${conversationIds}::uuid[]) AS selected(id)
        JOIN LATERAL (
          SELECT "conversationId", id, seq, type, content, "deletedAt", "moderatedAt", "senderId", "createdAt"
          FROM "public"."Message"
          WHERE "conversationId" = selected.id
          ORDER BY seq DESC
          LIMIT 1
        ) m ON true
        JOIN "public"."User" u ON u.id = m."senderId"
      `,
    ]);

    for (const r of unreadRows) unreadMap.set(r.conversationId, r.unreadCount);
    for (const r of latestRows) {
      const deleted = Boolean(r.deletedAt || r.moderatedAt);
      latestMsgMap.set(r.conversationId, {
        id: r.id,
        seq: r.seq,
        type: r.type,
        content: deleted ? null : r.content,
        isDeleted: deleted,
        senderUsername: r.senderUsername,
        senderDisplayName: r.senderDisplayName,
        createdAt: r.createdAt.toISOString(),
      });
    }
  }

  let mapped = candidates.map(({ evaluation }) => {
    const meta = formatConversationMeta(evaluation, userId);
    return {
      ...meta,
      unreadCount: unreadMap.get(meta.id) ?? 0,
      latestMessage: latestMsgMap.get(meta.id) ?? null,
    };
  });

  if (query.q) {
    const needle = query.q.toLowerCase();
    mapped = mapped.filter(
      (item) =>
        item.title.toLowerCase().includes(needle) ||
        (item.subtitle?.toLowerCase().includes(needle) ?? false) ||
        (item.latestMessage?.content?.toLowerCase().includes(needle) ?? false)
    );
  }

  const total = query.q ? mapped.length : filteredByTab.length;
  const totalPages = Math.max(1, Math.ceil(total / query.limit));
  const paged = query.q ? mapped.slice(skip, skip + query.limit) : mapped;

  return {
    items: paged,
    pendingRequestCount,
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages,
      hasMore: query.page < totalPages,
    },
  };
}

export async function getUnreadCount(db: PrismaClient, userId: string) {
  const [counts] = await db.$queryRaw<Array<{
    unreadConversations: number;
    unreadMessages: number;
    pendingRequests: number;
  }>>`
    WITH accessible AS (
      SELECT DISTINCT c.id, c.type, c."directRequestStatus", c."createdById", cm."lastReadSeq", c."lastMessageSeq"
      ${Prisma.raw(conversationAccessJoins)}
      WHERE cm."userId" = ${userId}::uuid AND NOT cm.archived
        AND ${Prisma.raw(conversationAccessConditions)}
        AND (c.type <> 'DIRECT' OR c."directRequestStatus" IS DISTINCT FROM 'DECLINED')
    )
    SELECT
      COUNT(*) FILTER (WHERE unread.count > 0)::int AS "unreadConversations",
      COALESCE(SUM(unread.count), 0)::int AS "unreadMessages",
      COUNT(*) FILTER (
        WHERE accessible.type = 'DIRECT' AND accessible."directRequestStatus" = 'PENDING'
          AND accessible."createdById" <> ${userId}::uuid
      )::int AS "pendingRequests"
    FROM accessible
    CROSS JOIN LATERAL (
      SELECT COUNT(*) AS count
      FROM "public"."Message" m
      WHERE accessible."lastMessageSeq" > accessible."lastReadSeq"
        AND m."conversationId" = accessible.id AND m.seq > accessible."lastReadSeq"
        AND m."senderId" <> ${userId}::uuid AND m."deletedAt" IS NULL AND m."moderatedAt" IS NULL
    ) unread
  `;
  return counts;
}

export async function listMessages(
  db: PrismaClient,
  conversationId: string,
  userId: string,
  query: MessagesListQuery
) {
  const evaluation = await loadAuthorizedConversation(db, conversationId, userId, true);

  if (query.afterSeq !== undefined) {
    const since = query.changedSince;
    const rows = await db.message.findMany({
      where: since ? {
        conversationId,
        seq: { gte: Math.max(1, query.afterSeq - 249) },
        OR: [
          { seq: { gt: query.afterSeq } },
          { editedAt: { gte: since } },
          { deletedAt: { gte: since } },
          { moderatedAt: { gte: since } },
        ],
      } : { conversationId, seq: { gt: query.afterSeq } },
      include: messageInclude,
      orderBy: [{ seq: "asc" }],
      take: query.limit + (since ? 1 : 0),
    });
    return {
      conversation: formatConversationMeta(evaluation, userId),
      items: rows.slice(0, query.limit).map(formatMessageDto),
      hasMoreOlder: false,
      latestSeq: evaluation.conversation.lastMessageSeq,
      ...(since && { hasMoreChanges: rows.length > query.limit }),
    };
  }

  const rows = await db.message.findMany({
    where: {
      conversationId,
      ...(query.beforeSeq !== undefined ? { seq: { lt: query.beforeSeq } } : {}),
    },
    include: messageInclude,
    orderBy: [{ seq: "desc" }],
    take: query.limit + 1,
  });

  const hasMoreOlder = rows.length > query.limit;
  const sliced = hasMoreOlder ? rows.slice(0, query.limit) : rows;
  sliced.reverse();

  return {
    conversation: formatConversationMeta(evaluation, userId),
    items: sliced.map(formatMessageDto),
    hasMoreOlder,
    latestSeq: evaluation.conversation.lastMessageSeq,
  };
}

export async function cleanupExpiredStagedAttachments(
  db: PrismaClient,
  storage?: ObjectStorage,
  limit = 50
) {
  const expired = await db.messageAttachment.findMany({
    where: {
      messageId: null,
      expiresAt: { lt: new Date() },
    },
    select: { id: true, storageKey: true },
    take: limit,
  });
  if (expired.length === 0) return 0;

  if (storage) {
    for (const row of expired) {
      try {
        await storage.deleteObject(row.storageKey);
      } catch {
        // Best-effort orphan cleanup
      }
    }
  }

  await db.messageAttachment.deleteMany({
    where: { id: { in: expired.map((r) => r.id) }, messageId: null },
  });
  return expired.length;
}

export async function stageMessageAttachment(
  db: PrismaClient,
  conversationId: string,
  userId: string,
  fileBuffer: Buffer,
  storage: ObjectStorage | undefined
) {
  await assertNoActiveRestriction(db, userId, "MESSAGING_RESTRICTION", "upload message attachments");
  if (!storage) {
    throw new AppError(503, "STORAGE_UNAVAILABLE", "Image storage is temporarily unavailable.");
  }

  const evaluation = await loadAuthorizedConversation(db, conversationId, userId, true);
  if (!evaluation.canWrite) {
    throw new AppError(
      409,
      "CONVERSATION_READ_ONLY",
      evaluation.readOnlyReason ?? "Attachments cannot be sent in this conversation."
    );
  }

  // Opportunistic cleanup of expired unattached staged files.
  await cleanupExpiredStagedAttachments(db, storage, 20).catch(() => 0);

  const processed = await processImage(fileBuffer, {
    outputMaxSide: 1920,
    label: "Message attachment",
  });
  const attachmentId = randomUUID();
  const storageKey = buildMessageAttachmentKey(conversationId, attachmentId, processed.extension);
  const expiresAt = new Date(Date.now() + STAGED_ATTACHMENT_TTL_MS);

  await storage.putObject(storageKey, processed.buffer, processed.mimeType);

  try {
    const created = await db.messageAttachment.create({
      data: {
        id: attachmentId,
        conversationId,
        uploaderId: userId,
        storageKey,
        mimeType: processed.mimeType,
        fileSize: processed.fileSize,
        width: processed.width,
        height: processed.height,
        expiresAt,
      },
    });

    return {
      id: created.id,
      mimeType: created.mimeType,
      fileSize: created.fileSize,
      width: created.width,
      height: created.height,
      expiresAt: created.expiresAt?.toISOString() ?? null,
    };
  } catch (error) {
    try {
      await storage.deleteObject(storageKey);
    } catch {
      // Compensating cleanup on DB failure
    }
    throw error;
  }
}

export async function getConversationAttachment(
  db: PrismaClient,
  messageId: string,
  attachmentId: string,
  userId: string,
  storage: ObjectStorage | undefined
) {
  await assertNoActiveRestriction(db, userId, "MESSAGING_RESTRICTION", "upload message attachments");
  if (!storage) {
    throw new AppError(503, "STORAGE_UNAVAILABLE", "Image storage is temporarily unavailable.");
  }

  const attachment = await db.messageAttachment.findUnique({
    where: { id: attachmentId },
    select: {
      id: true,
      messageId: true,
      conversationId: true,
      storageKey: true,
      mimeType: true,
      message: { select: { deletedAt: true, moderatedAt: true } },
    },
  });

  if (
    !attachment ||
    attachment.messageId !== messageId ||
    attachment.message?.deletedAt ||
    attachment.message?.moderatedAt
  ) {
    throw new AppError(404, "ATTACHMENT_NOT_FOUND", "Attachment not found.");
  }

  await loadAuthorizedConversation(db, attachment.conversationId, userId, false);

  const obj = await storage.getObject(attachment.storageKey);
  if (!obj) {
    throw new AppError(404, "ATTACHMENT_NOT_FOUND", "Attachment not found.");
  }

  return {
    body: obj.body,
    mimeType: attachment.mimeType,
  };
}

export async function sendMessage(
  db: PrismaClient,
  conversationId: string,
  userId: string,
  input: SendMessageInput
) {
  await assertNoActiveRestriction(db, userId, "MESSAGING_RESTRICTION", "send messages");
  const cleanContent = input.content?.trim() || null;
  const uniqueAttachmentIds = input.attachmentIds ? [...new Set(input.attachmentIds)] : [];

  if (!cleanContent && uniqueAttachmentIds.length === 0) {
    throw new AppError(400, "EMPTY_MESSAGE", "Provide message text or an image attachment.");
  }
  if (uniqueAttachmentIds.length > MAX_ATTACHMENTS_PER_MESSAGE) {
    throw new AppError(
      400,
      "TOO_MANY_ATTACHMENTS",
      `At most ${MAX_ATTACHMENTS_PER_MESSAGE} images can be attached to a message.`
    );
  }

  return db.$transaction(async (tx) => {
    // Lock parent Conversation so seq allocation, idempotency, and permission checks serialize cleanly.
    await tx.$queryRaw`SELECT id FROM "public"."Conversation" WHERE id = ${conversationId}::uuid FOR UPDATE`;

    const existingConvo = await tx.conversation.findUnique({
      where: { id: conversationId },
      include: conversationAccessInclude(userId),
    });
    if (!existingConvo) {
      throw new AppError(404, "CONVERSATION_NOT_FOUND", "Conversation not found.");
    }

    const evaluation = await evaluateConversationAccess(tx, existingConvo, userId);

    // Check idempotency BEFORE rejecting pending/other post-commit states in case of network retry!
    const existingDuplicate = await tx.message.findUnique({
      where: {
        conversationId_senderId_clientMutationId: {
          conversationId,
          senderId: userId,
          clientMutationId: input.clientMutationId,
        },
      },
      include: messageInclude,
    });
    if (existingDuplicate) {
      return {
        message: formatMessageDto(existingDuplicate),
        duplicate: true,
      };
    }

    const allowSinglePendingIntro =
      existingConvo.type === "DIRECT" &&
      existingConvo.directRequestStatus === "PENDING" &&
      existingConvo.createdById === userId &&
      existingConvo.lastMessageSeq === 0 &&
      uniqueAttachmentIds.length === 0 &&
      Boolean(cleanContent && cleanContent.length <= 500);

    if (!evaluation.canWrite && !allowSinglePendingIntro) {
      throw new AppError(
        409,
        "CONVERSATION_READ_ONLY",
        evaluation.readOnlyReason ?? "You cannot send messages in this conversation right now."
      );
    }

    if (input.replyToMessageId) {
      const target = await tx.message.findUnique({
        where: { id: input.replyToMessageId },
        select: { id: true, conversationId: true },
      });
      if (!target || target.conversationId !== conversationId) {
        throw new AppError(
          400,
          "INVALID_REPLY_TARGET",
          "Replied message must belong to this conversation."
        );
      }
    }

    const now = new Date();
    if (uniqueAttachmentIds.length > 0) {
      const staged = await tx.messageAttachment.findMany({
        where: {
          id: { in: uniqueAttachmentIds },
          conversationId,
          uploaderId: userId,
          messageId: null,
          OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
        },
        select: { id: true },
      });
      if (staged.length !== uniqueAttachmentIds.length) {
        throw new AppError(
          400,
          "INVALID_ATTACHMENT",
          "One or more attachments are missing, expired, or belong to another conversation."
        );
      }
    }

    const nextSeq = existingConvo.lastMessageSeq + 1;
    const messageType = uniqueAttachmentIds.length > 0 && !cleanContent ? "IMAGE" : "TEXT";

    const created = await tx.message.create({
      data: {
        conversationId,
        senderId: userId,
        seq: nextSeq,
        clientMutationId: input.clientMutationId,
        type: messageType,
        content: cleanContent,
        replyToMessageId: input.replyToMessageId ?? null,
      },
    });

    if (uniqueAttachmentIds.length > 0) {
      await tx.messageAttachment.updateMany({
        where: { id: { in: uniqueAttachmentIds }, messageId: null },
        data: { messageId: created.id, expiresAt: null },
      });
    }

    await tx.conversation.update({
      where: { id: conversationId },
      data: { lastMessageSeq: nextSeq, lastActivityAt: now, updatedAt: now },
    });

    await tx.conversationMember.upsert({
      where: { conversationId_userId: { conversationId, userId } },
      create: { conversationId, userId, lastReadSeq: nextSeq, lastReadAt: now },
      update: {
        lastReadSeq: Math.max(
          existingConvo.members.find((m) => m.userId === userId)?.lastReadSeq ?? 0,
          nextSeq
        ),
        lastReadAt: now,
        archived: false,
      },
    });

    const full = await tx.message.findUniqueOrThrow({
      where: { id: created.id },
      include: messageInclude,
    });

    if (existingConvo.type === "DIRECT") {
      if (existingConvo.directRequestStatus === "PENDING") {
        const recipient = existingConvo.members.find((m) => m.userId !== userId);
        if (recipient) {
          await recordNotificationEvent(tx, {
            eventType: "DIRECT_MESSAGE_REQUESTED",
            payload: {
              actorId: userId,
              recipientId: recipient.userId,
              conversationId,
            },
            dedupKey: `dm-req:${created.id}`,
          });
        }
      } else if (existingConvo.directRequestStatus === "ACCEPTED") {
        await recordNotificationEvent(tx, {
          eventType: "NEW_DIRECT_MESSAGE",
          payload: { actorId: userId, conversationId, messageSeq: nextSeq },
          dedupKey: `msg:${created.id}`,
        });
      }
    } else if (existingConvo.type === "EXPERIENCE") {
      await recordNotificationEvent(tx, {
        eventType: "NEW_EXPERIENCE_MESSAGE",
        payload: { actorId: userId, conversationId, messageSeq: nextSeq },
        dedupKey: `msg:${created.id}`,
      });
    } else if (existingConvo.type === "COMMUNITY") {
      await recordNotificationEvent(tx, {
        eventType: "NEW_COMMUNITY_MESSAGE",
        payload: { actorId: userId, conversationId, messageSeq: nextSeq },
        dedupKey: `msg:${created.id}`,
      });
    }

    return {
      message: formatMessageDto(full),
      duplicate: false,
    };
  });
}

export async function editMessage(
  db: PrismaClient,
  conversationId: string,
  messageId: string,
  userId: string,
  input: EditMessageInput
) {
  await assertNoActiveRestriction(db, userId, "MESSAGING_RESTRICTION", "edit messages");
  return db.$transaction(async (tx) => {
    const evaluation = await loadAuthorizedConversation(tx, conversationId, userId, false);
    if (!evaluation.canWrite) {
      throw new AppError(
        409,
        "CONVERSATION_READ_ONLY",
        evaluation.readOnlyReason ?? "Messages cannot be edited in a read-only conversation."
      );
    }

    const existing = await tx.message.findUnique({
      where: { id: messageId },
      select: {
        id: true,
        conversationId: true,
        senderId: true,
        createdAt: true,
        deletedAt: true,
        moderatedAt: true,
      },
    });
    if (!existing || existing.conversationId !== conversationId) {
      throw new AppError(404, "MESSAGE_NOT_FOUND", "Message not found.");
    }
    if (existing.senderId !== userId) {
      throw new AppError(403, "FORBIDDEN", "You can only edit your own messages.");
    }
    if (existing.moderatedAt) {
      throw new AppError(403, "CONTENT_MODERATED", "Moderated messages cannot be edited.");
    }
    if (existing.deletedAt) {
      throw new AppError(409, "MESSAGE_DELETED", "Deleted messages cannot be edited.");
    }

    const now = new Date();
    if (now.getTime() - existing.createdAt.getTime() > EDIT_WINDOW_MS) {
      throw new AppError(
        409,
        "EDIT_WINDOW_EXPIRED",
        "Messages can only be edited within 15 minutes of sending."
      );
    }

    const updated = await tx.message.update({
      where: { id: messageId },
      data: { content: input.content, editedAt: now },
      include: messageInclude,
    });

    await tx.conversation.update({
      where: { id: conversationId },
      data: { updatedAt: now },
    });

    return formatMessageDto(updated);
  });
}

export async function deleteMessage(
  db: PrismaClient,
  conversationId: string,
  messageId: string,
  userId: string,
  storage?: ObjectStorage
) {
  const { formatted, storageKeys } = await db.$transaction(async (tx) => {
    const evaluation = await loadAuthorizedConversation(tx, conversationId, userId, false);
    if (!evaluation.canWrite) {
      throw new AppError(
        409,
        "CONVERSATION_READ_ONLY",
        evaluation.readOnlyReason ?? "Messages cannot be deleted in a read-only conversation."
      );
    }

    const existing = await tx.message.findUnique({
      where: { id: messageId },
      include: { attachments: { select: { id: true, storageKey: true } } },
    });
    if (!existing || existing.conversationId !== conversationId) {
      throw new AppError(404, "MESSAGE_NOT_FOUND", "Message not found.");
    }
    if (existing.senderId !== userId) {
      throw new AppError(403, "FORBIDDEN", "You can only delete your own messages.");
    }
    if (existing.moderatedAt) {
      throw new AppError(403, "CONTENT_MODERATED", "This message was already removed by moderation.");
    }
    if (existing.deletedAt) {
      throw new AppError(409, "MESSAGE_ALREADY_DELETED", "This message is already deleted.");
    }

    const now = new Date();
    const keys = existing.attachments.map((a) => a.storageKey);

    if (existing.attachments.length > 0) {
      await tx.messageAttachment.deleteMany({ where: { messageId } });
    }

    const updated = await tx.message.update({
      where: { id: messageId },
      data: { content: null, deletedAt: now },
      include: messageInclude,
    });

    await tx.conversation.update({
      where: { id: conversationId },
      data: { updatedAt: now },
    });

    return {
      formatted: formatMessageDto(updated),
      storageKeys: keys,
    };
  });

  if (storage && storageKeys.length > 0) {
    for (const key of storageKeys) {
      try {
        await storage.deleteObject(key);
      } catch {
        // Best-effort storage cleanup after soft-delete tombstone commit.
      }
    }
  }

  return formatted;
}

export async function markConversationRead(
  db: PrismaClient,
  conversationId: string,
  userId: string,
  input: MarkReadInput
) {
  return db.$transaction(async (tx) => {
    const evaluation = await loadAuthorizedConversation(tx, conversationId, userId, true);
    const cappedSeq = Math.min(input.lastReadSeq, evaluation.conversation.lastMessageSeq);

    const member = await tx.conversationMember.findUnique({
      where: { conversationId_userId: { conversationId, userId } },
      select: { lastReadSeq: true },
    });
    const currentSeq = member?.lastReadSeq ?? 0;
    const nextSeq = Math.max(currentSeq, cappedSeq);
    const now = new Date();

    await tx.conversationMember.upsert({
      where: { conversationId_userId: { conversationId, userId } },
      create: { conversationId, userId, lastReadSeq: nextSeq, lastReadAt: now },
      update: {
        lastReadSeq: nextSeq,
        ...(nextSeq > currentSeq ? { lastReadAt: now } : {}),
      },
    });

    if (nextSeq > currentSeq && evaluation.conversation.type === "DIRECT") {
      await tx.conversation.update({
        where: { id: conversationId },
        data: { updatedAt: now },
      });
    }

    if (nextSeq >= evaluation.conversation.lastMessageSeq) {
      await markConversationMessageNotificationsRead(tx, userId, conversationId, now);
    }

    return {
      conversationId,
      lastReadSeq: nextSeq,
      lastMessageSeq: evaluation.conversation.lastMessageSeq,
    };
  });
}

export async function updateConversationPreferences(
  db: PrismaClient,
  conversationId: string,
  userId: string,
  input: PreferencesInput
) {
  await loadAuthorizedConversation(db, conversationId, userId, true);

  const updated = await db.conversationMember.update({
    where: { conversationId_userId: { conversationId, userId } },
    data: {
      ...(input.muted !== undefined ? { muted: input.muted } : {}),
      ...(input.archived !== undefined ? { archived: input.archived } : {}),
    },
    select: { conversationId: true, muted: true, archived: true },
  });

  return updated;
}

export async function blockUser(db: PrismaClient, blockerId: string, targetIdentifier: string) {
  const target = await resolveTargetUser(db, targetIdentifier);
  if (target.id === blockerId) {
    throw new AppError(400, "CANNOT_BLOCK_SELF", "You cannot block yourself.");
  }

  const pairKey = [blockerId, target.id].sort().join(":");
  await db.$transaction([
    db.userBlock.upsert({
      where: { blockerId_blockedId: { blockerId, blockedId: target.id } },
      create: { blockerId, blockedId: target.id },
      update: {},
    }),
    db.conversation.updateMany({
      where: { directPairKey: pairKey },
      data: { updatedAt: new Date() },
    }),
  ]);

  return {
    blocked: true,
    user: {
      id: target.id,
      username: target.username,
      displayName: target.displayName,
      profileImageUrl: target.profileImageUrl,
    },
  };
}

export async function unblockUser(db: PrismaClient, blockerId: string, targetIdentifier: string) {
  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
    targetIdentifier.trim()
  );
  const target = await db.user.findUnique({
    where: isUuid
      ? { id: targetIdentifier.trim() }
      : { username: targetIdentifier.trim().toLowerCase() },
    select: { id: true },
  });
  if (!target) {
    throw new AppError(404, "USER_NOT_FOUND", "User not found.");
  }

  await db.userBlock.deleteMany({
    where: { blockerId, blockedId: target.id },
  });

  return { blocked: false, userId: target.id };
}

export async function listBlockedUsers(db: PrismaClient, blockerId: string) {
  const rows = await db.userBlock.findMany({
    where: { blockerId },
    orderBy: { createdAt: "desc" },
    select: {
      createdAt: true,
      blocked: {
        select: { id: true, username: true, displayName: true, profileImageUrl: true },
      },
    },
  });

  return rows.map((row) => ({
    blockedAt: row.createdAt.toISOString(),
    user: row.blocked,
  }));
}

export async function getConversationRealtimeDescriptor(
  db: PrismaClient,
  conversationId: string,
  userId: string,
  realtime?: RealtimeService
) {
  await loadAuthorizedConversation(db, conversationId, userId, false);
  if (!realtime) {
    return { enabled: false as const, url: null, sealedQuery: null };
  }
  const sealedQuery = await realtime.sealConversationSignal(conversationId, userId);
  return {
    enabled: true as const,
    url: realtime.url,
    sealedQuery,
  };
}

export async function getInboxRealtimeDescriptor(
  userId: string,
  realtime?: RealtimeService
) {
  if (!realtime) {
    return { enabled: false as const, url: null, sealedQuery: null };
  }
  const sealedQuery = await realtime.sealInboxSignal(userId);
  return {
    enabled: true as const,
    url: realtime.url,
    sealedQuery,
  };
}
