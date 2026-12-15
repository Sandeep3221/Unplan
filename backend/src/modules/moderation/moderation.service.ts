import { Prisma, type PrismaClient } from "../../generated/prisma/client.ts";
import { AppError } from "../../lib/http-error.ts";
import { recordAdminAuditLog } from "../auth/admin.ts";
import { recordNotificationEvent } from "../notifications/notifications.events.ts";
import { applyContentModerationTx, type StaffActor } from "./moderation.shared.ts";
import { listActiveRestrictions } from "./restrictions.ts";
import type {
  AdminAppealsQuery,
  CreateAppealInput,
  ModerationActionInput,
  ModerationActionsListQuery,
  ResolveAppealInput,
  SubmitAppealInfoInput,
} from "./moderation.validation.ts";

export async function getMyRestrictionsAndDecisions(db: PrismaClient, userId: string) {
  const [user, activeRestrictions, restrictionsHistory, actions, appeals] = await Promise.all([
    db.user.findUnique({
      where: { id: userId },
      select: { id: true, status: true, role: true, username: true, displayName: true },
    }),
    listActiveRestrictions(db, userId),
    db.accountRestriction.findMany({
      where: { userId },
      orderBy: [{ createdAt: "desc" }],
      take: 20,
      select: {
        id: true,
        type: true,
        reason: true,
        effectiveAt: true,
        expiresAt: true,
        revokedAt: true,
        revocationReason: true,
        moderationActionId: true,
      },
    }),
    db.moderationAction.findMany({
      where: {
        targetUserId: userId,
        actionType: { in: ["HIDE_CONTENT", "RESTRICT_ACCOUNT", "SUSPEND_ACCOUNT"] },
      },
      orderBy: [{ createdAt: "desc" }],
      take: 20,
      select: {
        id: true,
        targetType: true,
        targetRef: true,
        actionType: true,
        reason: true,
        restrictionExpiresAt: true,
        createdAt: true,
      },
    }),
    db.moderationAppeal.findMany({
      where: { appellantId: userId },
      orderBy: [{ createdAt: "desc" }],
      take: 30,
      select: {
        id: true,
        moderationActionId: true,
        status: true,
      },
    }),
  ]);

  if (!user) {
    throw new AppError(404, "USER_NOT_FOUND", "Account not found.");
  }

  const openAppealByAction = new Map<string, string>();
  const latestAppealByAction = new Map<string, { id: string; status: string }>();
  for (const appeal of appeals) {
    if (!latestAppealByAction.has(appeal.moderationActionId)) {
      latestAppealByAction.set(appeal.moderationActionId, { id: appeal.id, status: appeal.status });
    }
    if (
      appeal.status === "OPEN" ||
      appeal.status === "IN_REVIEW" ||
      appeal.status === "INFO_REQUESTED"
    ) {
      openAppealByAction.set(appeal.moderationActionId, appeal.id);
    }
  }

  return {
    accountStatus: user.status,
    activeRestrictions,
    restrictionHistory: restrictionsHistory.map((r) => ({
      id: r.id,
      type: r.type,
      reason: r.reason,
      moderationActionId: r.moderationActionId,
      effectiveAt: r.effectiveAt.toISOString(),
      expiresAt: r.expiresAt?.toISOString() ?? null,
      revokedAt: r.revokedAt?.toISOString() ?? null,
      revocationReason: r.revocationReason,
    })),
    appealableDecisions: actions.map((a) => {
      const latest = latestAppealByAction.get(a.id);
      const hasOpen = openAppealByAction.has(a.id);
      return {
        id: a.id,
        targetType: a.targetType,
        targetRef: a.targetRef,
        actionType: a.actionType,
        reason: a.reason,
        restrictionExpiresAt: a.restrictionExpiresAt?.toISOString() ?? null,
        createdAt: a.createdAt.toISOString(),
        canAppeal: !hasOpen && latest?.status !== "APPROVED",
        openAppealId: openAppealByAction.get(a.id) ?? null,
        latestAppealStatus: latest?.status ?? null,
      };
    }),
  };
}

export async function listMyAppeals(db: PrismaClient, userId: string) {
  const rows = await db.moderationAppeal.findMany({
    where: { appellantId: userId },
    orderBy: [{ createdAt: "desc" }],
    take: 30,
    include: {
      moderationAction: {
        select: {
          id: true,
          targetType: true,
          actionType: true,
          reason: true,
          createdAt: true,
        },
      },
      restriction: {
        select: { id: true, type: true, expiresAt: true, revokedAt: true },
      },
    },
  });

  return rows.map((row) => ({
    id: row.id,
    moderationActionId: row.moderationActionId,
    restrictionId: row.restrictionId,
    explanation: row.explanation,
    additionalInfo: row.additionalInfo,
    status: row.status,
    resolutionNote: row.resolutionNote,
    moderationAction: {
      ...row.moderationAction,
      createdAt: row.moderationAction.createdAt.toISOString(),
    },
    restriction: row.restriction
      ? {
          id: row.restriction.id,
          type: row.restriction.type,
          expiresAt: row.restriction.expiresAt?.toISOString() ?? null,
          revokedAt: row.restriction.revokedAt?.toISOString() ?? null,
        }
      : null,
    createdAt: row.createdAt.toISOString(),
    resolvedAt: row.resolvedAt?.toISOString() ?? null,
  }));
}

export async function createAppeal(
  db: PrismaClient,
  userId: string,
  input: CreateAppealInput
) {
  const action = await db.moderationAction.findUnique({
    where: { id: input.moderationActionId },
    select: {
      id: true,
      targetUserId: true,
      actionType: true,
    },
  });

  if (!action || action.targetUserId !== userId) {
    throw new AppError(404, "MODERATION_DECISION_NOT_FOUND", "Moderation decision not found.");
  }
  if (action.actionType === "RESTORE_CONTENT" || action.actionType === "REACTIVATE_ACCOUNT" || action.actionType === "DISMISS_REPORT") {
    throw new AppError(400, "DECISION_NOT_APPEALABLE", "This action does not require an appeal.");
  }

  let restrictionId: string | null = input.restrictionId ?? null;
  if (restrictionId) {
    const restriction = await db.accountRestriction.findUnique({
      where: { id: restrictionId },
      select: { id: true, userId: true, moderationActionId: true },
    });
    if (
      !restriction ||
      restriction.userId !== userId ||
      restriction.moderationActionId !== action.id
    ) {
      throw new AppError(400, "INVALID_RESTRICTION", "Restriction does not match decision.");
    }
  } else {
    const linked = await db.accountRestriction.findFirst({
      where: { moderationActionId: action.id, userId },
      select: { id: true },
    });
    restrictionId = linked?.id ?? null;
  }

  try {
    const created = await db.moderationAppeal.create({
      data: {
        appellantId: userId,
        moderationActionId: action.id,
        restrictionId,
        explanation: input.explanation,
      },
      select: {
        id: true,
        moderationActionId: true,
        status: true,
        createdAt: true,
      },
    });
    return {
      ...created,
      createdAt: created.createdAt.toISOString(),
    };
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      throw new AppError(
        409,
        "DUPLICATE_APPEAL",
        "You already have an open appeal for this moderation decision."
      );
    }
    throw error;
  }
}

export async function submitAdditionalAppealInfo(
  db: PrismaClient,
  appealId: string,
  userId: string,
  input: SubmitAppealInfoInput
) {
  const existing = await db.moderationAppeal.findUnique({
    where: { id: appealId },
    select: { id: true, appellantId: true, status: true },
  });
  if (!existing || existing.appellantId !== userId) {
    throw new AppError(404, "APPEAL_NOT_FOUND", "Appeal not found.");
  }
  if (existing.status !== "INFO_REQUESTED") {
    throw new AppError(
      409,
      "INVALID_APPEAL_STATE",
      "Additional information can only be submitted when requested by a reviewer."
    );
  }

  const updated = await db.moderationAppeal.updateMany({
    where: { id: appealId, appellantId: userId, status: "INFO_REQUESTED" },
    data: { additionalInfo: input.additionalInfo, status: "IN_REVIEW" },
  });
  if (updated.count !== 1) {
    throw new AppError(409, "INVALID_APPEAL_STATE", "Appeal state changed concurrently.");
  }

  return { id: appealId, status: "IN_REVIEW" as const, additionalInfo: input.additionalInfo };
}

export async function executeContentModerationAction(
  db: PrismaClient,
  actor: StaffActor,
  input: ModerationActionInput,
  requestId?: string
) {
  return db.$transaction(async (tx) => {
    const action = await applyContentModerationTx(tx, {
      actor,
      targetType: input.targetType,
      targetRef: input.targetId,
      decision: input.decision,
      reason: input.reason,
      internalNote: input.internalNote ?? null,
      reportId: input.reportId ?? null,
      requestId,
    });
    return {
      id: action.id,
      actionType: action.actionType,
      targetType: action.targetType,
      targetRef: action.targetRef,
      reason: action.reason,
      createdAt: action.createdAt.toISOString(),
    };
  });
}

export async function listModerationActions(
  db: PrismaClient,
  query: ModerationActionsListQuery
) {
  const where: Prisma.ModerationActionWhereInput = {
    ...(query.actionType ? { actionType: query.actionType } : {}),
    ...(query.targetType ? { targetType: query.targetType } : {}),
  };
  const skip = (query.page - 1) * query.limit;

  const [total, rows] = await db.$transaction([
    db.moderationAction.count({ where }),
    db.moderationAction.findMany({
      where,
      orderBy: [{ createdAt: "desc" }],
      skip,
      take: query.limit,
      include: {
        actor: { select: { id: true, username: true, displayName: true, role: true } },
        targetUser: { select: { id: true, username: true, displayName: true, status: true } },
      },
    }),
  ]);

  const totalPages = Math.max(1, Math.ceil(total / query.limit));
  return {
    items: rows.map((row) => ({
      id: row.id,
      actionType: row.actionType,
      targetType: row.targetType,
      targetRef: row.targetRef,
      reason: row.reason,
      internalNote: row.internalNote,
      previousState: row.previousState,
      resultingState: row.resultingState,
      restrictionExpiresAt: row.restrictionExpiresAt?.toISOString() ?? null,
      reportId: row.reportId,
      actor: row.actor,
      targetUser: row.targetUser,
      createdAt: row.createdAt.toISOString(),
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

export async function listAdminAppeals(db: PrismaClient, query: AdminAppealsQuery) {
  const where: Prisma.ModerationAppealWhereInput = {
    ...(query.status ? { status: query.status } : {}),
    ...(query.q
      ? {
          OR: [
            { explanation: { contains: query.q, mode: "insensitive" } },
            { appellant: { username: { contains: query.q, mode: "insensitive" } } },
          ],
        }
      : {}),
  };
  const skip = (query.page - 1) * query.limit;

  const [total, rows] = await db.$transaction([
    db.moderationAppeal.count({ where }),
    db.moderationAppeal.findMany({
      where,
      orderBy: [{ status: "asc" }, { createdAt: "desc" }],
      skip,
      take: query.limit,
      include: {
        appellant: {
          select: { id: true, username: true, displayName: true, status: true },
        },
        moderationAction: {
          select: {
            id: true,
            actorId: true,
            actionType: true,
            targetType: true,
            targetRef: true,
            reason: true,
            createdAt: true,
            actor: { select: { id: true, username: true, displayName: true, role: true } },
          },
        },
        restriction: {
          select: { id: true, type: true, expiresAt: true, revokedAt: true },
        },
        resolvedBy: {
          select: { id: true, username: true, displayName: true, role: true },
        },
      },
    }),
  ]);

  const totalPages = Math.max(1, Math.ceil(total / query.limit));
  return {
    items: rows.map((row) => ({
      id: row.id,
      status: row.status,
      explanation: row.explanation,
      additionalInfo: row.additionalInfo,
      resolutionNote: row.resolutionNote,
      appellant: row.appellant,
      moderationAction: {
        ...row.moderationAction,
        createdAt: row.moderationAction.createdAt.toISOString(),
      },
      restriction: row.restriction
        ? {
            id: row.restriction.id,
            type: row.restriction.type,
            expiresAt: row.restriction.expiresAt?.toISOString() ?? null,
            revokedAt: row.restriction.revokedAt?.toISOString() ?? null,
          }
        : null,
      resolvedBy: row.resolvedBy,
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

export async function resolveAdminAppeal(
  db: PrismaClient,
  appealId: string,
  actor: StaffActor,
  input: ResolveAppealInput,
  requestId?: string
) {
  return db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "public"."ModerationAppeal" WHERE id = ${appealId}::uuid FOR UPDATE`;

    const appeal = await tx.moderationAppeal.findUnique({
      where: { id: appealId },
      include: {
        moderationAction: {
          select: {
            id: true,
            actorId: true,
            targetType: true,
            targetRef: true,
            targetUserId: true,
            actionType: true,
          },
        },
      },
    });
    if (!appeal) {
      throw new AppError(404, "APPEAL_NOT_FOUND", "Appeal not found.");
    }
    if (appeal.status === "APPROVED" || appeal.status === "REJECTED") {
      throw new AppError(409, "APPEAL_ALREADY_RESOLVED", "This appeal has already been decided.");
    }
    if (appeal.moderationAction.actorId === actor.id && actor.role !== "SUPER_ADMIN") {
      throw new AppError(
        403,
        "SELF_APPEAL_REVIEW_FORBIDDEN",
        "Appeals should be reviewed by a different staff member than the original issuer."
      );
    }

    const now = new Date();
    if (input.decision === "APPROVED") {
      const targetUserId = appeal.appellantId;

      if (
        appeal.moderationAction.actionType === "RESTRICT_ACCOUNT" ||
        appeal.moderationAction.actionType === "SUSPEND_ACCOUNT"
      ) {
        await tx.accountRestriction.updateMany({
          where: {
            moderationActionId: appeal.moderationAction.id,
            revokedAt: null,
          },
          data: {
            revokedAt: now,
            revokedById: actor.id,
            revocationReason: input.resolutionNote.slice(0, 500),
          },
        });

        const remainingSuspensions = await tx.accountRestriction.count({
          where: {
            userId: targetUserId,
            type: "FULL_SUSPENSION",
            revokedAt: null,
            OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
          },
        });
        if (remainingSuspensions === 0) {
          const updatedUser = await tx.user.updateMany({
            where: { id: targetUserId, status: "SUSPENDED" },
            data: { status: "ACTIVE" },
          });
          if (updatedUser.count > 0) {
            await tx.moderationAction.create({
              data: {
                actorId: actor.id,
                targetType: "USER",
                targetRef: targetUserId,
                targetUserId,
                actionType: "REACTIVATE_ACCOUNT",
                reason: `Appeal approved: ${input.resolutionNote}`.slice(0, 500),
              },
            });
            await recordNotificationEvent(tx, {
              eventType: "ACCOUNT_REACTIVATED",
              payload: { recipientId: targetUserId, noticeKey: `appeal-react:${appeal.id}` },
              dedupKey: `account-reactivate:${appeal.id}`,
            });
          }
        }
      } else if (
        appeal.moderationAction.actionType === "HIDE_CONTENT" &&
        appeal.moderationAction.targetType !== "USER" &&
        appeal.moderationAction.targetType !== "MESSAGE"
      ) {
        await applyContentModerationTx(tx, {
          actor,
          targetType: appeal.moderationAction.targetType,
          targetRef: appeal.moderationAction.targetRef,
          decision: "RESTORE",
          reason: `Appeal approved: ${input.resolutionNote}`.slice(0, 500),
          requestId,
        });
      }
    }

    const updated = await tx.moderationAppeal.update({
      where: { id: appealId },
      data: {
        status: input.decision,
        resolutionNote: input.resolutionNote,
        resolvedById: input.decision === "INFO_REQUESTED" ? null : actor.id,
        resolvedAt: input.decision === "INFO_REQUESTED" ? null : now,
      },
      select: { id: true, status: true, resolutionNote: true, resolvedAt: true },
    });

    await recordNotificationEvent(tx, {
      eventType: "APPEAL_UPDATED",
      payload: {
        recipientId: appeal.appellantId,
        appealStatus: updated.status,
        noticeKey: `appeal:${appeal.id}:${updated.status}`,
      },
      dedupKey: `appeal-update:${appeal.id}:${now.getTime()}`,
    });

    await recordAdminAuditLog(tx, {
      actorId: actor.id,
      action:
        input.decision === "INFO_REQUESTED" ? "APPEAL_INFO_REQUESTED" : "APPEAL_RESOLVED",
      targetType: "APPEAL",
      targetRef: appealId,
      metadata: {
        decision: input.decision,
        moderationActionId: appeal.moderationAction.id,
      },
      requestId,
    });

    return {
      id: updated.id,
      status: updated.status,
      resolutionNote: updated.resolutionNote,
      resolvedAt: updated.resolvedAt?.toISOString() ?? null,
    };
  });
}
