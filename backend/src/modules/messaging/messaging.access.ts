import type { Prisma, PrismaClient } from "../../generated/prisma/client.ts";
import { AppError } from "../../lib/http-error.ts";

export const EXPERIENCE_POST_END_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Group access is decided by participation or club membership, so only direct chats
 * need the other member. Loading every member of a large club chat is expensive.
 */
export function conversationAccessInclude(userId: string) {
  return {
    experience: {
      select: {
        id: true,
        slug: true,
        title: true,
        hostId: true,
        status: true,
        moderationStatus: true,
        startsAt: true,
        endsAt: true,
        coverImage: { select: { id: true, storageKey: true } },
        community: {
          select: { id: true, slug: true, name: true, visibility: true, status: true, moderationStatus: true },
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
        avatarStorageKey: true,
        coverStorageKey: true,
      },
    },
    members: {
      where: { OR: [{ userId }, { conversation: { type: "DIRECT" } }] },
      select: {
        userId: true,
        lastReadSeq: true,
        muted: true,
        archived: true,
        lastReadAt: true,
        user: {
          select: {
            id: true,
            username: true,
            displayName: true,
            profileImageUrl: true,
            status: true,
          },
        },
      },
    },
  } as const satisfies Prisma.ConversationInclude;
}

export type ConversationWithAccess = Prisma.ConversationGetPayload<{
  include: ReturnType<typeof conversationAccessInclude>;
}>;

export interface AccessEvaluation {
  conversation: ConversationWithAccess;
  canWrite: boolean;
  readOnlyReason: string | null;
  otherDirectUserId: string | null;
}

export async function resolveTargetUser(
  db: Prisma.TransactionClient | PrismaClient,
  idOrUsername: string
) {
  const normalized = idOrUsername.trim();
  const where = UUID_RE.test(normalized)
    ? { id: normalized }
    : { username: normalized.toLowerCase() };

  const user = await db.user.findUnique({
    where,
    select: {
      id: true,
      username: true,
      displayName: true,
      profileImageUrl: true,
      status: true,
      onboardingComplete: true,
    },
  });

  if (!user || user.status !== "ACTIVE" || !user.onboardingComplete) {
    throw new AppError(404, "USER_NOT_FOUND", "User not found.");
  }

  return user;
}

export async function hasBlockBetween(
  db: Prisma.TransactionClient | PrismaClient,
  userA: string,
  userB: string
): Promise<boolean> {
  const block = await db.userBlock.findFirst({
    where: {
      OR: [
        { blockerId: userA, blockedId: userB },
        { blockerId: userB, blockedId: userA },
      ],
    },
    select: { blockerId: true },
  });
  return Boolean(block);
}

export async function evaluateConversationAccess(
  db: Prisma.TransactionClient | PrismaClient,
  conversation: ConversationWithAccess,
  userId: string,
  now = new Date()
): Promise<AccessEvaluation> {
  if (conversation.type === "DIRECT") {
    const isMember = conversation.members.some((m) => m.userId === userId);
    if (!isMember) {
      throw new AppError(403, "CONVERSATION_ACCESS_DENIED", "You do not have access to this conversation.");
    }

    const otherMember = conversation.members.find((m) => m.userId !== userId);
    const otherUserId = otherMember?.userId ?? null;
    if (otherUserId) {
      const blocked = await hasBlockBetween(db, userId, otherUserId);
      if (blocked) {
        throw new AppError(403, "USER_BLOCKED", "Messaging between these users is unavailable.");
      }
    }

    if (otherMember && otherMember.user.status !== "ACTIVE") {
      return {
        conversation,
        canWrite: false,
        readOnlyReason: "This account is currently unavailable for messaging.",
        otherDirectUserId: otherUserId,
      };
    }

    if (conversation.directRequestStatus === "DECLINED") {
      return {
        conversation,
        canWrite: false,
        readOnlyReason: "This message request was declined.",
        otherDirectUserId: otherUserId,
      };
    }

    if (conversation.directRequestStatus === "PENDING") {
      return {
        conversation,
        canWrite: false,
        readOnlyReason:
          conversation.createdById === userId
            ? "Waiting for recipient to accept your message request."
            : "Accept this message request to reply.",
        otherDirectUserId: otherUserId,
      };
    }

    return {
      conversation,
      canWrite: true,
      readOnlyReason: null,
      otherDirectUserId: otherUserId,
    };
  }

  if (conversation.type === "EXPERIENCE") {
    const exp = conversation.experience;
    if (
      !exp ||
      exp.status === "DRAFT" ||
      exp.moderationStatus === "HIDDEN" ||
      exp.community?.moderationStatus === "HIDDEN"
    ) {
      throw new AppError(404, "CONVERSATION_NOT_FOUND", "Conversation not found.");
    }

    const isHost = exp.hostId === userId;
    if (!isHost) {
      const participant = await db.experienceParticipant.findUnique({
        where: { experienceId_userId: { experienceId: exp.id, userId } },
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

    if (exp.community?.visibility === "PRIVATE") {
      const clubMember = await db.communityMember.findUnique({
        where: { communityId_userId: { communityId: exp.community.id, userId } },
        select: { status: true },
      });
      if (!clubMember || clubMember.status !== "ACTIVE") {
        throw new AppError(
          403,
          "CONVERSATION_ACCESS_DENIED",
          "Active community membership is required for this private club experience chat."
        );
      }
    }

    if (exp.status === "CANCELLED") {
      return {
        conversation,
        canWrite: false,
        readOnlyReason: "This experience was cancelled. Chat is read-only.",
        otherDirectUserId: null,
      };
    }

    if (
      exp.endsAt &&
      exp.endsAt.getTime() + EXPERIENCE_POST_END_WINDOW_MS < now.getTime()
    ) {
      return {
        conversation,
        canWrite: false,
        readOnlyReason: "Group chat closed 7 days after this experience ended.",
        otherDirectUserId: null,
      };
    }

    return {
      conversation,
      canWrite: true,
      readOnlyReason: null,
      otherDirectUserId: null,
    };
  }

  // COMMUNITY conversation
  const comm = conversation.community;
  if (!comm || comm.moderationStatus === "HIDDEN") {
    throw new AppError(404, "CONVERSATION_NOT_FOUND", "Conversation not found.");
  }

  const member = await db.communityMember.findUnique({
    where: { communityId_userId: { communityId: comm.id, userId } },
    select: { status: true },
  });
  if (!member || member.status !== "ACTIVE") {
    throw new AppError(
      403,
      "CONVERSATION_ACCESS_DENIED",
      "Only active community members can access this chat room."
    );
  }

  if (comm.status === "ARCHIVED") {
    return {
      conversation,
      canWrite: false,
      readOnlyReason: "This community is archived. Chat history is read-only.",
      otherDirectUserId: null,
    };
  }

  return {
    conversation,
    canWrite: true,
    readOnlyReason: null,
    otherDirectUserId: null,
  };
}

export async function loadAuthorizedConversation(
  db: Prisma.TransactionClient | PrismaClient,
  conversationId: string,
  userId: string,
  ensureMembershipRow = false
): Promise<AccessEvaluation> {
  const row = await db.conversation.findUnique({
    where: { id: conversationId },
    include: conversationAccessInclude(userId),
  });
  if (!row) {
    throw new AppError(404, "CONVERSATION_NOT_FOUND", "Conversation not found.");
  }

  const evaluation = await evaluateConversationAccess(db, row, userId);

  if (
    ensureMembershipRow &&
    evaluation.conversation.type !== "DIRECT" &&
    !evaluation.conversation.members.some((m) => m.userId === userId)
  ) {
    await db.conversationMember.upsert({
      where: { conversationId_userId: { conversationId, userId } },
      create: { conversationId, userId, lastReadSeq: 0 },
      update: {},
    });
  }

  return evaluation;
}
