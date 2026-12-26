import { randomUUID } from "node:crypto";
import type { Prisma, PrismaClient } from "../../generated/prisma/client.ts";
import type { TemporalState } from "../experiences/experiences.service.ts";
import { AppError } from "../../lib/http-error.ts";
import { processAvatarImage } from "../../lib/image.ts";
import { versionedImageUrl, type ObjectStorage } from "../../lib/storage.ts";
import { recordNotificationEvent } from "../notifications/notifications.events.ts";
import type { Identity } from "../auth/neon.ts";
import type { ProfileChanges } from "./validation.ts";

const profileFields = {
  username: true, displayName: true, email: true, bio: true, profileImageUrl: true,
  role: true, status: true,
  onboardingComplete: true, location: true,
  interests: { select: { interest: { select: { id: true, slug: true, name: true } } },
    orderBy: { interest: { name: "asc" } } },
} as const;

export async function syncIdentity(db: PrismaClient, identity: Identity) {
  const existing = await db.user.findUnique({
    where: { neonIdentityId: identity.sub },
    select: { id: true, email: true, status: true, role: true, onboardingComplete: true },
  });
  if (existing && (existing.email === identity.email || existing.status !== "ACTIVE")) return existing;
  return db.user.upsert({
    where: { neonIdentityId: identity.sub },
    create: { neonIdentityId: identity.sub, email: identity.email },
    update: { email: identity.email },
    select: { id: true, status: true, role: true, onboardingComplete: true },
  });
}

export function readProfileByIdentity(db: PrismaClient, identityId: string) {
  return db.user.findUnique({ where: { neonIdentityId: identityId }, select: { id: true, ...profileFields } });
}

export function readProfile(db: PrismaClient, userId: string) {
  return db.user.findUniqueOrThrow({ where: { id: userId, status: "ACTIVE" }, select: profileFields });
}

export function saveProfile(db: PrismaClient, userId: string, changes: ProfileChanges, complete: boolean) {
  const { interestIds, ...fields } = changes;
  return db.$transaction(async tx => {
    if (fields.locationId) {
      const loc = await tx.location.findUnique({
        where: { id: fields.locationId },
        select: { id: true, isActive: true },
      });
      if (!loc || !loc.isActive) {
        throw new AppError(400, "INVALID_LOCATION", "Choose an active location.");
      }
    }
    // Updating the parent first serializes concurrent replacements of its interest list.
    const prior = await tx.user.update({
      where: { id: userId, status: "ACTIVE" },
      data: { ...fields, updatedAt: new Date(), ...(complete && { onboardingComplete: true }) },
      select: { onboardingComplete: true },
    });
    if (complete && prior.onboardingComplete) {
      await recordNotificationEvent(tx, {
        eventType: "ACCOUNT_ESSENTIAL_NOTICE",
        payload: { recipientId: userId, noticeKey: "welcome" },
        dedupKey: `account-welcome:${userId}`,
      });
    }
    if (interestIds) {
      await tx.userInterest.deleteMany({ where: { userId } });
      await tx.userInterest.createMany({ data: interestIds.map(interestId => ({ userId, interestId })) });
    }
    return tx.user.findUniqueOrThrow({ where: { id: userId }, select: profileFields });
  });
}

const avatarPath = /^\/api\/v1\/avatars\/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\.webp)$/;

function avatarStorageKey(profileImageUrl: string | null): string | null {
  const file = profileImageUrl && avatarPath.exec(profileImageUrl)?.[1];
  return file ? `avatars/${file}` : null;
}

function requireStorage(storage?: ObjectStorage): ObjectStorage {
  if (!storage) {
    throw new AppError(503, "STORAGE_UNAVAILABLE", "Image storage is temporarily unavailable.");
  }
  return storage;
}

/** Swaps the stored photo path and removes the previous upload once the change commits. */
async function replaceAvatar(
  db: PrismaClient,
  userId: string,
  profileImageUrl: string | null,
  storage?: ObjectStorage
) {
  const { previous, profile } = await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "public"."User" WHERE id = ${userId}::uuid FOR UPDATE`;
    const current = await tx.user.findUniqueOrThrow({
      where: { id: userId, status: "ACTIVE" },
      select: { profileImageUrl: true },
    });
    const profile = await tx.user.update({
      where: { id: userId },
      data: { profileImageUrl },
      select: profileFields,
    });
    return { previous: avatarStorageKey(current.profileImageUrl), profile };
  });
  // The photo is already replaced, so a failed cleanup only leaves an unreferenced object.
  if (previous) await storage?.deleteObject(previous).catch(() => {});
  return profile;
}

export async function uploadAvatar(
  db: PrismaClient,
  userId: string,
  fileBuffer: Buffer,
  storage?: ObjectStorage
) {
  const store = requireStorage(storage);
  const photo = await processAvatarImage(fileBuffer);
  const file = `${userId}/${randomUUID()}.webp`;
  await store.putObject(`avatars/${file}`, photo, "image/webp");
  try {
    return await replaceAvatar(db, userId, `/api/v1/avatars/${file}`, store);
  } catch (error) {
    await store.deleteObject(`avatars/${file}`).catch(() => {});
    throw error;
  }
}

export function removeAvatar(db: PrismaClient, userId: string, storage?: ObjectStorage) {
  return replaceAvatar(db, userId, null, storage);
}

/** Serves a photo only while an active account still uses it. */
export async function readAvatar(db: PrismaClient, path: string, storage?: ObjectStorage) {
  const store = requireStorage(storage);
  const key = avatarStorageKey(path);
  const owner = key && await db.user.findFirst({
    where: { id: key.split("/")[1], profileImageUrl: path, status: "ACTIVE" },
    select: { id: true },
  });
  const photo = owner ? await store.getObject(key) : null;
  if (!photo) throw new AppError(404, "IMAGE_NOT_FOUND", "Profile photo not found.");
  return photo.body;
}

const publicHostedInclude = {
  category: { select: { id: true, name: true, slug: true } },
  location: { select: { id: true, name: true, district: true, state: true, country: true } },
  community: { select: { id: true, slug: true, name: true, visibility: true, status: true } },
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

type PublicHostedRow = Prisma.ExperienceGetPayload<{ include: typeof publicHostedInclude }>;

function formatHostedExperience(row: PublicHostedRow, now: Date) {
  const confirmedCount = row._count.participants;
  const remainingSpots =
    row.maxCapacity !== null ? Math.max(0, row.maxCapacity - confirmedCount) : null;
  let temporalState: TemporalState = "UPCOMING";
  if (row.endsAt && row.endsAt.getTime() <= now.getTime()) temporalState = "COMPLETED";
  else if (row.startsAt && row.startsAt.getTime() <= now.getTime()) temporalState = "ONGOING";

  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    description: row.description,
    type: row.type,
    status: row.status,
    temporalState,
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
    coverImage: row.coverImage
      ? {
          id: row.coverImage.id,
          mimeType: row.coverImage.mimeType,
          fileSize: row.coverImage.fileSize,
          url: versionedImageUrl(`/api/v1/experiences/${row.id}/cover`, row.coverImage.storageKey),
        }
      : null,
    publishedAt: row.publishedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function readPublicProfile(
  db: PrismaClient,
  usernameValue: string,
  viewerUserId?: string
) {
  const user = await db.user.findUnique({
    where: { username: usernameValue },
    select: {
      id: true,
      status: true,
      onboardingComplete: true,
      username: true,
      displayName: true,
      bio: true,
      profileImageUrl: true,
      location: { select: { id: true, name: true, district: true, state: true, country: true } },
      interests: {
        select: { interest: { select: { id: true, name: true, slug: true } } },
        orderBy: { interest: { name: "asc" } },
      },
    },
  });

  if (!user || user.status !== "ACTIVE" || !user.onboardingComplete || !user.username) {
    return null;
  }

  const now = new Date();
  const [hosted, publicMemberships, blockRows] = await Promise.all([
    db.experience.findMany({
      where: {
        hostId: user.id,
        status: "PUBLISHED",
        moderationStatus: "VISIBLE",
        endsAt: { gt: now },
        OR: [
          { communityId: null },
          { community: { visibility: "PUBLIC", moderationStatus: "VISIBLE" } },
        ],
      },
      include: publicHostedInclude,
      orderBy: [{ startsAt: "asc" }, { publishedAt: "desc" }],
      take: 12,
    }),
    db.communityMember.findMany({
      where: {
        userId: user.id,
        status: "ACTIVE",
        community: { visibility: "PUBLIC", status: "ACTIVE", moderationStatus: "VISIBLE" },
      },
      orderBy: [{ role: "asc" }, { joinedAt: "asc" }],
      take: 12,
      select: {
        role: true,
        community: {
          select: {
            id: true,
            slug: true,
            name: true,
            visibility: true,
            avatarStorageKey: true,
            coverStorageKey: true,
            category: { select: { id: true, name: true, slug: true } },
            location: { select: { id: true, name: true, district: true, state: true, country: true } },
            _count: { select: { members: { where: { status: "ACTIVE" } } } },
          },
        },
      },
    }),
    viewerUserId && viewerUserId !== user.id
      ? db.userBlock.findMany({
          where: {
            OR: [
              { blockerId: viewerUserId, blockedId: user.id },
              { blockerId: user.id, blockedId: viewerUserId },
            ],
          },
          select: { blockerId: true },
        })
      : Promise.resolve([]),
  ]);

  return {
    id: user.id,
    username: user.username,
    displayName: user.displayName,
    profileImageUrl: user.profileImageUrl,
    bio: user.bio,
    location: user.location,
    interests: user.interests.map((row) => row.interest),
    hostedExperiences: hosted.map((row) => formatHostedExperience(row, now)),
    publicCommunities: publicMemberships.map((row) => ({
      id: row.community.id,
      slug: row.community.slug,
      name: row.community.name,
      role: row.role,
      visibility: row.community.visibility,
      category: row.community.category,
      location: row.community.location,
      activeMemberCount: row.community._count.members,
      avatarUrl: row.community.avatarStorageKey
        ? versionedImageUrl(`/api/v1/communities/${row.community.id}/avatar`, row.community.avatarStorageKey)
        : null,
      coverUrl: row.community.coverStorageKey
        ? versionedImageUrl(`/api/v1/communities/${row.community.id}/cover`, row.community.coverStorageKey)
        : null,
    })),
    ...(viewerUserId
      ? {
          isSelf: viewerUserId === user.id,
          isBlockedByMe: blockRows.some((b) => b.blockerId === viewerUserId),
          hasBlockedMe: blockRows.some((b) => b.blockerId === user.id),
        }
      : {}),
  };
}
