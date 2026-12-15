import { z } from "zod";
import type { Role } from "../../generated/prisma/client.ts";

export const uuidParam = z.object({
  id: z.uuid(),
});

export const overviewQuery = z.object({
  days: z.coerce.number().int().min(1).max(365).default(30),
});

export const adminUsersQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  q: z.string().trim().max(80).optional(),
  status: z.enum(["ACTIVE", "SUSPENDED"]).optional(),
  role: z.enum(["USER", "MODERATOR", "ADMIN", "SUPER_ADMIN"]).optional(),
});

export const restrictUserInput = z.strictObject({
  type: z.enum([
    "FULL_SUSPENSION",
    "MESSAGING_RESTRICTION",
    "HOSTING_RESTRICTION",
    "COMMUNITY_RESTRICTION",
  ]),
  reason: z.string().trim().min(3).max(500),
  internalNote: z.preprocess(
    (v) => (typeof v === "string" && v.trim() === "" ? null : v),
    z.string().trim().max(1000).nullable().optional()
  ),
  expiresAt: z.iso.datetime({ offset: true }).nullable().optional(),
  reportId: z.uuid().optional(),
});

export const reactivateUserInput = z.strictObject({
  reason: z.string().trim().min(3).max(500),
  restrictionId: z.uuid().optional(),
});

export const updateUserRoleInput = z.strictObject({
  role: z.enum(["USER", "MODERATOR", "ADMIN", "SUPER_ADMIN"] satisfies readonly Role[]),
  reason: z.string().trim().min(3).max(500),
});

export const adminExperiencesQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  q: z.string().trim().max(100).optional(),
  categoryId: z.uuid().optional(),
  locationId: z.uuid().optional(),
  status: z.enum(["DRAFT", "PUBLISHED", "CANCELLED"]).optional(),
  moderationStatus: z.enum(["VISIBLE", "HIDDEN"]).optional(),
});

export const adminCommunitiesQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  q: z.string().trim().max(100).optional(),
  categoryId: z.uuid().optional(),
  locationId: z.uuid().optional(),
  status: z.enum(["ACTIVE", "ARCHIVED"]).optional(),
  moderationStatus: z.enum(["VISIBLE", "HIDDEN"]).optional(),
});

export const auditLogsQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(25),
  actorId: z.uuid().optional(),
  action: z.string().trim().max(80).optional(),
  targetType: z.string().trim().max(60).optional(),
  from: z.iso.datetime({ offset: true }).optional(),
  to: z.iso.datetime({ offset: true }).optional(),
});

const slugRegex = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export const createCategoryInput = z.strictObject({
  name: z.string().trim().min(2).max(80),
  slug: z.string().trim().toLowerCase().min(2).max(80).regex(slugRegex, "Slug must be lowercase letters, numbers, and hyphens."),
  description: z.preprocess(
    (v) => (typeof v === "string" && v.trim() === "" ? null : v),
    z.string().trim().max(240).nullable().optional()
  ),
  displayOrder: z.coerce.number().int().min(0).max(999).default(0),
  isActive: z.boolean().default(true),
});

export const updateCategoryInput = createCategoryInput.partial().refine(
  (v) => Object.keys(v).length > 0,
  "Provide at least one category field to update."
);

export const createLocationInput = z.strictObject({
  name: z.string().trim().min(2).max(100),
  district: z.string().trim().min(2).max(100),
  state: z.string().trim().min(2).max(100),
  country: z.string().trim().min(2).max(100).default("India"),
  latitude: z.number().min(-90).max(90).nullable().optional(),
  longitude: z.number().min(-180).max(180).nullable().optional(),
  isActive: z.boolean().default(true),
});

export const updateLocationInput = createLocationInput.partial().refine(
  (v) => Object.keys(v).length > 0,
  "Provide at least one location field to update."
);

export type OverviewQuery = z.infer<typeof overviewQuery>;
export type AdminUsersQuery = z.infer<typeof adminUsersQuery>;
export type RestrictUserInput = z.infer<typeof restrictUserInput>;
export type ReactivateUserInput = z.infer<typeof reactivateUserInput>;
export type UpdateUserRoleInput = z.infer<typeof updateUserRoleInput>;
export type AdminExperiencesQuery = z.infer<typeof adminExperiencesQuery>;
export type AdminCommunitiesQuery = z.infer<typeof adminCommunitiesQuery>;
export type AuditLogsQuery = z.infer<typeof auditLogsQuery>;
export type CreateCategoryInput = z.infer<typeof createCategoryInput>;
export type UpdateCategoryInput = z.infer<typeof updateCategoryInput>;
export type CreateLocationInput = z.infer<typeof createLocationInput>;
export type UpdateLocationInput = z.infer<typeof updateLocationInput>;
