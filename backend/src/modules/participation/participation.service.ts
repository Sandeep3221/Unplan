import type { ParticipationStatus, PrismaClient } from "../../generated/prisma/client.ts";
import { AppError } from "../../lib/http-error.ts";
import {
  canAccessExperienceCommunity,
  experienceInclude,
  experienceVisibilityFilter,
  publicExperienceSelect,
  toPublicDto,
} from "../experiences/experiences.service.ts";
import { recordNotificationEvent } from "../notifications/notifications.events.ts";
import type {
  ListParticipantsQuery,
  MyParticipationsQuery,
  SavedExperiencesQuery,
} from "./participation.validation.ts";

function formatParticipantRecord(row: {
  id: string;
  experienceId: string;
  status: ParticipationStatus;
  message: string | null;
  requestedAt: Date;
  confirmedAt: Date | null;
  decidedAt: Date | null;
}) {
  return {
    id: row.id,
    experienceId: row.experienceId,
    status: row.status,
    message: row.message,
    requestedAt: row.requestedAt.toISOString(),
    confirmedAt: row.confirmedAt?.toISOString() ?? null,
    decidedAt: row.decidedAt?.toISOString() ?? null,
  };
}

export async function joinExperience(
  db: PrismaClient,
  experienceId: string,
  userId: string,
  message?: string | null
) {
  return db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "public"."Experience" WHERE id = ${experienceId}::uuid FOR UPDATE`;

    const experience = await tx.experience.findUnique({
      where: { id: experienceId },
      select: {
        id: true,
        hostId: true,
        status: true,
        startsAt: true,
        maxCapacity: true,
        joiningMethod: true,
        meetingPoint: true,
        latitude: true,
        longitude: true,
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
    const hasAccess = await canAccessExperienceCommunity(
      tx,
      experience.community,
      experience.hostId,
      userId
    );
    if (!hasAccess) {
      throw new AppError(404, "EXPERIENCE_NOT_FOUND", "Experience not found.");
    }
    if (experience.status === "CANCELLED") {
      throw new AppError(409, "EXPERIENCE_CANCELLED", "This experience has been cancelled.");
    }
    if (experience.hostId === userId) {
      throw new AppError(409, "HOST_CANNOT_JOIN", "Hosts cannot join their own experience.");
    }

    const now = new Date();
    if (!experience.startsAt || experience.startsAt.getTime() <= now.getTime()) {
      throw new AppError(
        409,
        "EXPERIENCE_ALREADY_STARTED",
        "Joining closes once an experience begins."
      );
    }

    const existing = await tx.experienceParticipant.findUnique({
      where: { experienceId_userId: { experienceId, userId } },
    });

    if (existing) {
      if (existing.status === "CONFIRMED") {
        throw new AppError(409, "ALREADY_CONFIRMED", "You are already going to this experience.");
      }
      if (existing.status === "PENDING") {
        throw new AppError(
          409,
          "REQUEST_ALREADY_PENDING",
          "Your request to join is already pending host review."
        );
      }
      if (existing.status === "REJECTED") {
        throw new AppError(
          403,
          "PARTICIPATION_REJECTED",
          "You cannot rejoin an experience after your request was declined."
        );
      }
      if (existing.status === "REMOVED") {
        throw new AppError(
          403,
          "PARTICIPATION_REMOVED",
          "You cannot rejoin after being removed by the host."
        );
      }
    }

    const confirmedCount = await tx.experienceParticipant.count({
      where: { experienceId, status: "CONFIRMED" },
    });

    if (experience.maxCapacity !== null && confirmedCount >= experience.maxCapacity) {
      throw new AppError(409, "EXPERIENCE_FULL", "This experience is full.");
    }

    const isInstant = experience.joiningMethod === "INSTANT";
    const nextStatus: ParticipationStatus = isInstant ? "CONFIRMED" : "PENDING";
    const cleanMessage = message ?? null;

    const record = existing
      ? await tx.experienceParticipant.update({
          where: { id: existing.id },
          data: {
            status: nextStatus,
            message: cleanMessage,
            requestedAt: now,
            confirmedAt: isInstant ? now : null,
            decidedAt: isInstant ? now : null,
          },
        })
      : await tx.experienceParticipant.create({
          data: {
            experienceId,
            userId,
            status: nextStatus,
            message: cleanMessage,
            requestedAt: now,
            confirmedAt: isInstant ? now : null,
            decidedAt: isInstant ? now : null,
          },
        });

    const newConfirmedCount = isInstant ? confirmedCount + 1 : confirmedCount;
    if (!isInstant) {
      await recordNotificationEvent(tx, {
        eventType: "PARTICIPATION_REQUESTED",
        payload: { actorId: userId, experienceId },
        dedupKey: `part-req:${record.id}:${now.getTime()}`,
      });
    }
    const remainingSpots =
      experience.maxCapacity !== null
        ? Math.max(0, experience.maxCapacity - newConfirmedCount)
        : null;

    return {
      participation: formatParticipantRecord(record),
      confirmedCount: newConfirmedCount,
      maxCapacity: experience.maxCapacity,
      remainingSpots,
      privateDetails: isInstant
        ? {
            meetingPoint: experience.meetingPoint,
            latitude: experience.latitude,
            longitude: experience.longitude,
          }
        : null,
    };
  });
}

export async function leaveExperience(
  db: PrismaClient,
  experienceId: string,
  userId: string
) {
  return db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "public"."Experience" WHERE id = ${experienceId}::uuid FOR UPDATE`;

    const experience = await tx.experience.findUnique({
      where: { id: experienceId },
      select: { id: true, status: true, startsAt: true, maxCapacity: true },
    });

    if (!experience || experience.status === "DRAFT") {
      throw new AppError(404, "EXPERIENCE_NOT_FOUND", "Experience not found.");
    }
    if (experience.status === "CANCELLED") {
      throw new AppError(409, "EXPERIENCE_CANCELLED", "This experience has already been cancelled.");
    }

    const now = new Date();
    if (!experience.startsAt || experience.startsAt.getTime() <= now.getTime()) {
      throw new AppError(
        409,
        "EXPERIENCE_ALREADY_STARTED",
        "You cannot leave after the experience has started."
      );
    }

    const existing = await tx.experienceParticipant.findUnique({
      where: { experienceId_userId: { experienceId, userId } },
    });

    if (!existing) {
      throw new AppError(404, "PARTICIPATION_NOT_FOUND", "You have not joined this experience.");
    }
    if (existing.status !== "PENDING" && existing.status !== "CONFIRMED") {
      throw new AppError(
        409,
        "CANNOT_LEAVE",
        "Only pending or confirmed participation can be withdrawn."
      );
    }

    const updated = await tx.experienceParticipant.update({
      where: { id: existing.id },
      data: { status: "WITHDRAWN", decidedAt: now },
    });

    await tx.conversation.updateMany({
      where: { experienceId },
      data: { updatedAt: now },
    });

    if (existing.status === "CONFIRMED") {
      await recordNotificationEvent(tx, {
        eventType: "PARTICIPATION_WITHDRAWN",
        payload: { actorId: userId, experienceId },
        dedupKey: `part-left:${existing.id}:${now.getTime()}`,
      });
    }

    const confirmedCount = await tx.experienceParticipant.count({
      where: { experienceId, status: "CONFIRMED" },
    });

    return {
      participation: formatParticipantRecord(updated),
      confirmedCount,
      maxCapacity: experience.maxCapacity,
      remainingSpots:
        experience.maxCapacity !== null
          ? Math.max(0, experience.maxCapacity - confirmedCount)
          : null,
    };
  });
}

export async function getMyParticipation(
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
      maxCapacity: true,
      meetingPoint: true,
      latitude: true,
      longitude: true,
      community: { select: { id: true, visibility: true } },
    },
  });

  if (!experience || (experience.status === "DRAFT" && experience.hostId !== userId)) {
    throw new AppError(404, "EXPERIENCE_NOT_FOUND", "Experience not found.");
  }
  const hasAccess = await canAccessExperienceCommunity(
    db,
    experience.community,
    experience.hostId,
    userId
  );
  if (!hasAccess) {
    throw new AppError(404, "EXPERIENCE_NOT_FOUND", "Experience not found.");
  }

  const [participation, saved, confirmedCount] = await Promise.all([
    db.experienceParticipant.findUnique({
      where: { experienceId_userId: { experienceId, userId } },
    }),
    db.savedExperience.findUnique({
      where: { userId_experienceId: { userId, experienceId } },
      select: { experienceId: true },
    }),
    db.experienceParticipant.count({
      where: { experienceId, status: "CONFIRMED" },
    }),
  ]);

  const isHost = experience.hostId === userId;
  const canSeePrivateMeeting = isHost || participation?.status === "CONFIRMED";

  return {
    isHost,
    isSaved: Boolean(saved),
    participation: participation ? formatParticipantRecord(participation) : null,
    confirmedCount,
    maxCapacity: experience.maxCapacity,
    remainingSpots:
      experience.maxCapacity !== null
        ? Math.max(0, experience.maxCapacity - confirmedCount)
        : null,
    privateDetails: canSeePrivateMeeting
      ? {
          meetingPoint: experience.meetingPoint,
          latitude: experience.latitude,
          longitude: experience.longitude,
        }
      : null,
  };
}

export async function listExperienceParticipants(
  db: PrismaClient,
  experienceId: string,
  hostId: string,
  query: ListParticipantsQuery
) {
  const experience = await db.experience.findUnique({
    where: { id: experienceId },
    select: { id: true, hostId: true, maxCapacity: true, status: true },
  });

  if (!experience) {
    throw new AppError(404, "EXPERIENCE_NOT_FOUND", "Experience not found.");
  }
  if (experience.hostId !== hostId) {
    throw new AppError(403, "FORBIDDEN", "Only the host can view participants.");
  }

  const where = {
    experienceId,
    ...(query.status ? { status: query.status } : {}),
  };

  const skip = (query.page - 1) * query.limit;
  const [total, confirmedCount, pendingCount, rows] = await db.$transaction([
    db.experienceParticipant.count({ where }),
    db.experienceParticipant.count({ where: { experienceId, status: "CONFIRMED" } }),
    db.experienceParticipant.count({ where: { experienceId, status: "PENDING" } }),
    db.experienceParticipant.findMany({
      where,
      orderBy: [{ requestedAt: "asc" }],
      skip,
      take: query.limit,
      select: {
        id: true,
        experienceId: true,
        status: true,
        message: true,
        requestedAt: true,
        confirmedAt: true,
        decidedAt: true,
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
    experienceId,
    maxCapacity: experience.maxCapacity,
    confirmedCount,
    pendingCount,
    remainingSpots:
      experience.maxCapacity !== null
        ? Math.max(0, experience.maxCapacity - confirmedCount)
        : null,
    items: rows.map((row) => ({
      ...formatParticipantRecord(row),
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

export async function approveParticipant(
  db: PrismaClient,
  experienceId: string,
  participantId: string,
  hostId: string
) {
  return db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "public"."Experience" WHERE id = ${experienceId}::uuid FOR UPDATE`;

    const experience = await tx.experience.findUnique({
      where: { id: experienceId },
      select: { id: true, hostId: true, status: true, startsAt: true, maxCapacity: true },
    });

    if (!experience) throw new AppError(404, "EXPERIENCE_NOT_FOUND", "Experience not found.");
    if (experience.hostId !== hostId) {
      throw new AppError(403, "FORBIDDEN", "Only the host can approve participants.");
    }
    if (experience.status === "CANCELLED") {
      throw new AppError(409, "EXPERIENCE_CANCELLED", "Cancelled experiences cannot approve requests.");
    }
    if (experience.status !== "PUBLISHED") {
      throw new AppError(409, "EXPERIENCE_NOT_PUBLISHED", "Publish the experience before approving requests.");
    }

    const now = new Date();
    if (!experience.startsAt || experience.startsAt.getTime() <= now.getTime()) {
      throw new AppError(
        409,
        "EXPERIENCE_ALREADY_STARTED",
        "Cannot approve requests after the experience has started."
      );
    }

    const participant = await tx.experienceParticipant.findUnique({
      where: { id: participantId },
    });
    if (!participant || participant.experienceId !== experienceId) {
      throw new AppError(404, "PARTICIPANT_NOT_FOUND", "Participation request not found.");
    }
    if (participant.status !== "PENDING") {
      throw new AppError(
        409,
        "INVALID_PARTICIPATION_STATE",
        "Only pending requests can be approved."
      );
    }

    const confirmedCount = await tx.experienceParticipant.count({
      where: { experienceId, status: "CONFIRMED" },
    });
    if (experience.maxCapacity !== null && confirmedCount >= experience.maxCapacity) {
      throw new AppError(
        409,
        "EXPERIENCE_FULL",
        "Cannot approve request because this experience is already at capacity."
      );
    }

    const result = await tx.experienceParticipant.updateMany({
      where: { id: participantId, experienceId, status: "PENDING" },
      data: { status: "CONFIRMED", confirmedAt: now, decidedAt: now },
    });
    if (result.count !== 1) {
      throw new AppError(409, "LIFECYCLE_CONFLICT", "Participation status changed concurrently.");
    }

    await tx.conversation.updateMany({
      where: { experienceId },
      data: { updatedAt: now },
    });

    await recordNotificationEvent(tx, {
      eventType: "PARTICIPATION_APPROVED",
      payload: { actorId: hostId, recipientId: participant.userId, experienceId },
      dedupKey: `part-app:${participantId}:${now.getTime()}`,
    });

    const updated = await tx.experienceParticipant.findUniqueOrThrow({
      where: { id: participantId },
    });
    return formatParticipantRecord(updated);
  });
}

export async function rejectParticipant(
  db: PrismaClient,
  experienceId: string,
  participantId: string,
  hostId: string
) {
  return db.$transaction(async (tx) => {
    const experience = await tx.experience.findUnique({
      where: { id: experienceId },
      select: { id: true, hostId: true, status: true },
    });

    if (!experience) throw new AppError(404, "EXPERIENCE_NOT_FOUND", "Experience not found.");
    if (experience.hostId !== hostId) {
      throw new AppError(403, "FORBIDDEN", "Only the host can reject requests.");
    }
    if (experience.status === "CANCELLED") {
      throw new AppError(409, "EXPERIENCE_CANCELLED", "Cancelled experiences cannot modify requests.");
    }

    const participant = await tx.experienceParticipant.findUnique({
      where: { id: participantId },
    });
    if (!participant || participant.experienceId !== experienceId) {
      throw new AppError(404, "PARTICIPANT_NOT_FOUND", "Participation request not found.");
    }
    if (participant.status !== "PENDING") {
      throw new AppError(
        409,
        "INVALID_PARTICIPATION_STATE",
        "Only pending requests can be declined."
      );
    }

    const now = new Date();
    const result = await tx.experienceParticipant.updateMany({
      where: { id: participantId, experienceId, status: "PENDING" },
      data: { status: "REJECTED", decidedAt: now },
    });
    if (result.count !== 1) {
      throw new AppError(409, "LIFECYCLE_CONFLICT", "Participation status changed concurrently.");
    }

    await recordNotificationEvent(tx, {
      eventType: "PARTICIPATION_REJECTED",
      payload: { actorId: hostId, recipientId: participant.userId, experienceId },
      dedupKey: `part-rej:${participantId}:${now.getTime()}`,
    });

    await tx.conversation.updateMany({
      where: { experienceId },
      data: { updatedAt: now },
    });

    const updated = await tx.experienceParticipant.findUniqueOrThrow({
      where: { id: participantId },
    });
    return formatParticipantRecord(updated);
  });
}

export async function removeParticipant(
  db: PrismaClient,
  experienceId: string,
  participantId: string,
  hostId: string
) {
  return db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "public"."Experience" WHERE id = ${experienceId}::uuid FOR UPDATE`;

    const experience = await tx.experience.findUnique({
      where: { id: experienceId },
      select: { id: true, hostId: true, status: true, startsAt: true },
    });

    if (!experience) throw new AppError(404, "EXPERIENCE_NOT_FOUND", "Experience not found.");
    if (experience.hostId !== hostId) {
      throw new AppError(403, "FORBIDDEN", "Only the host can remove participants.");
    }
    if (experience.status === "DRAFT") {
      throw new AppError(409, "EXPERIENCE_NOT_PUBLISHED", "Experience has not been published.");
    }

    const now = new Date();
    if (!experience.startsAt || experience.startsAt.getTime() <= now.getTime()) {
      throw new AppError(
        409,
        "EXPERIENCE_ALREADY_STARTED",
        "Participants cannot be removed after the experience starts."
      );
    }

    const participant = await tx.experienceParticipant.findUnique({
      where: { id: participantId },
    });
    if (!participant || participant.experienceId !== experienceId) {
      throw new AppError(404, "PARTICIPANT_NOT_FOUND", "Participant record not found.");
    }
    if (participant.status !== "CONFIRMED") {
      throw new AppError(
        409,
        "INVALID_PARTICIPATION_STATE",
        "Only confirmed participants can be removed."
      );
    }

    const result = await tx.experienceParticipant.updateMany({
      where: { id: participantId, experienceId, status: "CONFIRMED" },
      data: { status: "REMOVED", decidedAt: now },
    });
    if (result.count !== 1) {
      throw new AppError(409, "LIFECYCLE_CONFLICT", "Participation status changed concurrently.");
    }

    await tx.conversation.updateMany({
      where: { experienceId },
      data: { updatedAt: now },
    });

    await recordNotificationEvent(tx, {
      eventType: "PARTICIPATION_REMOVED",
      payload: { actorId: hostId, recipientId: participant.userId, experienceId },
      dedupKey: `part-rem:${participantId}:${now.getTime()}`,
    });

    const updated = await tx.experienceParticipant.findUniqueOrThrow({
      where: { id: participantId },
    });
    return formatParticipantRecord(updated);
  });
}

export async function listMyParticipations(
  db: PrismaClient,
  userId: string,
  query: MyParticipationsQuery
) {
  const statusFilter: ParticipationStatus[] | undefined =
    query.view === "going"
      ? ["CONFIRMED"]
      : query.view === "requests"
      ? ["PENDING", "REJECTED", "WITHDRAWN", "REMOVED"]
      : undefined;

  const where = {
    userId,
    ...(statusFilter ? { status: { in: statusFilter } } : {}),
    experience: {
      status: { not: "DRAFT" as const },
      OR: [
        { communityId: null },
        { community: { visibility: "PUBLIC" as const } },
        {
          community: {
            visibility: "PRIVATE" as const,
            members: { some: { userId, status: "ACTIVE" as const } },
          },
        },
      ],
    },
  };

  const skip = (query.page - 1) * query.limit;
  const pageRows = await db.experienceParticipant.findMany({
    where,
    orderBy: [{ updatedAt: "desc" }],
    skip,
    take: query.limit + 1,
    include: { experience: { include: experienceInclude } },
  });
  const rows = pageRows.slice(0, query.limit);

  const expIds = rows.map((row) => row.experienceId);
  const [total, savedRows] = await Promise.all([
    pageRows.length <= query.limit && (pageRows.length > 0 || skip === 0)
      ? skip + pageRows.length : db.experienceParticipant.count({ where }),
    expIds.length ? db.savedExperience.findMany({
      where: { userId, experienceId: { in: expIds } },
      select: { experienceId: true },
    }) : [],
  ]);
  const savedSet = new Set(savedRows.map((row) => row.experienceId));

  const now = new Date();
  const totalPages = Math.max(1, Math.ceil(total / query.limit));

  return {
    items: rows.map((row) => {
      const isModerated =
        row.experience.moderationStatus === "HIDDEN" ||
        row.experience.community?.moderationStatus === "HIDDEN";
      const baseDto = toPublicDto(row.experience, now, {
        isSaved: savedSet.has(row.experienceId),
        myParticipationStatus: row.status,
        isHost: false,
      });

      return {
        participation: formatParticipantRecord(row),
        experience: isModerated
          ? {
              ...baseDto,
              title: "Activity removed by moderation",
              description: null,
              destination: null,
              requirements: null,
              coverImage: null,
              isModerated: true,
            }
          : { ...baseDto, isModerated: false },
        privateDetails:
          row.status === "CONFIRMED" && !isModerated
            ? {
                meetingPoint: row.experience.meetingPoint,
                latitude: row.experience.latitude,
                longitude: row.experience.longitude,
              }
            : null,
      };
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

export async function saveExperience(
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
  const hasAccess = await canAccessExperienceCommunity(
    db,
    experience.community,
    experience.hostId,
    userId
  );
  if (!hasAccess) {
    throw new AppError(404, "EXPERIENCE_NOT_FOUND", "Experience not found.");
  }
  if (experience.status === "CANCELLED") {
    throw new AppError(409, "EXPERIENCE_CANCELLED", "Cancelled experiences cannot be saved.");
  }

  await db.savedExperience.upsert({
    where: { userId_experienceId: { userId, experienceId } },
    create: { userId, experienceId },
    update: {},
  });

  return { saved: true, experienceId };
}

export async function unsaveExperience(
  db: PrismaClient,
  experienceId: string,
  userId: string
) {
  await db.savedExperience.deleteMany({
    where: { userId, experienceId },
  });
  return { saved: false, experienceId };
}

export async function listSavedExperiences(
  db: PrismaClient,
  userId: string,
  query: SavedExperiencesQuery
) {
  const where = {
    userId,
    experience: {
      status: { not: "DRAFT" as const },
      AND: [experienceVisibilityFilter(userId)],
    },
  };
  const skip = (query.page - 1) * query.limit;

  const pageRows = await db.savedExperience.findMany({
    where,
    orderBy: [{ createdAt: "desc" }],
    skip,
    take: query.limit + 1,
    select: { createdAt: true, experienceId: true, experience: { select: publicExperienceSelect } },
  });
  const rows = pageRows.slice(0, query.limit);

  const expIds = rows.map((row) => row.experienceId);
  const [total, myParticipations] = await Promise.all([
    pageRows.length <= query.limit && (pageRows.length > 0 || skip === 0)
      ? skip + pageRows.length : db.savedExperience.count({ where }),
    expIds.length ? db.experienceParticipant.findMany({
      where: { userId, experienceId: { in: expIds } },
      select: { experienceId: true, status: true },
    }) : [],
  ]);
  const statusMap = new Map(myParticipations.map((row) => [row.experienceId, row.status]));

  const now = new Date();
  const totalPages = Math.max(1, Math.ceil(total / query.limit));

  return {
    items: rows.map((row) => ({
      savedAt: row.createdAt.toISOString(),
      experience: toPublicDto(row.experience, now, {
        isSaved: true,
        myParticipationStatus: statusMap.get(row.experienceId) ?? null,
        isHost: row.experience.hostId === userId,
      }),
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
