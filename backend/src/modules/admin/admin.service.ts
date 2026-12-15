import { Prisma, type PrismaClient } from "../../generated/prisma/client.ts";
import { AppError } from "../../lib/http-error.ts";
import { assertCanActOnUser, checkStaffActor, lockPlatformAccounts, protectLastSuperAdmin, recordAdminAuditLog } from "../auth/admin.ts";
import { applyUserRestrictionTx, type StaffActor } from "../moderation/moderation.shared.ts";
import { recordNotificationEvent } from "../notifications/notifications.events.ts";
import type {
  AdminCommunitiesQuery,
  AdminExperiencesQuery,
  AdminUsersQuery,
  AuditLogsQuery,
  CreateCategoryInput,
  CreateLocationInput,
  OverviewQuery,
  ReactivateUserInput,
  RestrictUserInput,
  UpdateCategoryInput,
  UpdateLocationInput,
  UpdateUserRoleInput,
} from "./admin.validation.ts";

export async function getAdminOverview(db: PrismaClient, query: OverviewQuery) {
  const now = new Date();
  const windowStart = new Date(now.getTime() - query.days * 24 * 60 * 60 * 1000);

  const [
    totalUsers,
    activeStatusUsers,
    suspendedUsers,
    newRegistrations,
    publishedExperiences,
    upcomingExperiences,
    confirmedParticipations,
    activeCommunities,
    activeCommunityMemberships,
    openReports,
    inReviewReports,
    pendingAppeals,
    recentActions,
    dailyRegistrationRows,
  ] = await Promise.all([
    db.user.count(),
    db.user.count({ where: { status: "ACTIVE" } }),
    db.user.count({ where: { status: "SUSPENDED" } }),
    db.user.count({ where: { createdAt: { gte: windowStart } } }),
    db.experience.count({ where: { status: "PUBLISHED", moderationStatus: "VISIBLE" } }),
    db.experience.count({
      where: {
        status: "PUBLISHED",
        moderationStatus: "VISIBLE",
        startsAt: { gt: now },
      },
    }),
    db.experienceParticipant.count({ where: { status: "CONFIRMED" } }),
    db.community.count({ where: { status: "ACTIVE", moderationStatus: "VISIBLE" } }),
    db.communityMember.count({ where: { status: "ACTIVE" } }),
    db.report.count({ where: { status: "OPEN" } }),
    db.report.count({ where: { status: "IN_REVIEW" } }),
    db.moderationAppeal.count({
      where: { status: { in: ["OPEN", "IN_REVIEW", "INFO_REQUESTED"] } },
    }),
    db.moderationAction.findMany({
      orderBy: [{ createdAt: "desc" }],
      take: 8,
      include: {
        actor: { select: { id: true, username: true, displayName: true, role: true } },
        targetUser: { select: { id: true, username: true, displayName: true } },
      },
    }),
    db.$queryRaw<Array<{ day: Date; count: number }>>`
      SELECT DATE_TRUNC('day', "createdAt") AS day, COUNT(*)::int AS count
      FROM "public"."User"
      WHERE "createdAt" >= ${windowStart}
      GROUP BY 1
      ORDER BY 1 ASC
    `,
  ]);

  return {
    windowDays: query.days,
    metrics: {
      totalUsers,
      activeAccountStatusUsers: activeStatusUsers,
      suspendedUsers,
      newRegistrations,
      publishedExperiences,
      upcomingExperiences,
      confirmedParticipations,
      activeCommunities,
      activeCommunityMemberships,
      openReports,
      inReviewReports,
      pendingAppeals,
    },
    registrationsByDay: dailyRegistrationRows.map((r) => ({
      date: r.day.toISOString().slice(0, 10),
      count: r.count,
    })),
    recentModerationActions: recentActions.map((a) => ({
      id: a.id,
      actionType: a.actionType,
      targetType: a.targetType,
      targetRef: a.targetRef,
      reason: a.reason,
      actor: a.actor,
      targetUser: a.targetUser,
      createdAt: a.createdAt.toISOString(),
    })),
  };
}

export async function listAdminUsers(db: PrismaClient, query: AdminUsersQuery) {
  const where: Prisma.UserWhereInput = {
    ...(query.status ? { status: query.status } : {}),
    ...(query.role ? { role: query.role } : {}),
    ...(query.q
      ? {
          OR: [
            { username: { contains: query.q, mode: "insensitive" } },
            { displayName: { contains: query.q, mode: "insensitive" } },
          ],
        }
      : {}),
  };

  const skip = (query.page - 1) * query.limit;
  const [total, rows] = await db.$transaction([
    db.user.count({ where }),
    db.user.findMany({
      where,
      orderBy: [{ createdAt: "desc" }],
      skip,
      take: query.limit,
      select: {
        id: true,
        username: true,
        displayName: true,
        profileImageUrl: true,
        role: true,
        status: true,
        onboardingComplete: true,
        location: { select: { id: true, name: true, district: true } },
        createdAt: true,
        _count: {
          select: {
            hostedExperiences: true,
            participations: { where: { status: "CONFIRMED" } },
            communityMembers: { where: { status: "ACTIVE" } },
            reportsAgainstUser: true,
            accountRestrictions: {
              where: {
                revokedAt: null,
                OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
              },
            },
          },
        },
      },
    }),
  ]);

  const totalPages = Math.max(1, Math.ceil(total / query.limit));
  return {
    items: rows.map((u) => ({
      id: u.id,
      username: u.username,
      displayName: u.displayName,
      profileImageUrl: u.profileImageUrl,
      role: u.role,
      status: u.status,
      onboardingComplete: u.onboardingComplete,
      location: u.location,
      counts: {
        hostedExperiences: u._count.hostedExperiences,
        confirmedParticipations: u._count.participations,
        activeCommunities: u._count.communityMembers,
        reportsReceived: u._count.reportsAgainstUser,
        activeRestrictions: u._count.accountRestrictions,
      },
      createdAt: u.createdAt.toISOString(),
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

export async function getAdminUserDetail(db: PrismaClient, userId: string) {
  const user = await db.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      username: true,
      displayName: true,
      bio: true,
      profileImageUrl: true,
      role: true,
      status: true,
      onboardingComplete: true,
      location: { select: { id: true, name: true, district: true, state: true } },
      createdAt: true,
      updatedAt: true,
      _count: {
        select: {
          hostedExperiences: true,
          participations: true,
          ownedCommunities: true,
          communityMembers: { where: { status: "ACTIVE" } },
          reportsAgainstUser: true,
          appealsSubmitted: true,
        },
      },
      accountRestrictions: {
        orderBy: [{ createdAt: "desc" }],
        take: 25,
        include: {
          issuedBy: { select: { id: true, username: true, displayName: true, role: true } },
          revokedBy: { select: { id: true, username: true, displayName: true, role: true } },
        },
      },
      moderationTargeted: {
        orderBy: [{ createdAt: "desc" }],
        take: 25,
        include: {
          actor: { select: { id: true, username: true, displayName: true, role: true } },
        },
      },
    },
  });

  if (!user) {
    throw new AppError(404, "USER_NOT_FOUND", "User not found.");
  }

  const now = Date.now();
  return {
    id: user.id,
    username: user.username,
    displayName: user.displayName,
    bio: user.bio,
    profileImageUrl: user.profileImageUrl,
    role: user.role,
    status: user.status,
    onboardingComplete: user.onboardingComplete,
    location: user.location,
    counts: user._count,
    restrictions: user.accountRestrictions.map((r) => ({
      id: r.id,
      type: r.type,
      reason: r.reason,
      effectiveAt: r.effectiveAt.toISOString(),
      expiresAt: r.expiresAt?.toISOString() ?? null,
      revokedAt: r.revokedAt?.toISOString() ?? null,
      revocationReason: r.revocationReason,
      isActive: !r.revokedAt && (!r.expiresAt || r.expiresAt.getTime() > now),
      issuedBy: r.issuedBy,
      revokedBy: r.revokedBy,
    })),
    moderationHistory: user.moderationTargeted.map((m) => ({
      id: m.id,
      actionType: m.actionType,
      targetType: m.targetType,
      targetRef: m.targetRef,
      reason: m.reason,
      internalNote: m.internalNote,
      restrictionExpiresAt: m.restrictionExpiresAt?.toISOString() ?? null,
      actor: m.actor,
      createdAt: m.createdAt.toISOString(),
    })),
    createdAt: user.createdAt.toISOString(),
    updatedAt: user.updatedAt.toISOString(),
  };
}

export async function restrictUserAccount(
  db: PrismaClient,
  targetUserId: string,
  actor: StaffActor,
  input: RestrictUserInput,
  requestId?: string
) {
  return db.$transaction(async (tx) => {
    const expiresAt = input.expiresAt ? new Date(input.expiresAt) : null;
    const { restriction, moderationAction } = await applyUserRestrictionTx(tx, {
      actor,
      targetUserId,
      restrictionType: input.type,
      reason: input.reason,
      internalNote: input.internalNote ?? null,
      expiresAt,
      reportId: input.reportId ?? null,
      requestId,
    });

    return {
      restrictionId: restriction.id,
      moderationActionId: moderationAction.id,
      type: restriction.type,
      expiresAt: restriction.expiresAt?.toISOString() ?? null,
    };
  });
}

export async function reactivateOrRevokeRestriction(
  db: PrismaClient,
  targetUserId: string,
  actor: StaffActor,
  input: ReactivateUserInput,
  requestId?: string
) {
  return db.$transaction(async (tx) => {
    await lockPlatformAccounts(tx);
    await checkStaffActor(tx, actor);
    const target = await tx.user.findUnique({
      where: { id: targetUserId },
      select: { id: true, role: true, status: true },
    });
    if (!target) {
      throw new AppError(404, "USER_NOT_FOUND", "User not found.");
    }

    assertCanActOnUser(actor, { id: target.id, role: target.role });

    const now = new Date();
    const activeRestrictions = await tx.accountRestriction.findMany({
      where: {
        userId: target.id,
        revokedAt: null,
        OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
        ...(input.restrictionId ? { id: input.restrictionId } : {}),
      },
      select: { id: true, type: true },
    });

    if (input.restrictionId && activeRestrictions.length === 0) {
      throw new AppError(404, "RESTRICTION_NOT_FOUND", "Active restriction not found.");
    }

    if (activeRestrictions.length > 0) {
      await tx.accountRestriction.updateMany({
        where: { id: { in: activeRestrictions.map((r) => r.id) }, revokedAt: null },
        data: {
          revokedAt: now,
          revokedById: actor.id,
          revocationReason: input.reason,
        },
      });
    }

    const remainingFullSuspension = await tx.accountRestriction.count({
      where: {
        userId: target.id,
        type: "FULL_SUSPENSION",
        revokedAt: null,
        OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
      },
    });

    let nextStatus = target.status;
    if (remainingFullSuspension === 0 && target.status !== "ACTIVE") {
      await tx.user.update({
        where: { id: target.id },
        data: { status: "ACTIVE" },
      });
      nextStatus = "ACTIVE";
    }

    const modAction = await tx.moderationAction.create({
      data: {
        actorId: actor.id,
        targetType: "USER",
        targetRef: target.id,
        targetUserId: target.id,
        actionType: "REACTIVATE_ACCOUNT",
        reason: input.reason,
        previousState: { status: target.status },
        resultingState: {
          status: nextStatus,
          revokedRestrictionIds: activeRestrictions.map((r) => r.id),
        },
      },
    });

    await recordNotificationEvent(tx, {
      eventType: "ACCOUNT_REACTIVATED",
      payload: {
        recipientId: target.id,
        noticeKey: `reactivate:${modAction.id}`,
      },
      dedupKey: `account-reactivate:${modAction.id}`,
    });

    await recordAdminAuditLog(tx, {
      actorId: actor.id,
      action: "ACCOUNT_REACTIVATED",
      targetType: "USER",
      targetRef: target.id,
      metadata: {
        reason: input.reason,
        revokedCount: activeRestrictions.length,
        resultingStatus: nextStatus,
      },
      requestId,
    });

    return {
      userId: target.id,
      status: nextStatus,
      revokedCount: activeRestrictions.length,
    };
  });
}

export async function updatePlatformUserRole(
  db: PrismaClient,
  targetUserId: string,
  actor: StaffActor,
  input: UpdateUserRoleInput,
  requestId?: string
) {
  return db.$transaction(async (tx) => {
    await lockPlatformAccounts(tx);
    await checkStaffActor(tx, actor);

    const target = await tx.user.findUnique({
      where: { id: targetUserId },
      select: { id: true, role: true, status: true, username: true },
    });
    if (!target) {
      throw new AppError(404, "USER_NOT_FOUND", "User not found.");
    }

    assertCanActOnUser(actor, { id: target.id, role: target.role });

    if (input.role !== "SUPER_ADMIN") await protectLastSuperAdmin(tx, target);

    const updated = await tx.user.update({
      where: { id: target.id },
      data: { role: input.role },
      select: { id: true, username: true, role: true, status: true },
    });

    await recordAdminAuditLog(tx, {
      actorId: actor.id,
      action: "PLATFORM_ROLE_CHANGED",
      targetType: "USER",
      targetRef: target.id,
      metadata: {
        username: target.username,
        previousRole: target.role,
        resultingRole: updated.role,
        reason: input.reason,
      },
      requestId,
    });

    return updated;
  });
}

export async function listAdminExperiences(db: PrismaClient, query: AdminExperiencesQuery) {
  const where: Prisma.ExperienceWhereInput = {
    ...(query.status ? { status: query.status } : {}),
    ...(query.moderationStatus ? { moderationStatus: query.moderationStatus } : {}),
    ...(query.categoryId ? { categoryId: query.categoryId } : {}),
    ...(query.locationId ? { locationId: query.locationId } : {}),
    ...(query.q
      ? {
          OR: [
            { title: { contains: query.q, mode: "insensitive" } },
            { slug: { contains: query.q, mode: "insensitive" } },
            { destination: { contains: query.q, mode: "insensitive" } },
            { host: { username: { contains: query.q, mode: "insensitive" } } },
          ],
        }
      : {}),
  };

  const skip = (query.page - 1) * query.limit;
  const [total, rows] = await db.$transaction([
    db.experience.count({ where }),
    db.experience.findMany({
      where,
      orderBy: [{ updatedAt: "desc" }],
      skip,
      take: query.limit,
      select: {
        id: true,
        slug: true,
        title: true,
        type: true,
        status: true,
        moderationStatus: true,
        moderatedAt: true,
        moderationReason: true,
        startsAt: true,
        category: { select: { id: true, name: true } },
        location: { select: { id: true, name: true } },
        host: { select: { id: true, username: true, displayName: true, status: true } },
        _count: {
          select: {
            participants: { where: { status: "CONFIRMED" } },
            reports: true,
          },
        },
        createdAt: true,
      },
    }),
  ]);

  const totalPages = Math.max(1, Math.ceil(total / query.limit));
  return {
    items: rows.map((row) => ({
      ...row,
      startsAt: row.startsAt?.toISOString() ?? null,
      moderatedAt: row.moderatedAt?.toISOString() ?? null,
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

export async function listAdminCommunities(db: PrismaClient, query: AdminCommunitiesQuery) {
  const where: Prisma.CommunityWhereInput = {
    ...(query.status ? { status: query.status } : {}),
    ...(query.moderationStatus ? { moderationStatus: query.moderationStatus } : {}),
    ...(query.categoryId ? { categoryId: query.categoryId } : {}),
    ...(query.locationId ? { locationId: query.locationId } : {}),
    ...(query.q
      ? {
          OR: [
            { name: { contains: query.q, mode: "insensitive" } },
            { slug: { contains: query.q, mode: "insensitive" } },
            { owner: { username: { contains: query.q, mode: "insensitive" } } },
          ],
        }
      : {}),
  };

  const skip = (query.page - 1) * query.limit;
  const [total, rows] = await db.$transaction([
    db.community.count({ where }),
    db.community.findMany({
      where,
      orderBy: [{ updatedAt: "desc" }],
      skip,
      take: query.limit,
      select: {
        id: true,
        slug: true,
        name: true,
        visibility: true,
        status: true,
        moderationStatus: true,
        moderatedAt: true,
        moderationReason: true,
        category: { select: { id: true, name: true } },
        location: { select: { id: true, name: true } },
        owner: { select: { id: true, username: true, displayName: true, status: true } },
        _count: {
          select: {
            members: { where: { status: "ACTIVE" } },
            reports: true,
          },
        },
        createdAt: true,
      },
    }),
  ]);

  const totalPages = Math.max(1, Math.ceil(total / query.limit));
  return {
    items: rows.map((row) => ({
      ...row,
      moderatedAt: row.moderatedAt?.toISOString() ?? null,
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

export async function listAdminAuditLogs(db: PrismaClient, query: AuditLogsQuery) {
  const createdAtFilter: Prisma.DateTimeFilter<"AdminAuditLog"> = {};
  if (query.from) createdAtFilter.gte = new Date(query.from);
  if (query.to) createdAtFilter.lte = new Date(query.to);

  const where: Prisma.AdminAuditLogWhereInput = {
    ...(query.actorId ? { actorId: query.actorId } : {}),
    ...(query.action ? { action: query.action } : {}),
    ...(query.targetType ? { targetType: query.targetType } : {}),
    ...(Object.keys(createdAtFilter).length > 0 ? { createdAt: createdAtFilter } : {}),
  };

  const skip = (query.page - 1) * query.limit;
  const [total, rows] = await db.$transaction([
    db.adminAuditLog.count({ where }),
    db.adminAuditLog.findMany({
      where,
      orderBy: [{ createdAt: "desc" }],
      skip,
      take: query.limit,
      include: {
        actor: { select: { id: true, username: true, displayName: true, role: true } },
      },
    }),
  ]);

  const totalPages = Math.max(1, Math.ceil(total / query.limit));
  return {
    items: rows.map((row) => ({
      id: row.id,
      action: row.action,
      targetType: row.targetType,
      targetRef: row.targetRef,
      metadata: row.metadata,
      requestId: row.requestId,
      actor: row.actor,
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

export async function listAdminCategories(db: PrismaClient) {
  return db.category.findMany({
    orderBy: [{ displayOrder: "asc" }, { name: "asc" }],
    include: {
      _count: { select: { experiences: true, communities: true } },
    },
  });
}

export async function createAdminCategory(
  db: PrismaClient,
  actorId: string,
  input: CreateCategoryInput,
  requestId?: string
) {
  try {
    return await db.$transaction(async (tx) => {
      const created = await tx.category.create({
        data: {
          name: input.name,
          slug: input.slug,
          description: input.description ?? null,
          displayOrder: input.displayOrder,
          isActive: input.isActive,
        },
        include: {
          _count: { select: { experiences: true, communities: true } },
        },
      });

      await recordAdminAuditLog(tx, {
        actorId,
        action: "CATEGORY_CREATED",
        targetType: "CATEGORY",
        targetRef: created.id,
        metadata: { name: created.name, slug: created.slug, isActive: created.isActive },
        requestId,
      });

      return created;
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      throw new AppError(409, "DUPLICATE_CATEGORY", "A category with this slug already exists.");
    }
    throw error;
  }
}

export async function updateAdminCategory(
  db: PrismaClient,
  categoryId: string,
  actorId: string,
  input: UpdateCategoryInput,
  requestId?: string
) {
  try {
    return await db.$transaction(async (tx) => {
      const existing = await tx.category.findUnique({ where: { id: categoryId } });
      if (!existing) {
        throw new AppError(404, "CATEGORY_NOT_FOUND", "Category not found.");
      }

      const updated = await tx.category.update({
        where: { id: categoryId },
        data: {
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.slug !== undefined ? { slug: input.slug } : {}),
          ...(input.description !== undefined ? { description: input.description } : {}),
          ...(input.displayOrder !== undefined ? { displayOrder: input.displayOrder } : {}),
          ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
        },
        include: {
          _count: { select: { experiences: true, communities: true } },
        },
      });

      await recordAdminAuditLog(tx, {
        actorId,
        action: "CATEGORY_UPDATED",
        targetType: "CATEGORY",
        targetRef: updated.id,
        metadata: {
          previousActive: existing.isActive,
          isActive: updated.isActive,
          slug: updated.slug,
        },
        requestId,
      });

      return updated;
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      throw new AppError(409, "DUPLICATE_CATEGORY", "A category with this slug already exists.");
    }
    throw error;
  }
}

export async function listAdminLocations(db: PrismaClient) {
  return db.location.findMany({
    orderBy: [{ isActive: "desc" }, { name: "asc" }],
    include: {
      _count: { select: { users: true, experiences: true, communities: true } },
    },
  });
}

export async function createAdminLocation(
  db: PrismaClient,
  actorId: string,
  input: CreateLocationInput,
  requestId?: string
) {
  try {
    return await db.$transaction(async (tx) => {
      const created = await tx.location.create({
        data: {
          name: input.name,
          district: input.district,
          state: input.state,
          country: input.country,
          latitude: input.latitude ?? null,
          longitude: input.longitude ?? null,
          isActive: input.isActive,
        },
        include: {
          _count: { select: { users: true, experiences: true, communities: true } },
        },
      });

      await recordAdminAuditLog(tx, {
        actorId,
        action: "LOCATION_CREATED",
        targetType: "LOCATION",
        targetRef: created.id,
        metadata: {
          name: created.name,
          district: created.district,
          state: created.state,
          isActive: created.isActive,
        },
        requestId,
      });

      return created;
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      throw new AppError(409, "DUPLICATE_LOCATION", "This town/district entry already exists.");
    }
    throw error;
  }
}

export async function updateAdminLocation(
  db: PrismaClient,
  locationId: string,
  actorId: string,
  input: UpdateLocationInput,
  requestId?: string
) {
  try {
    return await db.$transaction(async (tx) => {
      const existing = await tx.location.findUnique({ where: { id: locationId } });
      if (!existing) {
        throw new AppError(404, "LOCATION_NOT_FOUND", "Location not found.");
      }

      const updated = await tx.location.update({
        where: { id: locationId },
        data: {
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.district !== undefined ? { district: input.district } : {}),
          ...(input.state !== undefined ? { state: input.state } : {}),
          ...(input.country !== undefined ? { country: input.country } : {}),
          ...(input.latitude !== undefined ? { latitude: input.latitude } : {}),
          ...(input.longitude !== undefined ? { longitude: input.longitude } : {}),
          ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
        },
        include: {
          _count: { select: { users: true, experiences: true, communities: true } },
        },
      });

      await recordAdminAuditLog(tx, {
        actorId,
        action: "LOCATION_UPDATED",
        targetType: "LOCATION",
        targetRef: updated.id,
        metadata: {
          previousActive: existing.isActive,
          isActive: updated.isActive,
          name: updated.name,
        },
        requestId,
      });

      return updated;
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      throw new AppError(409, "DUPLICATE_LOCATION", "This town/district entry already exists.");
    }
    throw error;
  }
}
