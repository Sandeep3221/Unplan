import type {
  CommunityRole,
  Prisma,
  PrismaClient,
} from "../../generated/prisma/client.ts";
import { AppError } from "../../lib/http-error.ts";
import { processImage } from "../../lib/image.ts";
import { buildCommunityPostMediaKey, type ObjectStorage } from "../../lib/storage.ts";
import { recordNotificationEvent } from "../notifications/notifications.events.ts";
import { assertNoActiveRestriction } from "../moderation/restrictions.ts";
import type {
  CommentsListQuery,
  CreateCommentInput,
  CreatePostInput,
  FeedListQuery,
  UpdatePostInput,
} from "./communities.validation.ts";

const postInclude = {
  author: { select: { id: true, username: true, displayName: true, profileImageUrl: true } },
  media: { select: { id: true, storageKey: true, mimeType: true, fileSize: true } },
  _count: {
    select: {
      likes: true,
      comments: { where: { moderationStatus: "VISIBLE" } },
    },
  },
} as const;

type PostRow = Prisma.CommunityPostGetPayload<{ include: typeof postInclude }>;

function canDeletePost(
  viewerId: string | undefined,
  viewerRole: CommunityRole | null,
  ownerId: string,
  authorId: string
): boolean {
  if (!viewerId || !viewerRole) return false;
  if (authorId === viewerId) return true;
  if (viewerRole === "OWNER") return true;
  return viewerRole === "MODERATOR" && authorId !== ownerId;
}

function formatPostDto(
  row: PostRow,
  ownerId: string,
  isCommunityArchived: boolean,
  options: {
    viewerId?: string;
    viewerRole: CommunityRole | null;
    likedByMe: boolean;
    authorRole?: CommunityRole | null;
  }
) {
  const isAuthor = Boolean(options.viewerId && row.authorId === options.viewerId);
  const activeCommunity = !isCommunityArchived;

  return {
    id: row.id,
    communityId: row.communityId,
    content: row.content,
    type: row.type,
    isPinned: row.isPinned,
    author: {
      username: row.author.username,
      displayName: row.author.displayName,
      profileImageUrl: row.author.profileImageUrl,
      role: options.authorRole ?? null,
    },
    media: row.media
      ? {
          id: row.media.id,
          mimeType: row.media.mimeType,
          fileSize: row.media.fileSize,
          url: `/api/v1/communities/${row.communityId}/posts/${row.id}/media`,
        }
      : null,
    likeCount: row._count.likes,
    commentCount: row._count.comments,
    likedByMe: options.likedByMe,
    canEdit: activeCommunity && isAuthor && Boolean(options.viewerRole),
    canDelete:
      activeCommunity &&
      canDeletePost(options.viewerId, options.viewerRole, ownerId, row.authorId),
    canPin:
      activeCommunity &&
      (options.viewerRole === "OWNER" || options.viewerRole === "MODERATOR"),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

async function getCommunityAndViewerRole(
  db: PrismaClient,
  communityId: string,
  userId?: string
) {
  const community = await db.community.findUnique({
    where: { id: communityId },
    select: { id: true, ownerId: true, visibility: true, status: true, moderationStatus: true },
  });
  if (!community || community.moderationStatus === "HIDDEN") {
    throw new AppError(404, "COMMUNITY_NOT_FOUND", "Community not found.");
  }

  const membership = userId
    ? await db.communityMember.findUnique({
        where: { communityId_userId: { communityId, userId } },
        select: { status: true, role: true },
      })
    : null;

  const viewerRole = membership?.status === "ACTIVE" ? membership.role : null;
  return { community, viewerRole };
}

function assertCanContribute(
  community: { status: "ACTIVE" | "ARCHIVED" },
  viewerRole: CommunityRole | null
): asserts viewerRole is CommunityRole {
  if (community.status === "ARCHIVED") {
    throw new AppError(409, "COMMUNITY_ARCHIVED", "Archived communities are read-only.");
  }
  if (!viewerRole) {
    throw new AppError(
      403,
      "COMMUNITY_MEMBERSHIP_REQUIRED",
      "Only active community members can perform this action."
    );
  }
}

export async function listCommunityPosts(
  db: PrismaClient,
  communityId: string,
  query: FeedListQuery,
  viewerUserId?: string
) {
  const { community, viewerRole } = await getCommunityAndViewerRole(db, communityId, viewerUserId);

  if (community.visibility === "PRIVATE" && !viewerRole) {
    throw new AppError(
      403,
      "COMMUNITY_MEMBERSHIP_REQUIRED",
      "Only active members can view posts in a private community."
    );
  }

  const where = { communityId, moderationStatus: "VISIBLE" as const };
  const skip = (query.page - 1) * query.limit;

  const [total, rows] = await db.$transaction([
    db.communityPost.count({ where }),
    db.communityPost.findMany({
      where,
      include: postInclude,
      orderBy: [{ isPinned: "desc" }, { createdAt: "desc" }],
      skip,
      take: query.limit,
    }),
  ]);

  let likedIds = new Set<string>();
  let authorRoleMap = new Map<string, CommunityRole>();

  if (rows.length > 0) {
    const authorIds = [...new Set(rows.map((r) => r.authorId))];
    const [likes, authorMemberships] = await Promise.all([
      viewerUserId
        ? db.communityPostLike.findMany({
            where: { userId: viewerUserId, postId: { in: rows.map((r) => r.id) } },
            select: { postId: true },
          })
        : Promise.resolve([]),
      db.communityMember.findMany({
        where: { communityId, status: "ACTIVE", userId: { in: authorIds } },
        select: { userId: true, role: true },
      }),
    ]);
    likedIds = new Set(likes.map((l) => l.postId));
    authorRoleMap = new Map(authorMemberships.map((m) => [m.userId, m.role]));
  }

  const totalPages = Math.max(1, Math.ceil(total / query.limit));
  const archived = community.status === "ARCHIVED";

  return {
    items: rows.map((row) =>
      formatPostDto(row, community.ownerId, archived, {
        viewerId: viewerUserId,
        viewerRole,
        likedByMe: likedIds.has(row.id),
        authorRole: authorRoleMap.get(row.authorId) ?? null,
      })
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

export async function createCommunityPost(
  db: PrismaClient,
  communityId: string,
  authorId: string,
  input: CreatePostInput
) {
  await assertNoActiveRestriction(db, authorId, "COMMUNITY_RESTRICTION", "publish community posts");
  const { community, viewerRole } = await getCommunityAndViewerRole(db, communityId, authorId);
  assertCanContribute(community, viewerRole);

  const isPrivileged = viewerRole === "OWNER" || viewerRole === "MODERATOR";
  if ((input.type === "ANNOUNCEMENT" || input.isPinned) && !isPrivileged) {
    throw new AppError(
      403,
      "FORBIDDEN",
      "Only community owners and moderators can publish or pin announcements."
    );
  }

  const created = await db.$transaction(async (tx) => {
    const post = await tx.communityPost.create({
      data: {
        communityId,
        authorId,
        content: input.content,
        type: input.type,
        isPinned: input.isPinned,
      },
      include: postInclude,
    });
    if (input.type === "ANNOUNCEMENT") {
      await recordNotificationEvent(tx, {
        eventType: "COMMUNITY_ANNOUNCEMENT",
        payload: { actorId: authorId, communityId, postId: post.id },
        dedupKey: `club-ann:${post.id}`,
      });
    }
    return post;
  });

  return formatPostDto(created, community.ownerId, false, {
    viewerId: authorId,
    viewerRole,
    likedByMe: false,
    authorRole: viewerRole,
  });
}

export async function updateCommunityPost(
  db: PrismaClient,
  communityId: string,
  postId: string,
  actorId: string,
  input: UpdatePostInput
) {
  const { community, viewerRole } = await getCommunityAndViewerRole(db, communityId, actorId);
  assertCanContribute(community, viewerRole);

  const existing = await db.communityPost.findUnique({
    where: { id: postId },
    include: postInclude,
  });
  if (!existing || existing.communityId !== communityId || existing.moderationStatus === "HIDDEN") {
    throw new AppError(404, "POST_NOT_FOUND", "Post not found.");
  }

  const isPrivileged = viewerRole === "OWNER" || viewerRole === "MODERATOR";
  const isAuthor = existing.authorId === actorId;

  if (!isAuthor && !(isPrivileged && existing.authorId !== community.ownerId)) {
    throw new AppError(403, "FORBIDDEN", "You do not have permission to edit this post.");
  }
  if (input.content !== undefined && !isAuthor) {
    throw new AppError(403, "FORBIDDEN", "Only the post author can edit post text.");
  }
  if ((input.type === "ANNOUNCEMENT" || input.isPinned !== undefined) && !isPrivileged) {
    throw new AppError(
      403,
      "FORBIDDEN",
      "Only owners and moderators can change announcement or pinned status."
    );
  }

  const updated = await db.$transaction(async (tx) => {
    const row = await tx.communityPost.update({
      where: { id: postId },
      data: {
        ...(input.content !== undefined ? { content: input.content } : {}),
        ...(input.type !== undefined ? { type: input.type } : {}),
        ...(input.isPinned !== undefined ? { isPinned: input.isPinned } : {}),
      },
      include: postInclude,
    });
    if (existing.type !== "ANNOUNCEMENT" && row.type === "ANNOUNCEMENT") {
      await recordNotificationEvent(tx, {
        eventType: "COMMUNITY_ANNOUNCEMENT",
        payload: { actorId, communityId, postId: row.id },
        dedupKey: `club-ann:${row.id}`,
      });
    }
    return row;
  });

  const [liked, authorMember] = await Promise.all([
    db.communityPostLike.findUnique({
      where: { postId_userId: { postId, userId: actorId } },
      select: { postId: true },
    }),
    db.communityMember.findUnique({
      where: { communityId_userId: { communityId, userId: updated.authorId } },
      select: { status: true, role: true },
    }),
  ]);

  return formatPostDto(updated, community.ownerId, false, {
    viewerId: actorId,
    viewerRole,
    likedByMe: Boolean(liked),
    authorRole: authorMember?.status === "ACTIVE" ? authorMember.role : null,
  });
}

export async function deleteCommunityPost(
  db: PrismaClient,
  communityId: string,
  postId: string,
  actorId: string,
  storage?: ObjectStorage
) {
  const { community, viewerRole } = await getCommunityAndViewerRole(db, communityId, actorId);
  assertCanContribute(community, viewerRole);

  const existing = await db.$transaction(async (tx) => {
    await tx.$queryRaw `SELECT id FROM "public"."CommunityPost" WHERE id = ${postId}::uuid FOR UPDATE`;
    const existing = await tx.communityPost.findUnique({
      where: { id: postId },
      select: {
        id: true,
        communityId: true,
        authorId: true,
        moderationStatus: true,
        media: { select: { storageKey: true } },
      },
    });
    if (!existing || existing.communityId !== communityId || existing.moderationStatus === "HIDDEN") {
      throw new AppError(404, "POST_NOT_FOUND", "Post not found.");
    }

    if (!canDeletePost(actorId, viewerRole, community.ownerId, existing.authorId)) {
      throw new AppError(403, "FORBIDDEN", "You do not have permission to delete this post.");
    }

    await tx.communityPost.delete({ where: { id: postId } });
    return existing;
  });

  if (existing.media?.storageKey && storage) {
    try {
      await storage.deleteObject(existing.media.storageKey);
    } catch {
      // Best-effort cleanup after DB deletion.
    }
  }

  return { deleted: true, id: postId };
}

export async function uploadPostMedia(
  db: PrismaClient,
  communityId: string,
  postId: string,
  actorId: string,
  fileBuffer: Buffer,
  storage: ObjectStorage | undefined
) {
  if (!storage) {
    throw new AppError(503, "STORAGE_UNAVAILABLE", "Image storage is temporarily unavailable.");
  }

  const { community, viewerRole } = await getCommunityAndViewerRole(db, communityId, actorId);
  assertCanContribute(community, viewerRole);

  const existing = await db.communityPost.findUnique({
    where: { id: postId },
    select: {
      id: true,
      communityId: true,
      authorId: true,
      moderationStatus: true,
      media: { select: { storageKey: true } },
    },
  });
  if (!existing || existing.communityId !== communityId || existing.moderationStatus === "HIDDEN") {
    throw new AppError(404, "POST_NOT_FOUND", "Post not found.");
  }
  if (existing.authorId !== actorId) {
    throw new AppError(403, "FORBIDDEN", "Only the post author can attach a photo.");
  }

  const processed = await processImage(fileBuffer, { outputMaxSide: 1600, label: "Post photo" });
  const newKey = buildCommunityPostMediaKey(communityId, postId, processed.extension);
  await storage.putObject(newKey, processed.buffer, processed.mimeType);

  let previousKey: string | undefined;
  let updatedRow: PostRow;

  try {
    updatedRow = await db.$transaction(async (tx) => {
      await tx.$queryRaw `SELECT id FROM "public"."CommunityPost" WHERE id = ${postId}::uuid FOR UPDATE`;
      const current = await tx.communityPost.findUnique({
        where: { id: postId },
        include: { media: { select: { storageKey: true } } },
      });
      if (!current || current.communityId !== communityId || current.authorId !== actorId) {
        throw new AppError(403, "FORBIDDEN", "Only the post author can attach a photo.");
      }
      if (current.moderationStatus === "HIDDEN") {
        throw new AppError(404, "POST_NOT_FOUND", "Post not found.");
      }
      previousKey = current.media?.storageKey;

      await tx.communityPostMedia.upsert({
        where: { postId },
        create: {
          postId,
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

      return tx.communityPost.findUniqueOrThrow({ where: { id: postId }, include: postInclude });
    });
  } catch (error) {
    try {
      await storage.deleteObject(newKey);
    } catch {
      // Compensating cleanup.
    }
    throw error;
  }

  if (previousKey && previousKey !== newKey) {
    try {
      await storage.deleteObject(previousKey);
    } catch {
      // Best-effort old file cleanup.
    }
  }

  return formatPostDto(updatedRow, community.ownerId, false, {
    viewerId: actorId,
    viewerRole,
    likedByMe: false,
    authorRole: viewerRole,
  });
}

export async function getPostMedia(
  db: PrismaClient,
  communityId: string,
  postId: string,
  viewerUserId: string | undefined,
  storage: ObjectStorage | undefined
) {
  if (!storage) {
    throw new AppError(503, "STORAGE_UNAVAILABLE", "Image storage is temporarily unavailable.");
  }

  const { community, viewerRole } = await getCommunityAndViewerRole(db, communityId, viewerUserId);
  if (community.visibility === "PRIVATE" && !viewerRole) {
    throw new AppError(
      403,
      "COMMUNITY_MEMBERSHIP_REQUIRED",
      "Only active members can view photos in a private community."
    );
  }

  const post = await db.communityPost.findUnique({
    where: { id: postId },
    select: {
      communityId: true,
      moderationStatus: true,
      media: { select: { storageKey: true, mimeType: true } },
    },
  });
  if (!post || post.communityId !== communityId || post.moderationStatus === "HIDDEN" || !post.media) {
    throw new AppError(404, "IMAGE_NOT_FOUND", "Post image not found.");
  }

  const object = await storage.getObject(post.media.storageKey);
  if (!object) {
    throw new AppError(404, "IMAGE_NOT_FOUND", "Post image not found.");
  }

  return {
    body: object.body,
    mimeType: post.media.mimeType,
  };
}

export async function likeCommunityPost(
  db: PrismaClient,
  communityId: string,
  postId: string,
  userId: string
) {
  await assertNoActiveRestriction(db, userId, "COMMUNITY_RESTRICTION", "interact with community posts");
  const { community, viewerRole } = await getCommunityAndViewerRole(db, communityId, userId);
  assertCanContribute(community, viewerRole);

  const post = await db.communityPost.findUnique({
    where: { id: postId },
    select: { id: true, communityId: true, authorId: true, moderationStatus: true },
  });
  if (!post || post.communityId !== communityId || post.moderationStatus === "HIDDEN") {
    throw new AppError(404, "POST_NOT_FOUND", "Post not found.");
  }

  const hourBucket = Math.floor(Date.now() / 3_600_000);
  const likeCount = await db.$transaction(async (tx) => {
    await tx.communityPostLike.upsert({
      where: { postId_userId: { postId, userId } },
      create: { postId, userId },
      update: {},
    });
    if (post.authorId !== userId) {
      await recordNotificationEvent(tx, {
        eventType: "POST_LIKED",
        payload: { actorId: userId, communityId, postId },
        dedupKey: `like:${postId}:${userId}:${hourBucket}`,
      });
    }
    return tx.communityPostLike.count({ where: { postId } });
  });

  return { postId, likedByMe: true, likeCount };
}

export async function unlikeCommunityPost(
  db: PrismaClient,
  communityId: string,
  postId: string,
  userId: string
) {
  const { community, viewerRole } = await getCommunityAndViewerRole(db, communityId, userId);
  assertCanContribute(community, viewerRole);

  const post = await db.communityPost.findUnique({
    where: { id: postId },
    select: { id: true, communityId: true },
  });
  if (!post || post.communityId !== communityId) {
    throw new AppError(404, "POST_NOT_FOUND", "Post not found.");
  }

  await db.communityPostLike.deleteMany({
    where: { postId, userId },
  });

  const likeCount = await db.communityPostLike.count({ where: { postId } });
  return { postId, likedByMe: false, likeCount };
}

export async function listPostComments(
  db: PrismaClient,
  communityId: string,
  postId: string,
  query: CommentsListQuery,
  viewerUserId?: string
) {
  const { community, viewerRole } = await getCommunityAndViewerRole(db, communityId, viewerUserId);
  if (community.visibility === "PRIVATE" && !viewerRole) {
    throw new AppError(
      403,
      "COMMUNITY_MEMBERSHIP_REQUIRED",
      "Only active members can view comments in a private community."
    );
  }

  const post = await db.communityPost.findUnique({
    where: { id: postId },
    select: { id: true, communityId: true, moderationStatus: true },
  });
  if (!post || post.communityId !== communityId || post.moderationStatus === "HIDDEN") {
    throw new AppError(404, "POST_NOT_FOUND", "Post not found.");
  }

  const where = { postId, moderationStatus: "VISIBLE" as const };
  const skip = (query.page - 1) * query.limit;

  const [total, rows] = await db.$transaction([
    db.communityPostComment.count({ where }),
    db.communityPostComment.findMany({
      where,
      orderBy: [{ createdAt: "asc" }],
      skip,
      take: query.limit,
      select: {
        id: true,
        postId: true,
        authorId: true,
        content: true,
        createdAt: true,
        updatedAt: true,
        author: {
          select: { username: true, displayName: true, profileImageUrl: true },
        },
      },
    }),
  ]);

  const totalPages = Math.max(1, Math.ceil(total / query.limit));
  const archived = community.status === "ARCHIVED";

  return {
    items: rows.map((row) => ({
      id: row.id,
      postId: row.postId,
      content: row.content,
      author: row.author,
      canDelete:
        !archived &&
        canDeletePost(viewerUserId, viewerRole, community.ownerId, row.authorId),
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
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

export async function createPostComment(
  db: PrismaClient,
  communityId: string,
  postId: string,
  authorId: string,
  input: CreateCommentInput
) {
  await assertNoActiveRestriction(db, authorId, "COMMUNITY_RESTRICTION", "comment in communities");
  const { community, viewerRole } = await getCommunityAndViewerRole(db, communityId, authorId);
  assertCanContribute(community, viewerRole);

  const post = await db.communityPost.findUnique({
    where: { id: postId },
    select: { id: true, communityId: true, authorId: true, moderationStatus: true },
  });
  if (!post || post.communityId !== communityId || post.moderationStatus === "HIDDEN") {
    throw new AppError(404, "POST_NOT_FOUND", "Post not found.");
  }

  const created = await db.$transaction(async (tx) => {
    const comment = await tx.communityPostComment.create({
      data: {
        postId,
        authorId,
        content: input.content,
      },
      select: {
        id: true,
        postId: true,
        authorId: true,
        content: true,
        createdAt: true,
        updatedAt: true,
        author: {
          select: { username: true, displayName: true, profileImageUrl: true },
        },
      },
    });
    if (post.authorId !== authorId) {
      await recordNotificationEvent(tx, {
        eventType: "POST_COMMENTED",
        payload: { actorId: authorId, communityId, postId },
        dedupKey: `comment:${comment.id}`,
      });
    }
    return comment;
  });

  return {
    id: created.id,
    postId: created.postId,
    content: created.content,
    author: created.author,
    canDelete: true,
    createdAt: created.createdAt.toISOString(),
    updatedAt: created.updatedAt.toISOString(),
  };
}

export async function deletePostComment(
  db: PrismaClient,
  communityId: string,
  postId: string,
  commentId: string,
  actorId: string
) {
  const { community, viewerRole } = await getCommunityAndViewerRole(db, communityId, actorId);
  assertCanContribute(community, viewerRole);

  const comment = await db.communityPostComment.findUnique({
    where: { id: commentId },
    select: {
      id: true,
      authorId: true,
      postId: true,
      moderationStatus: true,
      post: { select: { communityId: true } },
    },
  });
  if (
    !comment ||
    comment.postId !== postId ||
    comment.post.communityId !== communityId ||
    comment.moderationStatus === "HIDDEN"
  ) {
    throw new AppError(404, "COMMENT_NOT_FOUND", "Comment not found.");
  }

  if (!canDeletePost(actorId, viewerRole, community.ownerId, comment.authorId)) {
    throw new AppError(403, "FORBIDDEN", "You do not have permission to delete this comment.");
  }

  await db.communityPostComment.delete({ where: { id: commentId } });
  return { deleted: true, id: commentId };
}
