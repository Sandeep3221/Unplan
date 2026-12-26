import { randomBytes } from "node:crypto";
import type { ParticipationStatus, Prisma, PrismaClient } from "../../generated/prisma/client.ts";
import { AppError } from "../../lib/http-error.ts";
import { processCoverImage } from "../../lib/image.ts";
import {
  buildExperienceCoverKey,
  deleteCoverImage,
  getCoverImage,
  imageVersion,
  putCoverImage,
  versionedImageUrl,
  type ObjectStorage,
} from "../../lib/storage.ts";
import {
  cancelExperienceReminders,
  recordNotificationEvent,
  syncExperienceReminders,
} from "../notifications/notifications.events.ts";
import { assertNoActiveRestriction } from "../moderation/restrictions.ts";
import {
  publishCandidate,
  type CoverImageQuery,
  type ExperienceInput,
  type ExperienceListQuery,
  type HostExperiencesQuery,
} from "./experiences.validation.ts";

export type TemporalState = "DRAFT" | "UPCOMING" | "ONGOING" | "COMPLETED" | "CANCELLED";

export const experienceInclude = {
  category: { select: { id: true, name: true, slug: true } },
  location: { select: { id: true, name: true, district: true, state: true, country: true } },
  community: { select: { id: true, slug: true, name: true, visibility: true, status: true, moderationStatus: true } },
  host: { select: { username: true, displayName: true, profileImageUrl: true } },
  coverImage: { select: { id: true, storageKey: true, mimeType: true, fileSize: true } },
  _count: { select: { participants: { where: { status: "CONFIRMED" } } } },
  participants: {
    where: { status: "CONFIRMED" },
    take: 3,
    orderBy: { confirmedAt: "asc" as const },
    select: {
      user: { select: { username: true, displayName: true, profileImageUrl: true } },
    },
  },
} as const;

export type ExperienceRow = Prisma.ExperienceGetPayload<{ include: typeof experienceInclude }>;

export const publicExperienceSelect = {
  ...experienceInclude,
  id: true, slug: true, title: true, description: true, type: true, status: true,
  destination: true, startsAt: true, endsAt: true, maxCapacity: true, joiningMethod: true,
  requirements: true, publishedAt: true, createdAt: true, updatedAt: true, hostId: true,
} as const satisfies Prisma.ExperienceSelect;

type PublicExperienceRow = Prisma.ExperienceGetPayload<{ select: typeof publicExperienceSelect }>;

export function deriveTemporalState(
  status: ExperienceRow["status"],
  startsAt: Date | null,
  endsAt: Date | null,
  now = new Date()
): TemporalState {
  if (status === "DRAFT") return "DRAFT";
  if (status === "CANCELLED") return "CANCELLED";
  if (!startsAt || !endsAt) return "UPCOMING";
  const nowMs = now.getTime();
  if (endsAt.getTime() <= nowMs) return "COMPLETED";
  if (startsAt.getTime() <= nowMs) return "ONGOING";
  return "UPCOMING";
}

interface ViewerContext {
  isSaved?: boolean;
  myParticipationStatus?: ParticipationStatus | null;
  isHost?: boolean;
}

export function toPublicDto(
  row: PublicExperienceRow,
  now = new Date(),
  viewer?: ViewerContext
) {
  const confirmedCount = row._count.participants;
  const remainingSpots =
    row.maxCapacity !== null ? Math.max(0, row.maxCapacity - confirmedCount) : null;

  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    description: row.description,
    type: row.type,
    status: row.status,
    temporalState: deriveTemporalState(row.status, row.startsAt, row.endsAt, now),
    destination: row.destination,
    startsAt: row.startsAt?.toISOString() ?? null,
    endsAt: row.endsAt?.toISOString() ?? null,
    maxCapacity: row.maxCapacity,
    confirmedCount,
    remainingSpots,
    confirmedAvatars: row.participants.map((p) => p.user),
    joiningMethod: row.joiningMethod,
    requirements: row.requirements,
    category: row.category,
    location: row.location,
    community: row.community,
    host: row.host,
    coverImage:
      row.coverImage && row.status === "PUBLISHED"
        ? {
            id: row.coverImage.id,
            mimeType: row.coverImage.mimeType,
            fileSize: row.coverImage.fileSize,
            url: versionedImageUrl(`/api/v1/experiences/${row.id}/cover`, row.coverImage.storageKey),
          }
        : null,
    ...(viewer ? {
      isSaved: Boolean(viewer.isSaved),
      myParticipationStatus: viewer.myParticipationStatus ?? null,
      isHost: Boolean(viewer.isHost),
    } : {}),
    publishedAt: row.publishedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function toHostDto(row: ExperienceRow, now = new Date()) {
  return {
    ...toPublicDto(row, now),
    moderationStatus: row.moderationStatus,
    moderationReason: row.moderationReason,
    meetingPoint: row.meetingPoint,
    latitude: row.latitude,
    longitude: row.longitude,
    coverImage: row.coverImage
      ? {
          id: row.coverImage.id,
          mimeType: row.coverImage.mimeType,
          fileSize: row.coverImage.fileSize,
          url: versionedImageUrl(`/api/v1/account/experiences/${row.id}/cover`, row.coverImage.storageKey),
        }
      : null,
  };
}

function makeSlug(title?: string | null): string {
  const base = (title ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 72);
  const suffix = randomBytes(3).toString("hex");
  return `${base || "experience"}-${suffix}`;
}

async function assertReferencesExist(
  db: PrismaClient,
  categoryId?: string | null,
  locationId?: string | null
) {
  if (categoryId) {
    const category = await db.category.findUnique({
      where: { id: categoryId },
      select: { id: true, isActive: true },
    });
    if (!category || !category.isActive) {
      throw new AppError(400, "INVALID_CATEGORY", "Choose an active experience category.");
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

async function loadOwnedExperience(db: PrismaClient | Prisma.TransactionClient, id: string, hostId: string) {
  const row = await db.experience.findUnique({
    where: { id },
    include: experienceInclude,
  });
  if (!row) throw new AppError(404, "EXPERIENCE_NOT_FOUND", "Experience not found.");
  if (row.hostId !== hostId) {
    throw new AppError(403, "FORBIDDEN", "You can only manage experiences you host.");
  }
  return row;
}

async function assertCanHostForCommunity(
  db: Prisma.TransactionClient | PrismaClient,
  communityId: string,
  userId: string
) {
  const community = await db.community.findUnique({
    where: { id: communityId },
    select: { id: true, status: true, moderationStatus: true },
  });
  if (!community) {
    throw new AppError(404, "COMMUNITY_NOT_FOUND", "Selected community was not found.");
  }
  if (community.moderationStatus === "HIDDEN") {
    throw new AppError(
      403,
      "CONTENT_MODERATED",
      "This community is currently restricted by platform moderation."
    );
  }
  if (community.status === "ARCHIVED") {
    throw new AppError(
      409,
      "COMMUNITY_ARCHIVED",
      "Archived communities cannot host new experiences."
    );
  }
  const membership = await db.communityMember.findUnique({
    where: { communityId_userId: { communityId, userId } },
    select: { status: true, role: true },
  });
  if (
    !membership ||
    membership.status !== "ACTIVE" ||
    (membership.role !== "OWNER" && membership.role !== "MODERATOR")
  ) {
    throw new AppError(
      403,
      "FORBIDDEN",
      "Only community owners and moderators can host experiences for this community."
    );
  }
}

export async function canAccessExperienceCommunity(
  db: Prisma.TransactionClient | PrismaClient,
  community: { id: string; visibility: "PUBLIC" | "PRIVATE" } | null,
  hostId: string,
  viewerUserId?: string
): Promise<boolean> {
  if (!community || community.visibility !== "PRIVATE") return true;
  if (!viewerUserId) return false;
  if (hostId === viewerUserId) return true;
  const membership = await db.communityMember.findUnique({
    where: { communityId_userId: { communityId: community.id, userId: viewerUserId } },
    select: { status: true },
  });
  return membership?.status === "ACTIVE";
}

export function experienceVisibilityFilter(viewerUserId?: string): Prisma.ExperienceWhereInput {
  return {
    moderationStatus: "VISIBLE",
    OR: [
      { communityId: null },
      { community: { visibility: "PUBLIC", moderationStatus: "VISIBLE" } },
      ...(viewerUserId
        ? [
            {
              community: {
                visibility: "PRIVATE" as const,
                moderationStatus: "VISIBLE" as const,
                members: { some: { userId: viewerUserId, status: "ACTIVE" as const } },
              },
            },
          ]
        : []),
    ],
  };
}

const catalogTtlMs = 5 * 60_000;
const catalogCache = new WeakMap<PrismaClient, Map<string, { expiresAt: number; rows: Promise<unknown> }>>();

/** Categories and towns rarely change, so each process rereads them every few minutes. */
function cachedCatalog<T>(db: PrismaClient, key: string, load: () => Promise<T>): Promise<T> {
  const entries = catalogCache.get(db) ?? new Map<string, { expiresAt: number; rows: Promise<unknown> }>();
  catalogCache.set(db, entries);
  const cached = entries.get(key);
  if (cached && cached.expiresAt > Date.now()) return cached.rows as Promise<T>;

  const entry = { expiresAt: Date.now() + catalogTtlMs, rows: load() };
  entries.set(key, entry);
  entry.rows.catch(() => {
    if (entries.get(key) === entry) entries.delete(key);
  });
  return entry.rows;
}

export function clearCatalogCache(db: PrismaClient) {
  catalogCache.delete(db);
}

export function listActiveCategories(db: PrismaClient) {
  return cachedCatalog(db, "categories", async () => db.category.findMany({
    where: { isActive: true },
    orderBy: [{ displayOrder: "asc" }, { name: "asc" }],
    select: { id: true, name: true, slug: true, description: true, displayOrder: true },
  }));
}

export function listLocations(db: PrismaClient) {
  return cachedCatalog(db, "locations", async () => db.location.findMany({
    where: { isActive: true },
    orderBy: { name: "asc" },
    select: { id: true, name: true, district: true, state: true, country: true },
  }));
}

const regionUtcOffsetMs = 5.5 * 60 * 60_000;

/** End of the current calendar day in India, where every launch town is. */
export function endOfRegionDay(now: Date): Date {
  const local = new Date(now.getTime() + regionUtcOffsetMs);
  local.setUTCHours(23, 59, 59, 999);
  return new Date(local.getTime() - regionUtcOffsetMs);
}

export async function createDraftExperience(
  db: PrismaClient,
  hostId: string,
  input: ExperienceInput
) {
  await assertNoActiveRestriction(db, hostId, "HOSTING_RESTRICTION", "create experiences");
  await assertReferencesExist(db, input.categoryId, input.locationId);
  if (input.communityId) {
    await assertCanHostForCommunity(db, input.communityId, hostId);
  }

  const created = await db.experience.create({
    data: {
      hostId,
      slug: makeSlug(input.title),
      title: input.title ?? null,
      description: input.description ?? null,
      categoryId: input.categoryId ?? null,
      locationId: input.locationId ?? null,
      communityId: input.communityId ?? null,
      type: input.type ?? "PLANNED",
      status: "DRAFT",
      meetingPoint: input.meetingPoint ?? null,
      destination: input.destination ?? null,
      latitude: input.latitude ?? null,
      longitude: input.longitude ?? null,
      startsAt: input.startsAt ?? null,
      endsAt: input.endsAt ?? null,
      maxCapacity: input.maxCapacity ?? null,
      joiningMethod: input.joiningMethod ?? "INSTANT",
      requirements: input.requirements ?? null,
    },
    include: experienceInclude,
  });

  return toHostDto(created);
}

export async function updateExperience(
  db: PrismaClient,
  id: string,
  hostId: string,
  input: ExperienceInput
) {
  await assertNoActiveRestriction(db, hostId, "HOSTING_RESTRICTION", "edit experiences");
  await assertReferencesExist(db, input.categoryId, input.locationId);

  const updated = await db.$transaction(async (tx) => {
    // Lock the Experience row whenever capacity or lifecycle-sensitive fields are updated.
    await tx.$queryRaw`SELECT id FROM "public"."Experience" WHERE id = ${id}::uuid FOR UPDATE`;

    const existing = await tx.experience.findUnique({
      where: { id },
      include: experienceInclude,
    });
    if (!existing) throw new AppError(404, "EXPERIENCE_NOT_FOUND", "Experience not found.");
    if (existing.hostId !== hostId) {
      throw new AppError(403, "FORBIDDEN", "You can only manage experiences you host.");
    }
    if (existing.moderationStatus === "HIDDEN") {
      throw new AppError(403, "CONTENT_MODERATED", "Moderated experiences cannot be edited.");
    }
    if (existing.status === "CANCELLED") {
      throw new AppError(409, "EXPERIENCE_CANCELLED", "Cancelled experiences cannot be edited.");
    }
    if (
      existing.status === "PUBLISHED" &&
      input.communityId !== undefined &&
      input.communityId !== existing.communityId
    ) {
      throw new AppError(
        409,
        "COMMUNITY_LOCKED",
        "Community assignment cannot be changed after publishing."
      );
    }

    const merged = {
      title: input.title !== undefined ? input.title : existing.title,
      description: input.description !== undefined ? input.description : existing.description,
      categoryId: input.categoryId !== undefined ? input.categoryId : existing.categoryId,
      locationId: input.locationId !== undefined ? input.locationId : existing.locationId,
      communityId: input.communityId !== undefined ? input.communityId : existing.communityId,
      type: input.type ?? existing.type,
      meetingPoint: input.meetingPoint !== undefined ? input.meetingPoint : existing.meetingPoint,
      destination: input.destination !== undefined ? input.destination : existing.destination,
      latitude: input.latitude !== undefined ? input.latitude : existing.latitude,
      longitude: input.longitude !== undefined ? input.longitude : existing.longitude,
      startsAt: input.startsAt !== undefined ? input.startsAt : existing.startsAt,
      endsAt: input.endsAt !== undefined ? input.endsAt : existing.endsAt,
      maxCapacity: input.maxCapacity !== undefined ? input.maxCapacity : existing.maxCapacity,
      joiningMethod: input.joiningMethod ?? existing.joiningMethod,
      requirements: input.requirements !== undefined ? input.requirements : existing.requirements,
    };

    if ((merged.latitude === null) !== (merged.longitude === null)) {
      throw new AppError(
        400,
        "INVALID_COORDINATES",
        "Provide both latitude and longitude, or clear both."
      );
    }

    if (merged.startsAt && merged.endsAt && merged.endsAt.getTime() <= merged.startsAt.getTime()) {
      throw new AppError(400, "INVALID_SCHEDULE", "End time must be later than start time.");
    }

    if (merged.maxCapacity !== null) {
      const confirmedCount = await tx.experienceParticipant.count({
        where: { experienceId: id, status: "CONFIRMED" },
      });
      if (merged.maxCapacity < confirmedCount) {
        throw new AppError(
          409,
          "CAPACITY_BELOW_CONFIRMED",
          `Capacity cannot be reduced below ${confirmedCount} confirmed participants.`
        );
      }
    }

    if (existing.status === "PUBLISHED") {
      const valid = publishCandidate.safeParse(merged);
      if (!valid.success) {
        throw new AppError(
          400,
          "INVALID_PUBLISHED_EXPERIENCE",
          valid.error.issues[0]?.message ?? "Published experiences require complete valid details."
        );
      }
      if (
        input.startsAt !== undefined &&
        merged.startsAt &&
        merged.startsAt.getTime() <= Date.now()
      ) {
        throw new AppError(400, "START_TIME_IN_PAST", "Start time must remain in the future.");
      }
    }

    if (input.communityId !== undefined && merged.communityId) {
      await assertCanHostForCommunity(tx, merged.communityId, hostId);
    }

    const nextSlug =
      existing.status === "DRAFT" &&
      input.title &&
      existing.slug.startsWith("experience-")
        ? makeSlug(input.title)
        : existing.slug;

    const saved = await tx.experience.update({
      where: { id },
      data: {
        ...merged,
        slug: nextSlug,
      },
      include: experienceInclude,
    });

    if (existing.status === "PUBLISHED") {
      const changedFields: string[] = [];
      if (merged.title !== existing.title) changedFields.push("title");
      if (merged.startsAt?.getTime() !== existing.startsAt?.getTime()) changedFields.push("startsAt");
      if (merged.endsAt?.getTime() !== existing.endsAt?.getTime()) changedFields.push("endsAt");
      if (merged.locationId !== existing.locationId) changedFields.push("location");
      if (merged.meetingPoint !== existing.meetingPoint) changedFields.push("meetingPoint");
      if (merged.destination !== existing.destination) changedFields.push("destination");

      if (changedFields.includes("startsAt")) {
        await syncExperienceReminders(tx, {
          experienceId: id,
          status: "PUBLISHED",
          startsAt: saved.startsAt,
        });
      }

      if (changedFields.length > 0) {
        await recordNotificationEvent(tx, {
          eventType: "EXPERIENCE_UPDATED",
          payload: { actorId: hostId, experienceId: id, changedFields },
          dedupKey: `exp-upd:${id}:${saved.updatedAt.getTime()}`,
        });
      }
    }

    return saved;
  });

  return toHostDto(updated);
}

export async function publishExperience(db: PrismaClient, id: string, hostId: string) {
  await assertNoActiveRestriction(db, hostId, "HOSTING_RESTRICTION", "publish experiences");
  const existing = await loadOwnedExperience(db, id, hostId);
  if (existing.moderationStatus === "HIDDEN") {
    throw new AppError(403, "CONTENT_MODERATED", "Moderated experiences cannot be published.");
  }
  if (existing.status === "CANCELLED") {
    throw new AppError(
      409,
      "CANNOT_REPUBLISH_CANCELLED",
      "Cancelled experiences cannot be republished."
    );
  }
  if (existing.status === "PUBLISHED") {
    throw new AppError(409, "ALREADY_PUBLISHED", "This experience is already published.");
  }

  const candidate = publishCandidate.safeParse({
    title: existing.title ?? "",
    description: existing.description ?? "",
    categoryId: existing.categoryId ?? "",
    locationId: existing.locationId ?? "",
    type: existing.type,
    meetingPoint: existing.meetingPoint ?? "",
    destination: existing.destination,
    latitude: existing.latitude,
    longitude: existing.longitude,
    startsAt: existing.startsAt ?? undefined,
    endsAt: existing.endsAt ?? undefined,
    maxCapacity: existing.maxCapacity ?? undefined,
    joiningMethod: existing.joiningMethod,
    requirements: existing.requirements,
  });

  if (!candidate.success) {
    throw new AppError(
      400,
      "INCOMPLETE_EXPERIENCE",
      candidate.error.issues[0]?.message ?? "Complete all required details before publishing."
    );
  }

  const now = new Date();
  if (candidate.data.startsAt.getTime() <= now.getTime()) {
    throw new AppError(
      400,
      "START_TIME_IN_PAST",
      "Start time must be in the future before publishing."
    );
  }

  await assertReferencesExist(db, candidate.data.categoryId, candidate.data.locationId);
  if (existing.communityId) {
    await assertCanHostForCommunity(db, existing.communityId, hostId);
  }

  const published = await db.$transaction(async (tx) => {
    const result = await tx.experience.updateMany({
      where: { id, hostId, status: "DRAFT" },
      data: { status: "PUBLISHED", publishedAt: now },
    });
    if (result.count !== 1) {
      throw new AppError(409, "LIFECYCLE_CONFLICT", "Experience status changed concurrently.");
    }
    const row = await tx.experience.findUniqueOrThrow({ where: { id }, include: experienceInclude });
    await syncExperienceReminders(tx, {
      experienceId: id,
      status: "PUBLISHED",
      startsAt: row.startsAt,
      now,
    });
    return row;
  });

  return toHostDto(published, now);
}

export async function cancelExperience(db: PrismaClient, id: string, hostId: string) {
  const existing = await loadOwnedExperience(db, id, hostId);
  if (existing.status === "DRAFT") {
    throw new AppError(
      409,
      "CANNOT_CANCEL_DRAFT",
      "Drafts cannot be cancelled. Delete the draft instead."
    );
  }
  if (existing.status === "CANCELLED") {
    throw new AppError(409, "ALREADY_CANCELLED", "This experience is already cancelled.");
  }

  const cancelled = await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "public"."Experience" WHERE id = ${id}::uuid FOR UPDATE`;
    const result = await tx.experience.updateMany({
      where: { id, hostId, status: "PUBLISHED" },
      data: { status: "CANCELLED" },
    });
    if (result.count !== 1) {
      throw new AppError(409, "LIFECYCLE_CONFLICT", "Experience status changed concurrently.");
    }
    await cancelExperienceReminders(tx, id);
    await recordNotificationEvent(tx, {
      eventType: "EXPERIENCE_CANCELLED",
      payload: { actorId: hostId, experienceId: id },
      dedupKey: `exp-cancel:${id}`,
    });
    await tx.conversation.updateMany({
      where: { experienceId: id },
      data: { updatedAt: new Date() },
    });
    return tx.experience.findUniqueOrThrow({ where: { id }, include: experienceInclude });
  });

  return toHostDto(cancelled);
}

export async function deleteDraftExperience(
  db: PrismaClient,
  id: string,
  hostId: string,
  storage?: ObjectStorage
) {
  const existing = await loadOwnedExperience(db, id, hostId);
  if (existing.status !== "DRAFT") {
    throw new AppError(
      409,
      "CANNOT_DELETE_NON_DRAFT",
      "Only unpublished drafts can be permanently deleted."
    );
  }

  const storageKey = existing.coverImage?.storageKey;
  const deleted = await db.experience.deleteMany({
    where: { id, hostId, status: "DRAFT" },
  });
  if (deleted.count !== 1) {
    throw new AppError(409, "LIFECYCLE_CONFLICT", "Only unpublished drafts can be deleted.");
  }

  let storageCleanupFailed = false;
  if (storageKey && storage) {
    try {
      await deleteCoverImage(storage, storageKey);
    } catch {
      storageCleanupFailed = true;
    }
  }

  return { deleted: true, id, storageCleanupFailed };
}

export async function getHostExperience(db: PrismaClient, id: string, hostId: string) {
  const row = await loadOwnedExperience(db, id, hostId);
  return toHostDto(row);
}

export async function listHostExperiences(
  db: PrismaClient,
  hostId: string,
  query: HostExperiencesQuery
) {
  const now = new Date();
  const { lifecycle } = query;
  const statusFilter: Prisma.ExperienceWhereInput =
    lifecycle === "draft"
      ? { status: "DRAFT" }
      : lifecycle === "cancelled"
        ? { status: "CANCELLED" }
        : lifecycle === "all"
          ? {}
          : { status: "PUBLISHED" };

  const rows = await db.experience.findMany({
    where: { hostId, ...statusFilter },
    include: experienceInclude,
    orderBy: [{ updatedAt: "desc" }],
  });

  const mapped = rows.map((row) => toHostDto(row, now));
  if (lifecycle === "all") return mapped;

  const targetState: Record<Exclude<HostExperiencesQuery["lifecycle"], "all">, TemporalState> = {
    draft: "DRAFT",
    upcoming: "UPCOMING",
    ongoing: "ONGOING",
    past: "COMPLETED",
    cancelled: "CANCELLED",
  };
  return mapped.filter((item) => item.temporalState === targetState[lifecycle]);
}

export async function getPublicExperienceBySlug(
  db: PrismaClient,
  slug: string,
  viewerUserId?: string
) {
  const row = await db.experience.findUnique({
    where: { slug },
    include: experienceInclude,
  });
  if (
    !row ||
    row.status === "DRAFT" ||
    row.moderationStatus !== "VISIBLE" ||
    row.community?.moderationStatus === "HIDDEN"
  ) {
    throw new AppError(404, "EXPERIENCE_NOT_FOUND", "Experience not found.");
  }
  const hasAccess = await canAccessExperienceCommunity(db, row.community, row.hostId, viewerUserId);
  if (!hasAccess) {
    throw new AppError(404, "EXPERIENCE_NOT_FOUND", "Experience not found.");
  }

  if (!viewerUserId) {
    return toPublicDto(row);
  }

  const [saved, participation] = await Promise.all([
    db.savedExperience.findUnique({
      where: { userId_experienceId: { userId: viewerUserId, experienceId: row.id } },
      select: { experienceId: true },
    }),
    db.experienceParticipant.findUnique({
      where: { experienceId_userId: { experienceId: row.id, userId: viewerUserId } },
      select: { status: true },
    }),
  ]);

  return toPublicDto(row, new Date(), {
    isSaved: Boolean(saved),
    myParticipationStatus: participation?.status ?? null,
    isHost: row.hostId === viewerUserId,
  });
}

export async function listPublicExperiences(
  db: PrismaClient,
  query: ExperienceListQuery,
  viewerUserId?: string
) {
  const now = new Date();
  if (query.communityId) {
    const community = await db.community.findUnique({
      where: { id: query.communityId },
      select: { id: true, visibility: true, moderationStatus: true },
    });
    if (!community || community.moderationStatus === "HIDDEN") {
      throw new AppError(404, "COMMUNITY_NOT_FOUND", "Community not found.");
    }
    if (community.visibility === "PRIVATE") {
      const member = viewerUserId
        ? await db.communityMember.findUnique({
            where: { communityId_userId: { communityId: community.id, userId: viewerUserId } },
            select: { status: true },
          })
        : null;
      if (!member || member.status !== "ACTIVE") {
        throw new AppError(
          403,
          "COMMUNITY_MEMBERSHIP_REQUIRED",
          "Only active members can view experiences in a private community."
        );
      }
    }
  }

  const where: Prisma.ExperienceWhereInput = {
    status: "PUBLISHED",
    AND: [experienceVisibilityFilter(viewerUserId)],
  };

  if (query.locationId) where.locationId = query.locationId;
  if (query.categoryId) where.categoryId = query.categoryId;
  if (query.communityId) where.communityId = query.communityId;
  if (query.category) where.category = { slug: query.category, isActive: true };
  if (query.type) where.type = query.type;

  if (query.q) {
    where.OR = [
      { title: { contains: query.q, mode: "insensitive" } },
      { description: { contains: query.q, mode: "insensitive" } },
      { destination: { contains: query.q, mode: "insensitive" } },
    ];
  }

  const startsFilter: Prisma.DateTimeNullableFilter<"Experience"> = {};
  if (query.timeframe !== "all") {
    where.endsAt = { gt: now };
  }

  if (query.timeframe === "today") {
    startsFilter.lte = endOfRegionDay(now);
  } else if (query.timeframe === "week") {
    const nextWeek = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
    startsFilter.lte = nextWeek;
  } else if (query.timeframe === "month") {
    const nextMonth = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
    startsFilter.lte = nextMonth;
  }

  if (query.from) startsFilter.gte = query.from;
  if (query.to) startsFilter.lte = query.to;
  if (Object.keys(startsFilter).length > 0) {
    where.startsAt = startsFilter;
  }

  const orderBy: Prisma.ExperienceOrderByWithRelationInput[] =
    query.sort === "newest"
      ? [{ publishedAt: "desc" }, { createdAt: "desc" }]
      : [{ startsAt: "asc" }, { publishedAt: "desc" }];

  const skip = (query.page - 1) * query.limit;

  const pageRows = await db.experience.findMany({
    where, select: publicExperienceSelect, orderBy, skip, take: query.limit + 1,
  });
  const rows = pageRows.slice(0, query.limit);
  // A nonempty final page (or an empty first page) determines the exact total.
  const experienceIds = rows.map((row) => row.id);
  const [total, saved, participation] = await Promise.all([
    pageRows.length <= query.limit && (pageRows.length > 0 || skip === 0)
      ? skip + pageRows.length
      : db.experience.count({ where }),
    viewerUserId && experienceIds.length ? db.savedExperience.findMany({
      where: { userId: viewerUserId, experienceId: { in: experienceIds } },
      select: { experienceId: true },
    }) : [],
    viewerUserId && experienceIds.length ? db.experienceParticipant.findMany({
      where: { userId: viewerUserId, experienceId: { in: experienceIds } },
      select: { experienceId: true, status: true },
    }) : [],
  ]);
  const savedIds = new Set(saved.map((row) => row.experienceId));
  const participationMap = new Map(participation.map((row) => [row.experienceId, row.status]));
  const totalPages = Math.max(1, Math.ceil(total / query.limit));
  return {
    items: rows.map((row) =>
      toPublicDto(
        row,
        now,
        viewerUserId
          ? {
              isSaved: savedIds.has(row.id),
              myParticipationStatus: participationMap.get(row.id) ?? null,
              isHost: row.hostId === viewerUserId,
            }
          : undefined
      )
    ),
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages,
      hasMore: query.page < totalPages,
    },
  };
}

export async function uploadExperienceCover(
  db: PrismaClient,
  id: string,
  hostId: string,
  fileBuffer: Buffer,
  storage: ObjectStorage | undefined
) {
  await assertNoActiveRestriction(db, hostId, "HOSTING_RESTRICTION", "update experience covers");
  if (!storage) {
    throw new AppError(
      503,
      "STORAGE_UNAVAILABLE",
      "Image storage is temporarily unavailable."
    );
  }

  const existing = await loadOwnedExperience(db, id, hostId);
  if (existing.moderationStatus === "HIDDEN") {
    throw new AppError(
      403,
      "CONTENT_MODERATED",
      "Cover image cannot be changed on a moderated experience."
    );
  }
  if (existing.status === "CANCELLED") {
    throw new AppError(
      409,
      "EXPERIENCE_CANCELLED",
      "Cover image cannot be changed on a cancelled experience."
    );
  }

  const processed = await processCoverImage(fileBuffer);
  const newKey = buildExperienceCoverKey(id, processed.extension);

  await putCoverImage(storage, newKey, processed);

  let previousKey: string | undefined;
  let updatedRow: ExperienceRow;
  try {
    updatedRow = await db.$transaction(async (tx) => {
      await tx.$queryRaw `SELECT id FROM "public"."Experience" WHERE id = ${id}::uuid FOR UPDATE`;
      const current = await tx.experience.findUnique({
        where: { id },
        include: { coverImage: { select: { storageKey: true } } },
      });
      if (!current || current.hostId !== hostId) {
        throw new AppError(403, "FORBIDDEN", "You can only manage experiences you host.");
      }
      if (current.moderationStatus === "HIDDEN") {
        throw new AppError(403, "CONTENT_MODERATED", "Cover image cannot be changed on a moderated experience.");
      }
      if (current.status === "CANCELLED") {
        throw new AppError(
          409,
          "EXPERIENCE_CANCELLED",
          "Cover image cannot be changed on a cancelled experience."
        );
      }

      previousKey = current.coverImage?.storageKey;

      await tx.experienceMedia.upsert({
        where: { experienceId: id },
        create: {
          experienceId: id,
          storageKey: newKey,
          mimeType: processed.mimeType,
          fileSize: processed.fileSize,
        },
        update: {
          storageKey: newKey,
          mimeType: processed.mimeType,
          fileSize: processed.fileSize,
        },
      });

      return tx.experience.findUniqueOrThrow({ where: { id }, include: experienceInclude });
    });
  } catch (error) {
    try {
      await deleteCoverImage(storage, newKey);
    } catch {
      // Best-effort compensating cleanup on DB failure.
    }
    throw error;
  }

  let cleanupFailed = false;
  if (previousKey && previousKey !== newKey) {
    try {
      await deleteCoverImage(storage, previousKey);
    } catch {
      cleanupFailed = true;
    }
  }

  return {
    experience: toHostDto(updatedRow),
    cleanupFailed,
  };
}

export async function removeExperienceCover(
  db: PrismaClient,
  id: string,
  hostId: string,
  storage?: ObjectStorage
) {
  await assertNoActiveRestriction(db, hostId, "HOSTING_RESTRICTION", "update experience covers");
  const { updatedRow, previousKey } = await db.$transaction(async (tx) => {
    await tx.$queryRaw `SELECT id FROM "public"."Experience" WHERE id = ${id}::uuid FOR UPDATE`;
    const existing = await loadOwnedExperience(tx, id, hostId);
    if (existing.moderationStatus === "HIDDEN") {
      throw new AppError(403, "CONTENT_MODERATED", "Cover image cannot be changed on a moderated experience.");
    }
    if (existing.status === "CANCELLED") {
      throw new AppError(409, "EXPERIENCE_CANCELLED", "Cover image cannot be changed on a cancelled experience.");
    }
    const previousKey = existing.coverImage?.storageKey;
    if (!previousKey) return { updatedRow: existing, previousKey };
    await tx.experienceMedia.deleteMany({ where: { experienceId: id } });
    const updatedRow = await tx.experience.findUniqueOrThrow({ where: { id }, include: experienceInclude });
    return { updatedRow, previousKey };
  });
  let cleanupFailed = false;
  if (storage && previousKey) {
    try {
      await deleteCoverImage(storage, previousKey);
    } catch {
      cleanupFailed = true;
    }
  }

  return { experience: toHostDto(updatedRow), cleanupFailed };
}

export async function getPublicExperienceCover(
  db: PrismaClient,
  id: string,
  storage: ObjectStorage | undefined,
  viewerUserId?: string,
  image: CoverImageQuery = {}
) {
  if (!storage) {
    throw new AppError(503, "STORAGE_UNAVAILABLE", "Image storage is temporarily unavailable.");
  }

  const row = await db.experience.findUnique({
    where: { id },
    select: {
      status: true,
      moderationStatus: true,
      hostId: true,
      community: { select: { id: true, visibility: true, moderationStatus: true } },
      coverImage: { select: { storageKey: true, mimeType: true } },
    },
  });

  if (
    !row ||
    row.status !== "PUBLISHED" ||
    row.moderationStatus !== "VISIBLE" ||
    row.community?.moderationStatus === "HIDDEN" ||
    !row.coverImage
  ) {
    throw new AppError(404, "COVER_NOT_FOUND", "Cover image not found.");
  }

  const hasAccess = await canAccessExperienceCommunity(db, row.community, row.hostId, viewerUserId);
  if (!hasAccess) {
    throw new AppError(404, "COVER_NOT_FOUND", "Cover image not found.");
  }

  const object = await getCoverImage(
    storage, row.coverImage.storageKey, row.coverImage.mimeType, image.size
  );
  if (!object) {
    throw new AppError(404, "COVER_NOT_FOUND", "Cover image not found.");
  }

  return {
    body: object.body,
    mimeType: object.mimeType,
    // Private club covers must be authorized on every view.
    cacheable:
      row.community?.visibility !== "PRIVATE" && image.v === imageVersion(row.coverImage.storageKey),
  };
}

export async function getHostExperienceCover(
  db: PrismaClient,
  id: string,
  hostId: string,
  storage: ObjectStorage | undefined
) {
  if (!storage) {
    throw new AppError(503, "STORAGE_UNAVAILABLE", "Image storage is temporarily unavailable.");
  }

  const row = await db.experience.findUnique({
    where: { id },
    select: {
      hostId: true,
      coverImage: { select: { storageKey: true, mimeType: true } },
    },
  });

  if (!row) throw new AppError(404, "EXPERIENCE_NOT_FOUND", "Experience not found.");
  if (row.hostId !== hostId) {
    throw new AppError(403, "FORBIDDEN", "You can only access cover images you host.");
  }
  if (!row.coverImage) {
    throw new AppError(404, "COVER_NOT_FOUND", "Cover image not found.");
  }

  const object = await storage.getObject(row.coverImage.storageKey);
  if (!object) {
    throw new AppError(404, "COVER_NOT_FOUND", "Cover image not found.");
  }

  return {
    body: object.body,
    mimeType: row.coverImage.mimeType,
  };
}
