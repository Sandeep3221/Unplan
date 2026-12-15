import type {
  ModerationActionType,
  Prisma,
  ReportTargetType,
  RestrictionType,
  Role,
} from "../../generated/prisma/client.ts";
import { AppError } from "../../lib/http-error.ts";
import { assertCanActOnUser, checkStaffActor, lockPlatformAccounts, protectLastSuperAdmin, hasPlatformPermission, recordAdminAuditLog } from "../auth/admin.ts";
import {
  cancelExperienceReminders,
  recordNotificationEvent,
  syncExperienceReminders,
} from "../notifications/notifications.events.ts";

export interface StaffActor {
  id: string;
  role: Role;
}

export async function applyContentModerationTx(
  tx: Prisma.TransactionClient,
  params: {
    actor: StaffActor;
    targetType: Exclude<ReportTargetType, "USER">;
    targetRef: string;
    decision: "HIDE" | "RESTORE";
    reason: string;
    internalNote?: string | null;
    reportId?: string | null;
    requestId?: string;
  }
) {
  if (!hasPlatformPermission(params.actor.role, "moderation:content")) {
    throw new AppError(403, "FORBIDDEN", "Insufficient permissions for content moderation.");
  }

  const now = new Date();
  let targetUserId: string | null = null;
  let previousState: Prisma.InputJsonValue = {};
  let resultingState: Prisma.InputJsonValue = {};
  let experienceIdForNotice: string | undefined;
  let communityIdForNotice: string | undefined;

  if (params.targetType === "MESSAGE") {
    if (params.decision === "RESTORE") {
      throw new AppError(409, "CANNOT_RESTORE_MESSAGE", "Moderated messages cannot be restored.");
    }
    const msg = await tx.message.findUnique({
      where: { id: params.targetRef },
      select: {
        id: true,
        conversationId: true,
        senderId: true,
        moderatedAt: true,
        deletedAt: true,
      },
    });
    if (!msg) {
      throw new AppError(404, "MESSAGE_NOT_FOUND", "Message not found.");
    }
    if (msg.moderatedAt) {
      throw new AppError(409, "ALREADY_MODERATED", "Message has already been moderated.");
    }

    targetUserId = msg.senderId;
    previousState = { moderated: false, deletedAt: msg.deletedAt?.toISOString() ?? null };
    resultingState = { moderated: true, moderatedAt: now.toISOString() };

    await tx.messageAttachment.deleteMany({ where: { messageId: msg.id } });
    await tx.message.update({
      where: { id: msg.id },
      data: {
        content: null,
        moderatedAt: now,
        moderationReason: params.reason.slice(0, 300),
      },
    });
    await tx.conversation.update({
      where: { id: msg.conversationId },
      data: { updatedAt: now },
    });
  } else if (params.targetType === "EXPERIENCE") {
    const exp = await tx.experience.findUnique({
      where: { id: params.targetRef },
      select: {
        id: true,
        hostId: true,
        status: true,
        startsAt: true,
        moderationStatus: true,
      },
    });
    if (!exp) {
      throw new AppError(404, "EXPERIENCE_NOT_FOUND", "Experience not found.");
    }
    const nextStatus = params.decision === "HIDE" ? "HIDDEN" : "VISIBLE";
    if (exp.moderationStatus === nextStatus) {
      throw new AppError(409, "INVALID_MODERATION_STATE", `Experience is already ${nextStatus.toLowerCase()}.`);
    }

    targetUserId = exp.hostId;
    experienceIdForNotice = exp.id;
    previousState = { moderationStatus: exp.moderationStatus };
    resultingState = { moderationStatus: nextStatus };

    await tx.experience.update({
      where: { id: exp.id },
      data: {
        moderationStatus: nextStatus,
        moderatedAt: nextStatus === "HIDDEN" ? now : null,
        moderationReason: nextStatus === "HIDDEN" ? params.reason.slice(0, 300) : null,
      },
    });

    if (nextStatus === "HIDDEN") {
      await cancelExperienceReminders(tx, exp.id);
    } else if (exp.status === "PUBLISHED") {
      await syncExperienceReminders(tx, {
        experienceId: exp.id,
        status: "PUBLISHED",
        startsAt: exp.startsAt,
        now,
      });
    }

    await tx.conversation.updateMany({
      where: { experienceId: exp.id },
      data: { updatedAt: now },
    });
  } else if (params.targetType === "COMMUNITY") {
    const comm = await tx.community.findUnique({
      where: { id: params.targetRef },
      select: { id: true, ownerId: true, moderationStatus: true },
    });
    if (!comm) {
      throw new AppError(404, "COMMUNITY_NOT_FOUND", "Community not found.");
    }
    const nextStatus = params.decision === "HIDE" ? "HIDDEN" : "VISIBLE";
    if (comm.moderationStatus === nextStatus) {
      throw new AppError(409, "INVALID_MODERATION_STATE", `Community is already ${nextStatus.toLowerCase()}.`);
    }

    targetUserId = comm.ownerId;
    communityIdForNotice = comm.id;
    previousState = { moderationStatus: comm.moderationStatus };
    resultingState = { moderationStatus: nextStatus };

    await tx.community.update({
      where: { id: comm.id },
      data: {
        moderationStatus: nextStatus,
        moderatedAt: nextStatus === "HIDDEN" ? now : null,
        moderationReason: nextStatus === "HIDDEN" ? params.reason.slice(0, 300) : null,
      },
    });

    await tx.conversation.updateMany({
      where: { OR: [{ communityId: comm.id }, { experience: { communityId: comm.id } }] },
      data: { updatedAt: now },
    });
  } else if (params.targetType === "COMMUNITY_POST") {
    const post = await tx.communityPost.findUnique({
      where: { id: params.targetRef },
      select: { id: true, authorId: true, communityId: true, moderationStatus: true },
    });
    if (!post) {
      throw new AppError(404, "POST_NOT_FOUND", "Community post not found.");
    }
    const nextStatus = params.decision === "HIDE" ? "HIDDEN" : "VISIBLE";
    if (post.moderationStatus === nextStatus) {
      throw new AppError(409, "INVALID_MODERATION_STATE", `Post is already ${nextStatus.toLowerCase()}.`);
    }

    targetUserId = post.authorId;
    communityIdForNotice = post.communityId;
    previousState = { moderationStatus: post.moderationStatus };
    resultingState = { moderationStatus: nextStatus };

    await tx.communityPost.update({
      where: { id: post.id },
      data: {
        moderationStatus: nextStatus,
        moderatedAt: nextStatus === "HIDDEN" ? now : null,
        moderationReason: nextStatus === "HIDDEN" ? params.reason.slice(0, 300) : null,
      },
    });
  } else {
    const comment = await tx.communityPostComment.findUnique({
      where: { id: params.targetRef },
      select: {
        id: true,
        authorId: true,
        moderationStatus: true,
        post: { select: { communityId: true } },
      },
    });
    if (!comment) {
      throw new AppError(404, "COMMENT_NOT_FOUND", "Comment not found.");
    }
    const nextStatus = params.decision === "HIDE" ? "HIDDEN" : "VISIBLE";
    if (comment.moderationStatus === nextStatus) {
      throw new AppError(409, "INVALID_MODERATION_STATE", `Comment is already ${nextStatus.toLowerCase()}.`);
    }

    targetUserId = comment.authorId;
    communityIdForNotice = comment.post.communityId;
    previousState = { moderationStatus: comment.moderationStatus };
    resultingState = { moderationStatus: nextStatus };

    await tx.communityPostComment.update({
      where: { id: comment.id },
      data: {
        moderationStatus: nextStatus,
        moderatedAt: nextStatus === "HIDDEN" ? now : null,
        moderationReason: nextStatus === "HIDDEN" ? params.reason.slice(0, 300) : null,
      },
    });
  }

  const actionType: ModerationActionType =
    params.decision === "HIDE" ? "HIDE_CONTENT" : "RESTORE_CONTENT";

  const action = await tx.moderationAction.create({
    data: {
      actorId: params.actor.id,
      targetType: params.targetType,
      targetRef: params.targetRef,
      targetUserId,
      actionType,
      reason: params.reason,
      internalNote: params.internalNote ?? null,
      previousState,
      resultingState,
      reportId: params.reportId ?? null,
    },
  });

  if (targetUserId && params.decision === "HIDE") {
    await recordNotificationEvent(tx, {
      eventType: "CONTENT_MODERATED",
      payload: {
        recipientId: targetUserId,
        targetType: params.targetType,
        experienceId: experienceIdForNotice,
        communityId: communityIdForNotice,
        noticeKey: `mod:${action.id}`,
      },
      dedupKey: `content-mod:${action.id}`,
    });
  }

  await recordAdminAuditLog(tx, {
    actorId: params.actor.id,
    action: params.decision === "HIDE" ? "CONTENT_HIDDEN" : "CONTENT_RESTORED",
    targetType: params.targetType,
    targetRef: params.targetRef,
    metadata: {
      moderationActionId: action.id,
      reportId: params.reportId ?? null,
      reason: params.reason,
    },
    requestId: params.requestId,
  });

  return action;
}

export async function applyUserRestrictionTx(
  tx: Prisma.TransactionClient,
  params: {
    actor: StaffActor;
    targetUserId: string;
    restrictionType: RestrictionType;
    reason: string;
    internalNote?: string | null;
    expiresAt?: Date | null;
    reportId?: string | null;
    requestId?: string;
  }
) {
  const now = new Date();
  if (params.expiresAt && params.expiresAt.getTime() <= now.getTime()) {
    throw new AppError(400, "INVALID_EXPIRY", "Restriction expiry must be in the future.");
  }

  const isFullSuspension = params.restrictionType === "FULL_SUSPENSION";
  const isIndefinite = !params.expiresAt;

  if (isFullSuspension || isIndefinite) {
    if (!hasPlatformPermission(params.actor.role, "users:suspend")) {
      throw new AppError(
        403,
        "FORBIDDEN",
        "Only platform admins can issue full suspensions or indefinite restrictions."
      );
    }
  } else if (!hasPlatformPermission(params.actor.role, "moderation:temp_restrict")) {
    throw new AppError(403, "FORBIDDEN", "Insufficient permissions to issue account restrictions.");
  }

  if (params.actor.role === "MODERATOR" && params.expiresAt) {
    const maxModeratorDaysMs = 30 * 24 * 60 * 60 * 1000;
    if (params.expiresAt.getTime() - now.getTime() > maxModeratorDaysMs) {
      throw new AppError(
        403,
        "FORBIDDEN",
        "Moderators can only issue temporary restrictions up to 30 days."
      );
    }
  }

  await lockPlatformAccounts(tx);
  await checkStaffActor(tx, params.actor);

  const target = await tx.user.findUnique({
    where: { id: params.targetUserId },
    select: { id: true, role: true, status: true, username: true },
  });
  if (!target) {
    throw new AppError(404, "USER_NOT_FOUND", "Target user not found.");
  }

  assertCanActOnUser(params.actor, { id: target.id, role: target.role });

  if (isFullSuspension) await protectLastSuperAdmin(tx, target);

  const actionType: ModerationActionType = isFullSuspension
    ? "SUSPEND_ACCOUNT"
    : "RESTRICT_ACCOUNT";

  const modAction = await tx.moderationAction.create({
    data: {
      actorId: params.actor.id,
      targetType: "USER",
      targetRef: target.id,
      targetUserId: target.id,
      actionType,
      reason: params.reason,
      internalNote: params.internalNote ?? null,
      previousState: { status: target.status },
      resultingState: {
        restrictionType: params.restrictionType,
        expiresAt: params.expiresAt?.toISOString() ?? null,
        status: isFullSuspension ? "SUSPENDED" : target.status,
      },
      restrictionExpiresAt: params.expiresAt ?? null,
      reportId: params.reportId ?? null,
    },
  });

  const restriction = await tx.accountRestriction.create({
    data: {
      userId: target.id,
      type: params.restrictionType,
      reason: params.reason,
      issuedById: params.actor.id,
      effectiveAt: now,
      expiresAt: params.expiresAt ?? null,
      moderationActionId: modAction.id,
    },
  });

  if (isFullSuspension && target.status !== "SUSPENDED") {
    await tx.user.update({
      where: { id: target.id },
      data: { status: "SUSPENDED" },
    });
  }

  await tx.conversation.updateMany({
    where: { members: { some: { userId: target.id } } },
    data: { updatedAt: now },
  });

  await recordNotificationEvent(tx, {
    eventType: "ACCOUNT_RESTRICTED",
    payload: {
      recipientId: target.id,
      restrictionType: params.restrictionType,
      noticeKey: `restrict:${restriction.id}`,
    },
    dedupKey: `account-restrict:${restriction.id}`,
  });

  await recordAdminAuditLog(tx, {
    actorId: params.actor.id,
    action: isFullSuspension ? "ACCOUNT_SUSPENDED" : "ACCOUNT_RESTRICTED",
    targetType: "USER",
    targetRef: target.id,
    metadata: {
      restrictionId: restriction.id,
      restrictionType: params.restrictionType,
      expiresAt: params.expiresAt?.toISOString() ?? null,
      moderationActionId: modAction.id,
      reportId: params.reportId ?? null,
    },
    requestId: params.requestId,
  });

  return { moderationAction: modAction, restriction };
}
