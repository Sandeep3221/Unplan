import { z } from "zod";
import type { AppealStatus } from "../../generated/prisma/client.ts";

export const appealStatusValues = [
  "OPEN",
  "IN_REVIEW",
  "APPROVED",
  "REJECTED",
  "INFO_REQUESTED",
] as const satisfies readonly AppealStatus[];

export const appealIdParam = z.object({
  id: z.uuid(),
});

export const createAppealInput = z.strictObject({
  moderationActionId: z.uuid(),
  restrictionId: z.uuid().optional(),
  explanation: z.string().trim().min(10).max(1500),
});

export const submitAppealInfoInput = z.strictObject({
  additionalInfo: z.string().trim().min(5).max(1500),
});

export const moderationActionInput = z.strictObject({
  targetType: z.enum([
    "EXPERIENCE",
    "COMMUNITY",
    "COMMUNITY_POST",
    "COMMUNITY_COMMENT",
    "MESSAGE",
  ]),
  targetId: z.uuid(),
  decision: z.enum(["HIDE", "RESTORE"]),
  reason: z.string().trim().min(3).max(500),
  internalNote: z.preprocess(
    (v) => (typeof v === "string" && v.trim() === "" ? null : v),
    z.string().trim().max(1000).nullable().optional()
  ),
  reportId: z.uuid().optional(),
});

export const moderationActionsListQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  actionType: z
    .enum([
      "HIDE_CONTENT",
      "RESTORE_CONTENT",
      "RESTRICT_ACCOUNT",
      "SUSPEND_ACCOUNT",
      "REACTIVATE_ACCOUNT",
      "DISMISS_REPORT",
    ])
    .optional(),
  targetType: z
    .enum([
      "USER",
      "EXPERIENCE",
      "COMMUNITY",
      "COMMUNITY_POST",
      "COMMUNITY_COMMENT",
      "MESSAGE",
    ])
    .optional(),
});

export const adminAppealsQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  status: z.enum(appealStatusValues).optional(),
  q: z.string().trim().max(100).optional(),
});

export const resolveAppealInput = z.strictObject({
  decision: z.enum(["APPROVED", "REJECTED", "INFO_REQUESTED"]),
  resolutionNote: z.string().trim().min(3).max(1000),
});

export type CreateAppealInput = z.infer<typeof createAppealInput>;
export type SubmitAppealInfoInput = z.infer<typeof submitAppealInfoInput>;
export type ModerationActionInput = z.infer<typeof moderationActionInput>;
export type ModerationActionsListQuery = z.infer<typeof moderationActionsListQuery>;
export type AdminAppealsQuery = z.infer<typeof adminAppealsQuery>;
export type ResolveAppealInput = z.infer<typeof resolveAppealInput>;
