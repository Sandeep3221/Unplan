import { z } from "zod";
import type {
  ReportPriority,
  ReportReason,
  ReportStatus,
  ReportTargetType,
} from "../../generated/prisma/client.ts";

export const reportTargetTypeValues = [
  "USER",
  "EXPERIENCE",
  "COMMUNITY",
  "COMMUNITY_POST",
  "COMMUNITY_COMMENT",
  "MESSAGE",
] as const satisfies readonly ReportTargetType[];

export const reportReasonValues = [
  "HARASSMENT",
  "SPAM",
  "FRAUD",
  "UNSAFE_BEHAVIOR",
  "INAPPROPRIATE_CONTENT",
  "IMPERSONATION",
  "PRIVACY_VIOLATION",
  "OTHER",
] as const satisfies readonly ReportReason[];

export const reportStatusValues = [
  "OPEN",
  "IN_REVIEW",
  "RESOLVED",
  "DISMISSED",
] as const satisfies readonly ReportStatus[];

export const reportPriorityValues = [
  "LOW",
  "MEDIUM",
  "HIGH",
  "URGENT",
] as const satisfies readonly ReportPriority[];

export const createReportInput = z.strictObject({
  targetType: z.enum(reportTargetTypeValues),
  targetId: z.uuid(),
  reason: z.enum(reportReasonValues),
  explanation: z.preprocess(
    (v) => (typeof v === "string" && v.trim() === "" ? null : v),
    z.string().trim().max(1000).nullable().optional()
  ),
});

export const reportIdParam = z.object({
  id: z.uuid(),
});

export const myReportsQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(30).default(15),
});

export const adminReportsQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  status: z.enum(reportStatusValues).optional(),
  targetType: z.enum(reportTargetTypeValues).optional(),
  priority: z.enum(reportPriorityValues).optional(),
  assignedModeratorId: z.uuid().optional(),
  assignedToMe: z
    .enum(["true", "false"])
    .transform((v) => v === "true")
    .optional(),
  q: z.string().trim().max(100).optional(),
});

export const assignReportInput = z.strictObject({
  moderatorId: z.uuid().nullable().optional(),
  assignToSelf: z.boolean().optional(),
  priority: z.enum(reportPriorityValues).optional(),
  internalNotes: z.preprocess(
    (v) => (typeof v === "string" && v.trim() === "" ? null : v),
    z.string().trim().max(2000).nullable().optional()
  ),
});

export const resolveReportInput = z.strictObject({
  status: z.enum(["RESOLVED", "DISMISSED"]),
  resolutionNote: z.string().trim().min(3).max(500),
  internalNotes: z.preprocess(
    (v) => (typeof v === "string" && v.trim() === "" ? null : v),
    z.string().trim().max(2000).nullable().optional()
  ),
  moderationDecision: z
    .enum(["NONE", "HIDE_CONTENT", "RESTRICT_ACCOUNT", "SUSPEND_ACCOUNT"])
    .default("NONE"),
  restrictionType: z
    .enum([
      "FULL_SUSPENSION",
      "MESSAGING_RESTRICTION",
      "HOSTING_RESTRICTION",
      "COMMUNITY_RESTRICTION",
    ])
    .optional(),
  restrictionExpiresAt: z.iso.datetime({ offset: true }).nullable().optional(),
});

export type CreateReportInput = z.infer<typeof createReportInput>;
export type MyReportsQuery = z.infer<typeof myReportsQuery>;
export type AdminReportsQuery = z.infer<typeof adminReportsQuery>;
export type AssignReportInput = z.infer<typeof assignReportInput>;
export type ResolveReportInput = z.infer<typeof resolveReportInput>;
