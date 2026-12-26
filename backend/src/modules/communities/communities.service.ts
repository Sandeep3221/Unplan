import { randomBytes } from "node:crypto";
import type {
  CommunityMembershipStatus,
  CommunityRole,
  Prisma,
  PrismaClient,
} from "../../generated/prisma/client.ts";
import { AppError } from "../../lib/http-error.ts";
import { processCoverImage, processImage } from "../../lib/image.ts";
import {
  buildCommunityAvatarKey,
  buildCommunityCoverKey,
  deleteCoverImage,
  getCoverImage,
  imageVersion,
  putCoverImage,
  versionedImageUrl,
  type ObjectStorage,
} from "../../lib/storage.ts";
import { recordNotificationEvent } from "../notifications/notifications.events.ts";
import { assertNoActiveRestriction } from "../moderation/restrictions.ts";
import type { CoverImageQuery } from "../experiences/experiences.validation.ts";
import type {
  CommunityListQuery,
  CreateCommunityInput,
  MembersListQuery,
  MyCommunitiesQuery,
  UpdateCommunityInput,
  UpdateMemberRoleInput,
} from "./communities.validation.ts";

export const communityInclude = {
  category: { select: { id: true, name: true, slug: true } },
  location: { select: { id: true, name: true, district: true, state: true, country: true } },
  owner: { select: { username: true, displayName: true, profileImageUrl: true } },
  _count: {
    select: {
      members: { where: { status: "ACTIVE" } },
    },
  },
} as const;

export type CommunityRow = Prisma.CommunityGetPayload<{ include: typeof communityInclude }>;

const communitySummarySelect = {
  id: true, slug: true, name: true, description: true, visibility: true, status: true,
  avatarStorageKey: true, coverStorageKey: true, createdAt: true, updatedAt: true,
  category: communityInclude.category, location: communityInclude.location, _count: communityInclude._count,
} as const satisfies Prisma.CommunitySelect;

type CommunitySummaryRow = Prisma.CommunityGetPayload<{ select: typeof communitySummarySelect }>;

interface ViewerMembershipSummary {
  role: CommunityRole | null;
  status: CommunityMembershipStatus | null;
  pendingRequestCount?: number;
}

function makeCommunitySlug(name: string): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 72);
  const suffix = randomBytes(3).toString("hex");
  return `${base || "community"}-${suffix}`;
}

async function assertReferences(db: PrismaClient, categoryId?: string, locationId?: string) {
  if (categoryId) {
    const category = await db.category.findUnique({
      where: { id: categoryId },
      select: { id: true, isActive: true },
    });
    if (!category || !category.isActive) {
      throw new AppError(400, "INVALID_CATEGORY", "Choose an active category.");
    }
  }
  if (locationId) {
    const location = await db.location.findUnique({
      where: { id: locationId },
      select: { id: true, isActive: true },
    });
    if (!location || !location.isActive) {
      throw new AppError(400, "INVALID_LOCATION", "Choose an active location.");
    }
  }
}

export function toCommunitySummaryDto(
  row: CommunitySummaryRow,
  membership?: ViewerMembershipSummary
) {
  const canViewImages = row.visibility === "PUBLIC" || membership?.status === "ACTIVE";
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    description: row.description,
    visibility: row.visibility,
    status: row.status,
    category: row.category,
    location: row.location,
    activeMemberCount: row._count.members,
    avatarUrl: canViewImages && row.avatarStorageKey
      ? versionedImageUrl(`/api/v1/communities/${row.id}/avatar`, row.avatarStorageKey)
      : null,
    coverUrl: canViewImages && row.coverStorageKey
      ? versionedImageUrl(`/api/v1/communities/${row.id}/cover`, row.coverStorageKey)
      : null,
    myRole: membership?.role ?? null,
    myMembershipStatus: membership?.status ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function toCommunityDetailDto(
  row: CommunityRow,
  membership?: ViewerMembershipSummary
) {
  const isActiveMember = membership?.status === "ACTIVE";
  const isAuthorizedFull = row.visibility === "PUBLIC" || isActiveMember;
  const role = isActiveMember ? membership?.role ?? null : null;

  return {
    ...toCommunitySummaryDto(row, membership),
    isPreviewOnly: !isAuthorizedFull,
    guidelines: isAuthorizedFull ? row.guidelines : null,
    owner: isAuthorizedFull ? row.owner : null,
    canPost: isActiveMember && row.status === "ACTIVE",
    canModerate: isActiveMember && (role === "OWNER" || role === "MODERATOR"),
    canManageSettings: isActiveMember && role === "OWNER",
    pendingRequestCount:
      isActiveMember && (role === "OWNER" || role === "MODERATOR")
        ? (membership?.pendingRequestCount ?? 0)
        : undefined,
  };
}

export async function getMembershipForUser(
  db: PrismaClient,
  communityId: string,
  userId?: string
) {
  if (!userId) return null;
  return db.communityMember.findUnique({
    where: { communityId_userId: { communityId, userId } },
  });
}

export async function createCommunity(
  db: PrismaClient,
  ownerId: string,
  input: CreateCommunityInput
) {
  await assertNoActiveRestriction(db, ownerId, "COMMUNITY_RESTRICTION", "create communities");
  await assertReferences(db, input.categoryId, input.locationId);
  const now = new Date();

  const created = await db.$transaction(async (tx) => {
    const community = await tx.community.create({
      data: {
        ownerId,
        categoryId: input.categoryId,
        locationId: input.locationId,
        name: input.name,
        slug: makeCommunitySlug(input.name),
        description: input.description,
        guidelines: input.guidelines ?? null,
        visibility: input.visibility,
        status: "ACTIVE",
      },
    });

    await tx.communityMember.create({
      data: {
        communityId: community.id,
        userId: ownerId,
        role: "OWNER",
        status: "ACTIVE",
        joinedAt: now,
        decidedAt: now,
      },
    });

    return tx.community.findUniqueOrThrow({
      where: { id: community.id },
      include: communityInclude,
    });
  });

  return toCommunityDetailDto(created, {
    role: "OWNER",
    status: "ACTIVE",
    pendingRequestCount: 0,
  });
}

export async function updateCommunity(
  db: PrismaClient,
  communityId: string,
  actorId: string,
  input: UpdateCommunityInput
) {
  await assertReferences(db, input.categoryId, input.locationId);

  const updated = await db.$transaction(async (tx) => {
    const existing = await tx.community.findUnique({
      where: { id: communityId },
      select: { id: true, ownerId: true, status: true, moderationStatus: true },
    });
    if (!existing) throw new AppError(404, "COMMUNITY_NOT_FOUND", "Community not found.");
    if (existing.moderationStatus === "HIDDEN") {
      throw new AppError(403, "CONTENT_MODERATED", "Moderated communities cannot be edited.");
    }
    if (existing.ownerId !== actorId) {
      throw new AppError(403, "FORBIDDEN", "Only the community owner can update settings.");
    }
    if (existing.status === "ARCHIVED") {
      throw new AppError(409, "COMMUNITY_ARCHIVED", "Archived communities cannot be updated.");
    }

    return tx.community.update({
      where: { id: communityId },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
        ...(input.categoryId !== undefined ? { categoryId: input.categoryId } : {}),
        ...(input.locationId !== undefined ? { locationId: input.locationId } : {}),
        ...(input.visibility !== undefined ? { visibility: input.visibility } : {}),
        ...(input.guidelines !== undefined ? { guidelines: input.guidelines } : {}),
      },
      include: communityInclude,
    });
  });

  const pendingRequestCount = await db.communityMember.count({
    where: { communityId, status: "PENDING" },
  });

  return toCommunityDetailDto(updated, {
    role: "OWNER",
    status: "ACTIVE",
    pendingRequestCount,
  });
}

export async function archiveCommunity(
  db: PrismaClient,
  communityId: string,
  actorId: string
) {
  const updated = await db.$transaction(async (tx) => {
    const existing = await tx.community.findUnique({
      where: { id: communityId },
      select: { id: true, ownerId: true, status: true, moderationStatus: true },
    });
    if (!existing) throw new AppError(404, "COMMUNITY_NOT_FOUND", "Community not found.");
    if (existing.moderationStatus === "HIDDEN") {
      throw new AppError(403, "CONTENT_MODERATED", "Moderated communities cannot be archived.");
    }
    if (existing.ownerId !== actorId) {
      throw new AppError(403, "FORBIDDEN", "Only the community owner can archive this community.");
    }
    if (existing.status === "ARCHIVED") {
      throw new AppError(409, "ALREADY_ARCHIVED", "This community is already archived.");
    }

    const archived = await tx.community.update({
      where: { id: communityId },
      data: { status: "ARCHIVED" },
      include: communityInclude,
    });
    await recordNotificationEvent(tx, {
      eventType: "COMMUNITY_ARCHIVED",
      payload: { actorId, communityId },
      dedupKey: `club-arch:${communityId}`,
    });
    await tx.conversation.updateMany({
      where: { communityId },
      data: { updatedAt: new Date() },
    });
    return archived;
  });

  return toCommunityDetailDto(updated, {
    role: "OWNER",
    status: "ACTIVE",
    pendingRequestCount: 0,
  });
}

export async function listCommunities(
  db: PrismaClient,
  query: CommunityListQuery,
  viewerUserId?: string
) {
  const where: Prisma.CommunityWhereInput = {
    status: "ACTIVE",
    moderationStatus: "VISIBLE",
    ...(query.locationId ? { locationId: query.locationId } : {}),
    ...(query.categoryId ? { categoryId: query.categoryId } : {}),
    ...(query.category ? { category: { slug: query.category, isActive: true } } : {}),
    ...(query.visibility ? { visibility: query.visibility } : {}),
    ...(query.q
      ? {
          OR: [
            { name: { contains: query.q, mode: "insensitive" } },
            { description: { contains: query.q, mode: "insensitive" } },
          ],
        }
      : {}),
  };

  const orderBy: Prisma.CommunityOrderByWithRelationInput[] =
    query.sort === "newest"
      ? [{ createdAt: "desc" }]
      : [{ members: { _count: "desc" } }, { createdAt: "desc" }];

  const skip = (query.page - 1) * query.limit;

  const pageRows = await db.community.findMany({
    where, select: communitySummarySelect, orderBy, skip, take: query.limit + 1,
  });
  const rows = pageRows.slice(0, query.limit);

  const [total, memberships] = await Promise.all([
    pageRows.length <= query.limit && (pageRows.length > 0 || skip === 0)
      ? skip + pageRows.length
      : db.community.count({ where }),
    viewerUserId && rows.length ? db.communityMember.findMany({
      where: { userId: viewerUserId, communityId: { in: rows.map((row) => row.id) } },
      select: { communityId: true, role: true, status: true },
    }) : [],
  ]);
  const membershipMap = new Map(memberships.map((membership) => [membership.communityId, membership]));

  const totalPages = Math.max(1, Math.ceil(total / query.limit));

  return {
    items: rows.map((row) => {
      const m = membershipMap.get(row.id);
      return toCommunitySummaryDto(
        row,
        viewerUserId ? { role: m?.role ?? null, status: m?.status ?? null } : undefined
      );
    }),
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages,
      hasMore: query.page < totalPages,
    },
  };
}

export async function listMyCommunities(
  db: PrismaClient,
  userId: string,
  query: MyCommunitiesQuery
) {
  const statusFilter: CommunityMembershipStatus[] =
    query.filter === "pending"
      ? ["PENDING"]
      : query.filter === "all"
        ? ["ACTIVE", "PENDING"]
        : ["ACTIVE"];

  const roleFilter: CommunityRole[] | undefined =
    query.filter === "owned"
      ? ["OWNER"]
      : query.filter === "moderating"
        ? ["OWNER", "MODERATOR"]
        : query.filter === "joined"
          ? ["MEMBER"]
          : undefined;

  const memberships = await db.communityMember.findMany({
    where: {
      userId,
      status: { in: statusFilter },
      community: { moderationStatus: "VISIBLE" },
      ...(roleFilter ? { role: { in: roleFilter } } : {}),
    },
    orderBy: [{ updatedAt: "desc" }],
    include: {
      community: {
        include: communityInclude,
      },
    },
  });

  const manageableIds = memberships
    .filter((m) => m.status === "ACTIVE" && (m.role === "OWNER" || m.role === "MODERATOR"))
    .map((m) => m.communityId);

  const pendingCounts = manageableIds.length
    ? await db.communityMember.groupBy({
        by: ["communityId"],
        where: { communityId: { in: manageableIds }, status: "PENDING" },
        _count: { _all: true },
      })
    : [];

  const pendingMap = new Map(pendingCounts.map((row) => [row.communityId, row._count._all]));

  return memberships.map((m) => ({
    ...toCommunitySummaryDto(m.community, { role: m.role, status: m.status }),
    pendingRequestCount:
      m.status === "ACTIVE" && (m.role === "OWNER" || m.role === "MODERATOR")
        ? (pendingMap.get(m.communityId) ?? 0)
        : undefined,
  }));
}

export async function getCommunityBySlug(
  db: PrismaClient,
  slug: string,
  viewerUserId?: string
) {
  const row = await db.community.findUnique({
    where: { slug },
    include: communityInclude,
  });
  if (!row || row.moderationStatus === "HIDDEN") {
    throw new AppError(404, "COMMUNITY_NOT_FOUND", "Community not found.");
  }

  const membership = await getMembershipForUser(db, row.id, viewerUserId);
  const canModerate =
    membership?.status === "ACTIVE" &&
    (membership.role === "OWNER" || membership.role === "MODERATOR");

  const pendingRequestCount = canModerate
    ? await db.communityMember.count({
        where: { communityId: row.id, status: "PENDING" },
      })
    : undefined;

  return toCommunityDetailDto(
    row,
    membership
      ? {
          role: membership.role,
          status: membership.status,
          pendingRequestCount,
        }
      : undefined
  );
}

export async function joinCommunity(
  db: PrismaClient,
  communityId: string,
  userId: string,
  message?: string | null
) {
  await assertNoActiveRestriction(db, userId, "COMMUNITY_RESTRICTION", "join communities");
  return db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "public"."Community" WHERE id = ${communityId}::uuid FOR UPDATE`;

    const community = await tx.community.findUnique({
      where: { id: communityId },
      include: communityInclude,
    });
    if (!community || community.moderationStatus === "HIDDEN") {
      throw new AppError(404, "COMMUNITY_NOT_FOUND", "Community not found.");
    }
    if (community.status === "ARCHIVED") {
      throw new AppError(409, "COMMUNITY_ARCHIVED", "Archived communities cannot accept new members.");
    }

    const existing = await tx.communityMember.findUnique({
      where: { communityId_userId: { communityId, userId } },
    });

    if (existing) {
      if (existing.status === "ACTIVE") {
        throw new AppError(409, "ALREADY_MEMBER", "You are already a member of this community.");
      }
      if (existing.status === "PENDING") {
        throw new AppError(
          409,
          "REQUEST_ALREADY_PENDING",
          "Your membership request is already pending review."
        );
      }
      if (existing.status === "REJECTED") {
        throw new AppError(
          403,
          "MEMBERSHIP_REJECTED",
          "You cannot rejoin automatically after your membership request was declined."
        );
      }
      if (existing.status === "REMOVED") {
        throw new AppError(
          403,
          "MEMBERSHIP_REMOVED",
          "You cannot rejoin after being removed from this community."
        );
      }
    }

    const now = new Date();
    const isPublic = community.visibility === "PUBLIC";
    const nextStatus: CommunityMembershipStatus = isPublic ? "ACTIVE" : "PENDING";
    const cleanMessage = isPublic ? null : (message ?? null);

    const record = existing
      ? await tx.communityMember.update({
          where: { id: existing.id },
          data: {
            role: "MEMBER",
            status: nextStatus,
            requestMessage: cleanMessage,
            requestedAt: now,
            joinedAt: isPublic ? now : null,
            decidedAt: isPublic ? now : null,
          },
        })
      : await tx.communityMember.create({
          data: {
            communityId,
            userId,
            role: "MEMBER",
            status: nextStatus,
            requestMessage: cleanMessage,
            requestedAt: now,
            joinedAt: isPublic ? now : null,
            decidedAt: isPublic ? now : null,
          },
        });

    const refreshed = await tx.community.findUniqueOrThrow({
      where: { id: communityId },
      include: communityInclude,
    });

    if (nextStatus === "PENDING") {
      await recordNotificationEvent(tx, {
        eventType: "COMMUNITY_JOIN_REQUESTED",
        payload: { actorId: userId, communityId },
        dedupKey: `club-req:${record.id}:${now.getTime()}`,
      });
    }

    return {
      membership: {
        id: record.id,
        role: record.role,
        status: record.status,
        requestedAt: record.requestedAt.toISOString(),
        joinedAt: record.joinedAt?.toISOString() ?? null,
      },
      community: toCommunityDetailDto(refreshed, {
        role: record.role,
        status: record.status,
      }),
    };
  });
}

export async function leaveCommunity(db: PrismaClient, communityId: string, userId: string) {
  return db.$transaction(async (tx) => {
    const community = await tx.community.findUnique({
      where: { id: communityId },
      select: { id: true, ownerId: true },
    });
    if (!community) throw new AppError(404, "COMMUNITY_NOT_FOUND", "Community not found.");

    const existing = await tx.communityMember.findUnique({
      where: { communityId_userId: { communityId, userId } },
    });
    if (!existing) {
      throw new AppError(404, "MEMBERSHIP_NOT_FOUND", "You are not a member of this community.");
    }
    if (existing.role === "OWNER" || community.ownerId === userId) {
      throw new AppError(
        409,
        "OWNER_CANNOT_LEAVE",
        "Community owners cannot leave without resolving ownership."
      );
    }
    if (existing.status !== "ACTIVE" && existing.status !== "PENDING") {
      throw new AppError(
        409,
        "INVALID_MEMBERSHIP_STATE",
        "Only active or pending memberships can be left or withdrawn."
      );
    }

    const now = new Date();
    const updated = await tx.communityMember.update({
      where: { id: existing.id },
      data: {
        status: "LEFT",
        role: "MEMBER",
        decidedAt: now,
      },
    });

    await tx.conversation.updateMany({
      where: {
        OR: [{ communityId }, { experience: { communityId } }],
      },
      data: { updatedAt: now },
    });

    return {
      id: updated.id,
      status: updated.status,
      role: updated.role,
    };
  });
}

export async function listCommunityMembers(
  db: PrismaClient,
  communityId: string,
  query: MembersListQuery,
  viewerUserId?: string
) {
  const community = await db.community.findUnique({
    where: { id: communityId },
    select: { id: true, visibility: true, status: true, moderationStatus: true },
  });
  if (!community || community.moderationStatus === "HIDDEN") {
    throw new AppError(404, "COMMUNITY_NOT_FOUND", "Community not found.");
  }

  const viewerMembership = await getMembershipForUser(db, communityId, viewerUserId);
  const viewerActive = viewerMembership?.status === "ACTIVE";
  const viewerModOrOwner =
    viewerActive &&
    (viewerMembership?.role === "OWNER" || viewerMembership?.role === "MODERATOR");

  if (community.visibility === "PRIVATE" && !viewerActive) {
    throw new AppError(
      403,
      "COMMUNITY_MEMBERSHIP_REQUIRED",
      "Only active members can view members of a private community."
    );
  }

  if (query.status !== "ACTIVE" && !viewerModOrOwner) {
    throw new AppError(
      403,
      "FORBIDDEN",
      "Only owners and moderators can view non-active or pending member records."
    );
  }

  const where = {
    communityId,
    status: query.status,
  };
  const skip = (query.page - 1) * query.limit;

  const [total, activeCount, pendingCount, rows] = await db.$transaction([
    db.communityMember.count({ where }),
    db.communityMember.count({ where: { communityId, status: "ACTIVE" } }),
    db.communityMember.count({ where: { communityId, status: "PENDING" } }),
    db.communityMember.findMany({
      where,
      orderBy:
        query.status === "ACTIVE"
          ? [{ role: "asc" }, { joinedAt: "asc" }]
          : [{ requestedAt: "asc" }],
      skip,
      take: query.limit,
      select: {
        id: true,
        role: true,
        status: true,
        requestMessage: true,
        requestedAt: true,
        joinedAt: true,
        user: {
          select: {
            username: true,
            displayName: true,
            profileImageUrl: true,
            location: { select: { name: true } },
          },
        },
      },
    }),
  ]);

  const totalPages = Math.max(1, Math.ceil(total / query.limit));

  return {
    communityId,
    activeCount,
    pendingCount: viewerModOrOwner ? pendingCount : undefined,
    items: rows.map((row) => ({
      id: row.id,
      role: row.role,
      status: row.status,
      requestMessage: viewerModOrOwner && row.status === "PENDING" ? row.requestMessage : null,
      requestedAt: row.requestedAt.toISOString(),
      joinedAt: row.joinedAt?.toISOString() ?? null,
      user: {
        username: row.user.username,
        displayName: row.user.displayName,
        profileImageUrl: row.user.profileImageUrl,
        locationName: row.user.location?.name ?? null,
      },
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

async function requireModeratorOrOwner(
  db: PrismaClient,
  communityId: string,
  actorId: string
) {
  const community = await db.community.findUnique({
    where: { id: communityId },
    select: { id: true, status: true, ownerId: true, moderationStatus: true },
  });
  if (!community || community.moderationStatus === "HIDDEN") {
    throw new AppError(404, "COMMUNITY_NOT_FOUND", "Community not found.");
  }
  if (community.status === "ARCHIVED") {
    throw new AppError(409, "COMMUNITY_ARCHIVED", "Archived communities cannot modify memberships.");
  }

  const actorMembership = await db.communityMember.findUnique({
    where: { communityId_userId: { communityId, userId: actorId } },
  });
  if (
    !actorMembership ||
    actorMembership.status !== "ACTIVE" ||
    (actorMembership.role !== "OWNER" && actorMembership.role !== "MODERATOR")
  ) {
    throw new AppError(403, "FORBIDDEN", "Owner or moderator permissions are required.");
  }

  return { community, actorMembership };
}

export async function decideMembershipRequest(
  db: PrismaClient,
  communityId: string,
  memberId: string,
  actorId: string,
  decision: "APPROVE" | "REJECT"
) {
  await requireModeratorOrOwner(db, communityId, actorId);

  return db.$transaction(async (tx) => {
    const target = await tx.communityMember.findUnique({ where: { id: memberId } });
    if (!target || target.communityId !== communityId) {
      throw new AppError(404, "MEMBER_NOT_FOUND", "Membership request not found.");
    }
    if (target.status !== "PENDING") {
      throw new AppError(409, "INVALID_MEMBERSHIP_STATE", "Only pending requests can be decided.");
    }

    const now = new Date();
    const nextStatus: CommunityMembershipStatus = decision === "APPROVE" ? "ACTIVE" : "REJECTED";
    const result = await tx.communityMember.updateMany({
      where: { id: memberId, communityId, status: "PENDING" },
      data: {
        status: nextStatus,
        role: "MEMBER",
        joinedAt: decision === "APPROVE" ? now : null,
        decidedAt: now,
      },
    });
    if (result.count !== 1) {
      throw new AppError(409, "LIFECYCLE_CONFLICT", "Membership status changed concurrently.");
    }

    await tx.conversation.updateMany({
      where: {
        OR: [{ communityId }, { experience: { communityId } }],
      },
      data: { updatedAt: new Date() },
    });

    await recordNotificationEvent(tx, {
      eventType: decision === "APPROVE" ? "COMMUNITY_JOIN_APPROVED" : "COMMUNITY_JOIN_REJECTED",
      payload: { actorId, recipientId: target.userId, communityId },
      dedupKey: `club-dec:${memberId}:${now.getTime()}`,
    });

    const updated = await tx.communityMember.findUniqueOrThrow({ where: { id: memberId } });
    return {
      id: updated.id,
      role: updated.role,
      status: updated.status,
      joinedAt: updated.joinedAt?.toISOString() ?? null,
    };
  });
}

export async function removeCommunityMember(
  db: PrismaClient,
  communityId: string,
  memberId: string,
  actorId: string
) {
  const { actorMembership } = await requireModeratorOrOwner(db, communityId, actorId);

  return db.$transaction(async (tx) => {
    const target = await tx.communityMember.findUnique({ where: { id: memberId } });
    if (!target || target.communityId !== communityId) {
      throw new AppError(404, "MEMBER_NOT_FOUND", "Member record not found.");
    }
    if (target.role === "OWNER") {
      throw new AppError(403, "FORBIDDEN", "The community owner cannot be removed.");
    }
    if (target.status !== "ACTIVE") {
      throw new AppError(409, "INVALID_MEMBERSHIP_STATE", "Only active members can be removed.");
    }
    if (actorMembership.role === "MODERATOR" && target.role !== "MEMBER") {
      throw new AppError(
        403,
        "FORBIDDEN",
        "Moderators can only remove ordinary members."
      );
    }

    const now = new Date();
    const result = await tx.communityMember.updateMany({
      where: { id: memberId, communityId, status: "ACTIVE" },
      data: { status: "REMOVED", role: "MEMBER", decidedAt: now },
    });
    if (result.count !== 1) {
      throw new AppError(409, "LIFECYCLE_CONFLICT", "Membership status changed concurrently.");
    }

    await tx.conversation.updateMany({
      where: {
        OR: [{ communityId }, { experience: { communityId } }],
      },
      data: { updatedAt: now },
    });

    await recordNotificationEvent(tx, {
      eventType: "COMMUNITY_MEMBER_REMOVED",
      payload: { actorId, recipientId: target.userId, communityId },
      dedupKey: `club-rem:${memberId}:${now.getTime()}`,
    });

    return { id: target.id, status: "REMOVED" as const };
  });
}

export async function updateCommunityMemberRole(
  db: PrismaClient,
  communityId: string,
  memberId: string,
  actorId: string,
  input: UpdateMemberRoleInput
) {
  return db.$transaction(async (tx) => {
    const community = await tx.community.findUnique({
      where: { id: communityId },
      select: { id: true, ownerId: true, status: true, moderationStatus: true },
    });
    if (!community || community.moderationStatus === "HIDDEN") {
      throw new AppError(404, "COMMUNITY_NOT_FOUND", "Community not found.");
    }
    if (community.ownerId !== actorId) {
      throw new AppError(403, "FORBIDDEN", "Only the community owner can change member roles.");
    }
    if (community.status === "ARCHIVED") {
      throw new AppError(409, "COMMUNITY_ARCHIVED", "Archived communities cannot update roles.");
    }

    const target = await tx.communityMember.findUnique({ where: { id: memberId } });
    if (!target || target.communityId !== communityId) {
      throw new AppError(404, "MEMBER_NOT_FOUND", "Member record not found.");
    }
    if (target.role === "OWNER" || target.userId === community.ownerId) {
      throw new AppError(403, "FORBIDDEN", "Owner role cannot be changed.");
    }
    if (target.status !== "ACTIVE") {
      throw new AppError(409, "INVALID_MEMBERSHIP_STATE", "Only active members can change roles.");
    }

    const updated = await tx.communityMember.update({
      where: { id: memberId },
      data: { role: input.role },
    });

    if (updated.role !== target.role) {
      await recordNotificationEvent(tx, {
        eventType: "COMMUNITY_ROLE_CHANGED",
        payload: {
          actorId,
          recipientId: target.userId,
          communityId,
          newRole: input.role,
        },
        dedupKey: `club-role:${memberId}:${input.role}:${Date.now()}`,
      });
    }

    return {
      id: updated.id,
      role: updated.role,
      status: updated.status,
    };
  });
}

export async function uploadCommunityImage(
  db: PrismaClient,
  communityId: string,
  actorId: string,
  kind: "avatar" | "cover",
  fileBuffer: Buffer,
  storage: ObjectStorage | undefined
) {
  if (!storage) {
    throw new AppError(503, "STORAGE_UNAVAILABLE", "Image storage is temporarily unavailable.");
  }

  const existing = await db.community.findUnique({
    where: { id: communityId },
    select: {
      id: true,
      ownerId: true,
      status: true,
      moderationStatus: true,
      avatarStorageKey: true,
      coverStorageKey: true,
    },
  });
  if (!existing) throw new AppError(404, "COMMUNITY_NOT_FOUND", "Community not found.");
  if (existing.moderationStatus === "HIDDEN") {
    throw new AppError(403, "CONTENT_MODERATED", "Moderated communities cannot update images.");
  }
  if (existing.ownerId !== actorId) {
    throw new AppError(403, "FORBIDDEN", "Only the community owner can manage community images.");
  }
  if (existing.status === "ARCHIVED") {
    throw new AppError(409, "COMMUNITY_ARCHIVED", "Archived communities cannot update images.");
  }

  const cover = kind === "cover" ? await processCoverImage(fileBuffer) : null;
  const processed = cover ?? (await processImage(fileBuffer, { outputMaxSide: 384, label: "Avatar image" }));

  const newKey =
    kind === "avatar"
      ? buildCommunityAvatarKey(communityId, processed.extension)
      : buildCommunityCoverKey(communityId, processed.extension);

  if (cover) await putCoverImage(storage, newKey, cover);
  else await storage.putObject(newKey, processed.buffer, processed.mimeType);

  let previousKey: string | null = null;
  let updated: CommunityRow;

  try {
    updated = await db.$transaction(async (tx) => {
      await tx.$queryRaw `SELECT id FROM "public"."Community" WHERE id = ${communityId}::uuid FOR UPDATE`;
      const current = await tx.community.findUnique({
        where: { id: communityId },
        select: { ownerId: true, status: true, moderationStatus: true, avatarStorageKey: true, coverStorageKey: true },
      });
      if (!current || current.ownerId !== actorId) {
        throw new AppError(403, "FORBIDDEN", "Only the community owner can manage community images.");
      }
      if (current.moderationStatus === "HIDDEN") {
        throw new AppError(403, "CONTENT_MODERATED", "Moderated communities cannot update images.");
      }
      if (current.status === "ARCHIVED") {
        throw new AppError(409, "COMMUNITY_ARCHIVED", "Archived communities cannot update images.");
      }

      previousKey = kind === "avatar" ? current.avatarStorageKey : current.coverStorageKey;

      return tx.community.update({
        where: { id: communityId },
        data:
          kind === "avatar"
            ? {
                avatarStorageKey: newKey,
                avatarMimeType: processed.mimeType,
                avatarFileSize: processed.fileSize,
              }
            : {
                coverStorageKey: newKey,
                coverMimeType: processed.mimeType,
                coverFileSize: processed.fileSize,
              },
        include: communityInclude,
      });
    });
  } catch (error) {
    try {
      await deleteCoverImage(storage, newKey);
    } catch {
      // Best-effort cleanup on DB failure.
    }
    throw error;
  }

  if (previousKey && previousKey !== newKey) {
    try {
      await deleteCoverImage(storage, previousKey);
    } catch {
      // Old object cleanup failure does not break replacement response.
    }
  }

  const pendingRequestCount = await db.communityMember.count({
    where: { communityId, status: "PENDING" },
  });

  return toCommunityDetailDto(updated, {
    role: "OWNER",
    status: "ACTIVE",
    pendingRequestCount,
  });
}

export async function removeCommunityImage(
  db: PrismaClient,
  communityId: string,
  actorId: string,
  kind: "avatar" | "cover",
  storage?: ObjectStorage
) {
  const { updated, previousKey } = await db.$transaction(async (tx) => {
    await tx.$queryRaw `SELECT id FROM "public"."Community" WHERE id = ${communityId}::uuid FOR UPDATE`;
    const existing = await tx.community.findUnique({
      where: { id: communityId },
      select: {
        id: true,
        ownerId: true,
        status: true,
        moderationStatus: true,
        avatarStorageKey: true,
        coverStorageKey: true,
      },
    });
    if (!existing) throw new AppError(404, "COMMUNITY_NOT_FOUND", "Community not found.");
    if (existing.moderationStatus === "HIDDEN") {
      throw new AppError(403, "CONTENT_MODERATED", "Moderated communities cannot update images.");
    }
    if (existing.ownerId !== actorId) {
      throw new AppError(403, "FORBIDDEN", "Only the community owner can manage community images.");
    }
    if (existing.status === "ARCHIVED") {
      throw new AppError(409, "COMMUNITY_ARCHIVED", "Archived communities cannot update images.");
    }

    const previousKey = kind === "avatar" ? existing.avatarStorageKey : existing.coverStorageKey;
    const updated = await tx.community.update({
      where: { id: communityId },
      data:
        kind === "avatar"
          ? { avatarStorageKey: null, avatarMimeType: null, avatarFileSize: null }
          : { coverStorageKey: null, coverMimeType: null, coverFileSize: null },
      include: communityInclude,
    });
    return { updated, previousKey };
  });

  if (previousKey && storage) {
    try {
      await deleteCoverImage(storage, previousKey);
    } catch {
      // Best-effort object removal.
    }
  }

  const pendingRequestCount = await db.communityMember.count({
    where: { communityId, status: "PENDING" },
  });

  return toCommunityDetailDto(updated, {
    role: "OWNER",
    status: "ACTIVE",
    pendingRequestCount,
  });
}

export async function getCommunityImage(
  db: PrismaClient,
  communityId: string,
  kind: "avatar" | "cover",
  storage: ObjectStorage | undefined,
  viewerId?: string,
  image: CoverImageQuery = {}
) {
  if (!storage) {
    throw new AppError(503, "STORAGE_UNAVAILABLE", "Image storage is temporarily unavailable.");
  }

  const row = await db.community.findUnique({
    where: {
      id: communityId, moderationStatus: "VISIBLE",
      OR: [
        { visibility: "PUBLIC" },
        ...(viewerId ? [{ members: { some: { userId: viewerId, status: "ACTIVE" as const } } }] : []),
      ],
    },
    select: {
      visibility: true,
      avatarStorageKey: true,
      avatarMimeType: true,
      coverStorageKey: true,
      coverMimeType: true,
    },
  });
  const key = kind === "avatar" ? row?.avatarStorageKey : row?.coverStorageKey;
  const mimeType = kind === "avatar" ? row?.avatarMimeType : row?.coverMimeType;

  if (!row || !key || !mimeType) {
    throw new AppError(404, "IMAGE_NOT_FOUND", "Community image not found.");
  }

  const object = await getCoverImage(storage, key, mimeType, kind === "cover" ? image.size : undefined);
  if (!object) {
    throw new AppError(404, "IMAGE_NOT_FOUND", "Community image not found.");
  }

  return {
    body: object.body,
    mimeType: object.mimeType,
    cacheable: row.visibility === "PUBLIC" && image.v === imageVersion(key),
  };
}
