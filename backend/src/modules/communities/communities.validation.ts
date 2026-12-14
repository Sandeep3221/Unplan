import { z } from "zod";

export const communityVisibilities = ["PUBLIC", "PRIVATE"] as const;
export const communityRoles = ["MODERATOR", "MEMBER"] as const;
export const membershipStatuses = ["PENDING", "ACTIVE", "REJECTED", "LEFT", "REMOVED"] as const;
export const communityPostTypes = ["DISCUSSION", "ANNOUNCEMENT"] as const;

const optionalTrimmed = (max: number) =>
  z.preprocess(
    (value) => (typeof value === "string" && value.trim() === "" ? null : value),
    z.string().trim().max(max).nullable().optional()
  );

export const communityIdParam = z.object({
  id: z.uuid(),
});

export const communityMemberParam = z.object({
  id: z.uuid(),
  memberId: z.uuid(),
});

export const communityPostParam = z.object({
  id: z.uuid(),
  postId: z.uuid(),
});

export const communityCommentParam = z.object({
  id: z.uuid(),
  postId: z.uuid(),
  commentId: z.uuid(),
});

export const communitySlugParam = z.object({
  slug: z.string().trim().min(1).max(140).regex(/^[a-z0-9-]+$/),
});

export const createCommunityInput = z.strictObject({
  name: z.string().trim().min(3, "Community name must be at least 3 characters.").max(100),
  description: z
    .string()
    .trim()
    .min(10, "Description must be at least 10 characters.")
    .max(1500),
  categoryId: z.uuid("Select an active category."),
  locationId: z.uuid("Select a town or location."),
  visibility: z.enum(communityVisibilities).default("PUBLIC"),
  guidelines: optionalTrimmed(1500),
});

export const updateCommunityInput = z.strictObject({
  name: z.string().trim().min(3, "Community name must be at least 3 characters.").max(100).optional(),
  description: z
    .string()
    .trim()
    .min(10, "Description must be at least 10 characters.")
    .max(1500)
    .optional(),
  categoryId: z.uuid("Select an active category.").optional(),
  locationId: z.uuid("Select a town or location.").optional(),
  visibility: z.enum(communityVisibilities).optional(),
  guidelines: optionalTrimmed(1500),
});

export const communityListQuery = z.object({
  locationId: z.preprocess((v) => (v === "" ? undefined : v), z.uuid().optional()),
  categoryId: z.preprocess((v) => (v === "" ? undefined : v), z.uuid().optional()),
  category: z.preprocess(
    (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
    z.string().trim().min(1).max(80).optional()
  ),
  visibility: z.preprocess(
    (v) => (v === "" ? undefined : v),
    z.enum(communityVisibilities).optional()
  ),
  q: z.preprocess(
    (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
    z.string().trim().max(80).optional()
  ),
  sort: z.enum(["members", "newest"]).default("members"),
  page: z.coerce.number().int().min(1).max(1000).default(1),
  limit: z.coerce.number().int().min(1).max(24).default(12),
});

export const myCommunitiesQuery = z.object({
  filter: z.enum(["all", "owned", "moderating", "joined", "pending"]).default("all"),
});

export const joinCommunityInput = z.strictObject({
  message: optionalTrimmed(300),
});

export const membersListQuery = z.object({
  status: z.enum(membershipStatuses).default("ACTIVE"),
  page: z.coerce.number().int().min(1).max(1000).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(24),
});

export const updateMemberRoleInput = z.strictObject({
  role: z.enum(communityRoles),
});

export const feedListQuery = z.object({
  page: z.coerce.number().int().min(1).max(1000).default(1),
  limit: z.coerce.number().int().min(1).max(30).default(15),
});

export const createPostInput = z.strictObject({
  content: z
    .string()
    .trim()
    .min(1, "Post content cannot be empty.")
    .max(2000, "Post content cannot exceed 2000 characters."),
  type: z.enum(communityPostTypes).default("DISCUSSION"),
  isPinned: z.boolean().default(false),
});

export const updatePostInput = z.strictObject({
  content: z
    .string()
    .trim()
    .min(1, "Post content cannot be empty.")
    .max(2000, "Post content cannot exceed 2000 characters.")
    .optional(),
  type: z.enum(communityPostTypes).optional(),
  isPinned: z.boolean().optional(),
});

export const commentsListQuery = z.object({
  page: z.coerce.number().int().min(1).max(1000).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export const createCommentInput = z.strictObject({
  content: z
    .string()
    .trim()
    .min(1, "Comment cannot be empty.")
    .max(500, "Comment cannot exceed 500 characters."),
});

export type CreateCommunityInput = z.infer<typeof createCommunityInput>;
export type UpdateCommunityInput = z.infer<typeof updateCommunityInput>;
export type CommunityListQuery = z.infer<typeof communityListQuery>;
export type MyCommunitiesQuery = z.infer<typeof myCommunitiesQuery>;
export type MembersListQuery = z.infer<typeof membersListQuery>;
export type UpdateMemberRoleInput = z.infer<typeof updateMemberRoleInput>;
export type FeedListQuery = z.infer<typeof feedListQuery>;
export type CreatePostInput = z.infer<typeof createPostInput>;
export type UpdatePostInput = z.infer<typeof updatePostInput>;
export type CommentsListQuery = z.infer<typeof commentsListQuery>;
export type CreateCommentInput = z.infer<typeof createCommentInput>;
