import { Prisma, type PrismaClient, type ReportPriority, type Role } from "../../generated/prisma/client.ts";
import { AppError } from "../../lib/http-error.ts";
import { hasPlatformPermission, recordAdminAuditLog } from "../auth/admin.ts";
import { canAccessExperienceCommunity } from "../experiences/experiences.service.ts";
import { loadAuthorizedConversation } from "../messaging/messaging.access.ts";
import {
  applyContentModerationTx,
  applyUserRestrictionTx,
  type StaffActor,
} from "../moderation/moderation.shared.ts";
import type {
  AdminReportsQuery,
  AssignReportInput,
  CreateReportInput,
  MyReportsQuery,
  ResolveReportInput,
} from "./reports.validation.ts";

const EVIDENCE_RETENTION_DAYS = 90;

function defaultPriorityForReason(reason: CreateReportInput["reason"]): ReportPriority {
  if (reason === "UNSAFE_BEHAVIOR" || reason === "PRIVACY_VIOLATION") {
    return "HIGH";
  }
  return "MEDIUM";
}

function buildEvidenceExpiry(from: Date): Date {
  return new Date(from.getTime() + EVIDENCE_RETENTION_DAYS * 24 * 60 * 60 * 1000);
}

export async function createReport(
  db: PrismaClient,
  reporterId: string,
  input: CreateReportInput
) {
  const now = new Date();
  let targetUserId: string | null = null;
  let targetExperienceId: string | null = null;
  let targetCommunityId: string | null = null;
  let targetPostId: string | null = null;
  let targetCommentId: string | null = null;
  let targetMessageId: string | null = null;
  let evidenceSnapshot: Prisma.InputJsonValue | undefined;
  let evidenceExpiresAt: Date | null = null;

  if (input.targetType === "USER") {
    if (input.targetId === reporterId) {
      throw new AppError(400, "CANNOT_REPORT_SELF", "You cannot report your own account.");
    }
    const target = await db.user.findUnique({
      where: { id: input.targetId },
      select: { id: true, status: true, onboardingComplete: true, username: true, displayName: true },
    });
    if (!target || target.status !== "ACTIVE" || !target.onboardingComplete) {
      throw new AppError(404, "USER_NOT_FOUND", "Reported user was not found.");
    }
    targetUserId = target.id;
    evidenceSnapshot = {
      kind: "USER",
      username: target.username,
      displayName: target.displayName,
    };
    evidenceExpiresAt = buildEvidenceExpiry(now);
  } else if (input.targetType === "EXPERIENCE") {
    const exp = await db.experience.findUnique({
      where: { id: input.targetId },
      select: {
        id: true,
        hostId: true,
        slug: true,
        title: true,
        destination: true,
        status: true,
        moderationStatus: true,
        community: { select: { id: true, visibility: true, moderationStatus: true } },
      },
    });
    if (
      !exp ||
      exp.status === "DRAFT" ||
      exp.moderationStatus === "HIDDEN" ||
      exp.community?.moderationStatus === "HIDDEN"
    ) {
      throw new AppError(404, "EXPERIENCE_NOT_FOUND", "Reported experience was not found.");
    }
    const hasAccess = await canAccessExperienceCommunity(db, exp.community, exp.hostId, reporterId);
    if (!hasAccess) {
      throw new AppError(404, "EXPERIENCE_NOT_FOUND", "Reported experience was not found.");
    }
    if (exp.hostId === reporterId) {
      throw new AppError(400, "CANNOT_REPORT_OWN_CONTENT", "You cannot report your own experience.");
    }
    targetExperienceId = exp.id;
    targetUserId = exp.hostId;
    evidenceSnapshot = {
      kind: "EXPERIENCE",
      slug: exp.slug,
      title: exp.title,
      destination: exp.destination,
    };
    evidenceExpiresAt = buildEvidenceExpiry(now);
  } else if (input.targetType === "COMMUNITY") {
    const comm = await db.community.findUnique({
      where: { id: input.targetId },
      select: {
        id: true,
        ownerId: true,
        slug: true,
        name: true,
        visibility: true,
        moderationStatus: true,
      },
    });
    if (!comm || comm.moderationStatus === "HIDDEN") {
      throw new AppError(404, "COMMUNITY_NOT_FOUND", "Reported community was not found.");
    }
    if (comm.ownerId === reporterId) {
      throw new AppError(400, "CANNOT_REPORT_OWN_CONTENT", "You cannot report your own community.");
    }
    targetCommunityId = comm.id;
    targetUserId = comm.ownerId;
    evidenceSnapshot = {
      kind: "COMMUNITY",
      slug: comm.slug,
      name: comm.name,
      visibility: comm.visibility,
    };
    evidenceExpiresAt = buildEvidenceExpiry(now);
  } else if (input.targetType === "COMMUNITY_POST") {
    const post = await db.communityPost.findUnique({
      where: { id: input.targetId },
      select: {
        id: true,
        authorId: true,
        content: true,
        type: true,
        moderationStatus: true,
        community: { select: { id: true, visibility: true, moderationStatus: true } },
      },
    });
    if (!post || post.moderationStatus === "HIDDEN" || post.community.moderationStatus === "HIDDEN") {
      throw new AppError(404, "POST_NOT_FOUND", "Reported post was not found.");
    }
    if (post.community.visibility === "PRIVATE") {
      const membership = await db.communityMember.findUnique({
        where: { communityId_userId: { communityId: post.community.id, userId: reporterId } },
        select: { status: true },
      });
      if (!membership || membership.status !== "ACTIVE") {
        throw new AppError(404, "POST_NOT_FOUND", "Reported post was not found.");
      }
    }
    if (post.authorId === reporterId) {
      throw new AppError(400, "CANNOT_REPORT_OWN_CONTENT", "You cannot report your own post.");
    }
    targetPostId = post.id;
    targetCommunityId = post.community.id;
    targetUserId = post.authorId;
    evidenceSnapshot = {
      kind: "COMMUNITY_POST",
      communityId: post.community.id,
      postType: post.type,
      contentExcerpt: post.content.slice(0, 400),
    };
    evidenceExpiresAt = buildEvidenceExpiry(now);
  } else if (input.targetType === "COMMUNITY_COMMENT") {
    const comment = await db.communityPostComment.findUnique({
      where: { id: input.targetId },
      select: {
        id: true,
        authorId: true,
        content: true,
        moderationStatus: true,
        post: {
          select: {
            id: true,
            moderationStatus: true,
            community: { select: { id: true, visibility: true, moderationStatus: true } },
          },
        },
      },
    });
    if (
      !comment ||
      comment.moderationStatus === "HIDDEN" ||
      comment.post.moderationStatus === "HIDDEN" ||
      comment.post.community.moderationStatus === "HIDDEN"
    ) {
      throw new AppError(404, "COMMENT_NOT_FOUND", "Reported comment was not found.");
    }
    if (comment.post.community.visibility === "PRIVATE") {
      const membership = await db.communityMember.findUnique({
        where: {
          communityId_userId: { communityId: comment.post.community.id, userId: reporterId },
        },
        select: { status: true },
      });
      if (!membership || membership.status !== "ACTIVE") {
        throw new AppError(404, "COMMENT_NOT_FOUND", "Reported comment was not found.");
      }
    }
    if (comment.authorId === reporterId) {
      throw new AppError(400, "CANNOT_REPORT_OWN_CONTENT", "You cannot report your own comment.");
    }
    targetCommentId = comment.id;
    targetPostId = comment.post.id;
    targetCommunityId = comment.post.community.id;
    targetUserId = comment.authorId;
    evidenceSnapshot = {
      kind: "COMMUNITY_COMMENT",
      postId: comment.post.id,
      contentExcerpt: comment.content.slice(0, 350),
    };
    evidenceExpiresAt = buildEvidenceExpiry(now);
  } else {
    const msg = await db.message.findUnique({
      where: { id: input.targetId },
      select: {
        id: true,
        conversationId: true,
        senderId: true,
        seq: true,
        type: true,
        content: true,
        deletedAt: true,
        moderatedAt: true,
        attachments: { select: { id: true } },
      },
    });
    if (!msg || msg.deletedAt || msg.moderatedAt) {
      throw new AppError(404, "MESSAGE_NOT_FOUND", "Reported message was not found.");
    }
    const evalAccess = await loadAuthorizedConversation(db, msg.conversationId, reporterId, false);
    if (msg.senderId === reporterId) {
      throw new AppError(400, "CANNOT_REPORT_OWN_CONTENT", "You cannot report your own message.");
    }
    targetMessageId = msg.id;
    targetUserId = msg.senderId;
    evidenceSnapshot = {
      kind: "MESSAGE",
      conversationId: msg.conversationId,
      conversationType: evalAccess.conversation.type,
      seq: msg.seq,
      messageType: msg.type,
      hasAttachments: msg.attachments.length > 0,
      contentExcerpt: (msg.content ?? "[Image attachment]").slice(0, 400),
    };
    evidenceExpiresAt = buildEvidenceExpiry(now);
  }

  try {
    const created = await db.report.create({
      data: {
        reporterId,
        targetType: input.targetType,
        targetRef: input.targetId,
        targetUserId,
        targetExperienceId,
        targetCommunityId,
        targetPostId,
        targetCommentId,
        targetMessageId,
        reason: input.reason,
        explanation: input.explanation ?? null,
        evidenceSnapshot,
        evidenceExpiresAt,
        priority: defaultPriorityForReason(input.reason),
      },
      select: {
        id: true,
        targetType: true,
        targetRef: true,
        reason: true,
        status: true,
        createdAt: true,
      },
    });

    return {
      ...created,
      createdAt: created.createdAt.toISOString(),
      message:
        "Thank you. Your report was submitted for safety review. Submitting a report does not guarantee a specific outcome.",
    };
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      throw new AppError(
        409,
        "DUPLICATE_REPORT",
        "You already have an active report under review for this item."
      );
    }
    throw error;
  }
}

export async function listMyReports(
  db: PrismaClient,
  userId: string,
  query: MyReportsQuery
) {
  const where = { reporterId: userId };
  const skip = (query.page - 1) * query.limit;

  const [total, rows] = await db.$transaction([
    db.report.count({ where }),
    db.report.findMany({
      where,
      orderBy: [{ createdAt: "desc" }],
      skip,
      take: query.limit,
      select: {
        id: true,
        targetType: true,
        targetRef: true,
        reason: true,
        status: true,
        resolutionNote: true,
        createdAt: true,
        resolvedAt: true,
      },
    }),
  ]);

  const totalPages = Math.max(1, Math.ceil(total / query.limit));
  return {
    items: rows.map((row) => ({
      id: row.id,
      targetType: row.targetType,
      targetRef: row.targetRef,
      reason: row.reason,
      status: row.status,
      resolutionNote: row.resolutionNote,
      createdAt: row.createdAt.toISOString(),
      resolvedAt: row.resolvedAt?.toISOString() ?? null,
    })),
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages,
      hasMore: query.page < totalPages,
    },
  };
}

export async function listAdminReports(
  db: PrismaClient,
  staffUserId: string,
  query: AdminReportsQuery
) {
  const where: Prisma.ReportWhereInput = {
    ...(query.status ? { status: query.status } : {}),
    ...(query.targetType ? { targetType: query.targetType } : {}),
    ...(query.priority ? { priority: query.priority } : {}),
    ...(query.assignedToMe
      ? { assignedModeratorId: staffUserId }
      : query.assignedModeratorId
        ? { assignedModeratorId: query.assignedModeratorId }
        : {}),
    ...(query.q
      ? {
          OR: [
            { targetRef: { contains: query.q, mode: "insensitive" } },
            { explanation: { contains: query.q, mode: "insensitive" } },
            { targetUser: { username: { contains: query.q, mode: "insensitive" } } },
            { reporter: { username: { contains: query.q, mode: "insensitive" } } },
          ],
        }
      : {}),
  };

  const skip = (query.page - 1) * query.limit;
  const [total, rows] = await db.$transaction([
    db.report.count({ where }),
    db.report.findMany({
      where,
      orderBy: [{ status: "asc" }, { priority: "desc" }, { createdAt: "desc" }],
      skip,
      take: query.limit,
      select: {
        id: true,
        targetType: true,
        targetRef: true,
        reason: true,
        status: true,
        priority: true,
        createdAt: true,
        updatedAt: true,
        resolvedAt: true,
        reporter: { select: { id: true, username: true, displayName: true } },
        targetUser: { select: { id: true, username: true, displayName: true, status: true } },
        assignedModerator: { select: { id: true, username: true, displayName: true, role: true } },
        targetExperience: { select: { id: true, slug: true, title: true, moderationStatus: true } },
        targetCommunity: { select: { id: true, slug: true, name: true, moderationStatus: true } },
      },
    }),
  ]);

  const totalPages = Math.max(1, Math.ceil(total / query.limit));
  return {
    items: rows.map((row) => ({
      id: row.id,
      targetType: row.targetType,
      targetRef: row.targetRef,
      reason: row.reason,
      status: row.status,
      priority: row.priority,
      reporter: row.reporter,
      targetUser: row.targetUser,
      assignedModerator: row.assignedModerator,
      targetExperience: row.targetExperience,
      targetCommunity: row.targetCommunity,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
      resolvedAt: row.resolvedAt?.toISOString() ?? null,
    })),
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages,
      hasMore: query.page < totalPages,
    },
  };
}

export async function getAdminReportDetail(
  db: PrismaClient,
  reportId: string,
  actor: StaffActor,
  requestId?: string
) {
  const row = await db.report.findUnique({
    where: { id: reportId },
    include: {
      reporter: { select: { id: true, username: true, displayName: true } },
      targetUser: { select: { id: true, username: true, displayName: true, role: true, status: true } },
      assignedModerator: { select: { id: true, username: true, displayName: true, role: true } },
      resolvedBy: { select: { id: true, username: true, displayName: true, role: true } },
      targetExperience: {
        select: { id: true, slug: true, title: true, status: true, moderationStatus: true },
      },
      targetCommunity: {
        select: { id: true, slug: true, name: true, status: true, moderationStatus: true },
      },
      targetPost: {
        select: { id: true, communityId: true, moderationStatus: true },
      },
      targetComment: {
        select: { id: true, postId: true, moderationStatus: true },
      },
      targetMessage: {
        select: { id: true, conversationId: true, seq: true, deletedAt: true, moderatedAt: true },
      },
      moderationActions: {
        orderBy: { createdAt: "desc" },
        include: {
          actor: { select: { id: true, username: true, displayName: true, role: true } },
        },
      },
    },
  });

  if (!row) {
    throw new AppError(404, "REPORT_NOT_FOUND", "Report not found.");
  }

  const now = new Date();
  const evidenceExpired = Boolean(row.evidenceExpiresAt && row.evidenceExpiresAt.getTime() <= now.getTime());
  const visibleEvidence = !evidenceExpired ? row.evidenceSnapshot : null;

  if (visibleEvidence) {
    await recordAdminAuditLog(db, {
      actorId: actor.id,
      action: "REPORT_EVIDENCE_ACCESSED",
      targetType: "REPORT",
      targetRef: row.id,
      metadata: {
        reportTargetType: row.targetType,
        reportTargetRef: row.targetRef,
      },
      requestId,
    });
  }

  return {
    id: row.id,
    targetType: row.targetType,
    targetRef: row.targetRef,
    reason: row.reason,
    explanation: row.explanation,
    status: row.status,
    priority: row.priority,
    internalNotes: row.internalNotes,
    resolutionNote: row.resolutionNote,
    evidenceSnapshot: visibleEvidence,
    evidenceExpired,
    evidenceExpiresAt: row.evidenceExpiresAt?.toISOString() ?? null,
    reporter: row.reporter,
    targetUser: row.targetUser,
    assignedModerator: row.assignedModerator,
    resolvedBy: row.resolvedBy,
    targetExperience: row.targetExperience,
    targetCommunity: row.targetCommunity,
    targetPost: row.targetPost,
    targetComment: row.targetComment,
    targetMessage: row.targetMessage
      ? {
          id: row.targetMessage.id,
          conversationId: row.targetMessage.conversationId,
          seq: row.targetMessage.seq,
          isDeleted: Boolean(row.targetMessage.deletedAt),
          isModerated: Boolean(row.targetMessage.moderatedAt),
        }
      : null,
    moderationActions: row.moderationActions.map((a) => ({
      id: a.id,
      actionType: a.actionType,
      reason: a.reason,
      internalNote: a.internalNote,
      previousState: a.previousState,
      resultingState: a.resultingState,
      restrictionExpiresAt: a.restrictionExpiresAt?.toISOString() ?? null,
      actor: a.actor,
      createdAt: a.createdAt.toISOString(),
    })),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    resolvedAt: row.resolvedAt?.toISOString() ?? null,
  };
}

export async function assignAdminReport(
  db: PrismaClient,
  reportId: string,
  actor: StaffActor,
  input: AssignReportInput,
  requestId?: string
) {
  return db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "public"."Report" WHERE id = ${reportId}::uuid FOR UPDATE`;

    const existing = await tx.report.findUnique({
      where: { id: reportId },
      select: { id: true, status: true, assignedModeratorId: true, priority: true },
    });
    if (!existing) {
      throw new AppError(404, "REPORT_NOT_FOUND", "Report not found.");
    }
    if (existing.status === "RESOLVED" || existing.status === "DISMISSED") {
      throw new AppError(409, "REPORT_ALREADY_CLOSED", "Closed reports cannot be reassigned.");
    }

    let nextAssigneeId = existing.assignedModeratorId;
    if (input.assignToSelf) {
      nextAssigneeId = actor.id;
    } else if (input.moderatorId !== undefined) {
      if (input.moderatorId === null) {
        nextAssigneeId = null;
      } else {
        const assignee = await tx.user.findUnique({
          where: { id: input.moderatorId },
          select: { id: true, role: true, status: true },
        });
        if (
          !assignee ||
          assignee.status !== "ACTIVE" ||
          !hasPlatformPermission(assignee.role as Role, "reports:manage")
        ) {
          throw new AppError(400, "INVALID_ASSIGNEE", "Assignee must be an active platform moderator or admin.");
        }
        nextAssigneeId = assignee.id;
      }
    }

    const updated = await tx.report.update({
      where: { id: reportId },
      data: {
        assignedModeratorId: nextAssigneeId,
        ...(nextAssigneeId && existing.status === "OPEN" ? { status: "IN_REVIEW" } : {}),
        ...(input.priority ? { priority: input.priority } : {}),
        ...(input.internalNotes !== undefined ? { internalNotes: input.internalNotes } : {}),
      },
      select: {
        id: true,
        status: true,
        priority: true,
        assignedModerator: { select: { id: true, username: true, displayName: true, role: true } },
        internalNotes: true,
        updatedAt: true,
      },
    });

    await recordAdminAuditLog(tx, {
      actorId: actor.id,
      action: "REPORT_UPDATED",
      targetType: "REPORT",
      targetRef: reportId,
      metadata: {
        assignedModeratorId: nextAssigneeId,
        priority: updated.priority,
        status: updated.status,
      },
      requestId,
    });

    return {
      ...updated,
      updatedAt: updated.updatedAt.toISOString(),
    };
  });
}

export async function resolveAdminReport(
  db: PrismaClient,
  reportId: string,
  actor: StaffActor,
  input: ResolveReportInput,
  requestId?: string
) {
  return db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "public"."Report" WHERE id = ${reportId}::uuid FOR UPDATE`;

    const report = await tx.report.findUnique({
      where: { id: reportId },
      select: {
        id: true,
        status: true,
        targetType: true,
        targetRef: true,
        targetUserId: true,
      },
    });
    if (!report) {
      throw new AppError(404, "REPORT_NOT_FOUND", "Report not found.");
    }
    if (report.status === "RESOLVED" || report.status === "DISMISSED") {
      throw new AppError(409, "CONCURRENT_RESOLUTION", "This report has already been resolved.");
    }

    if (input.status === "DISMISSED" && input.moderationDecision !== "NONE") {
      throw new AppError(
        400,
        "INVALID_RESOLUTION",
        "Dismissed reports cannot include content hiding or account restriction actions."
      );
    }

    const now = new Date();
    let createdActionId: string | null = null;

    if (input.moderationDecision === "HIDE_CONTENT") {
      if (report.targetType === "USER") {
        throw new AppError(400, "INVALID_MODERATION_TARGET", "User reports cannot use HIDE_CONTENT.");
      }
      const action = await applyContentModerationTx(tx, {
        actor,
        targetType: report.targetType,
        targetRef: report.targetRef,
        decision: "HIDE",
        reason: input.resolutionNote,
        internalNote: input.internalNotes ?? null,
        reportId: report.id,
        requestId,
      });
      createdActionId = action.id;
    } else if (
      input.moderationDecision === "RESTRICT_ACCOUNT" ||
      input.moderationDecision === "SUSPEND_ACCOUNT"
    ) {
      if (!report.targetUserId) {
        throw new AppError(400, "NO_TARGET_USER", "No target account is associated with this report.");
      }
      const restrictionType =
        input.moderationDecision === "SUSPEND_ACCOUNT"
          ? "FULL_SUSPENSION"
          : (input.restrictionType ?? "MESSAGING_RESTRICTION");
      const expiresAt = input.restrictionExpiresAt ? new Date(input.restrictionExpiresAt) : null;
      const result = await applyUserRestrictionTx(tx, {
        actor,
        targetUserId: report.targetUserId,
        restrictionType,
        reason: input.resolutionNote,
        internalNote: input.internalNotes ?? null,
        expiresAt,
        reportId: report.id,
        requestId,
      });
      createdActionId = result.moderationAction.id;
    } else if (input.status === "DISMISSED") {
      const dismissAction = await tx.moderationAction.create({
        data: {
          actorId: actor.id,
          targetType: report.targetType,
          targetRef: report.targetRef,
          targetUserId: report.targetUserId,
          actionType: "DISMISS_REPORT",
          reason: input.resolutionNote,
          internalNote: input.internalNotes ?? null,
          reportId: report.id,
        },
      });
      createdActionId = dismissAction.id;
    }

    const updated = await tx.report.updateMany({
      where: { id: reportId, status: { in: ["OPEN", "IN_REVIEW"] } },
      data: {
        status: input.status,
        resolutionNote: input.resolutionNote,
        ...(input.internalNotes !== undefined ? { internalNotes: input.internalNotes } : {}),
        resolvedById: actor.id,
        resolvedAt: now,
        evidenceExpiresAt: buildEvidenceExpiry(now),
      },
    });
    if (updated.count !== 1) {
      throw new AppError(409, "CONCURRENT_RESOLUTION", "Report status changed concurrently.");
    }

    await recordAdminAuditLog(tx, {
      actorId: actor.id,
      action: input.status === "RESOLVED" ? "REPORT_RESOLVED" : "REPORT_DISMISSED",
      targetType: "REPORT",
      targetRef: reportId,
      metadata: {
        moderationDecision: input.moderationDecision,
        moderationActionId: createdActionId,
        resolutionNote: input.resolutionNote,
      },
      requestId,
    });

    return {
      id: reportId,
      status: input.status,
      resolutionNote: input.resolutionNote,
      resolvedAt: now.toISOString(),
      moderationActionId: createdActionId,
    };
  });
}
