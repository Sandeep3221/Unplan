import { z } from "zod";

export const experienceIdParam = z.object({
  id: z.uuid(),
});

export const participantActionParams = z.object({
  id: z.uuid(),
  participantId: z.uuid(),
});

export const joinExperienceBody = z.strictObject({
  message: z
    .preprocess(
      (value) => (typeof value === "string" && value.trim() === "" ? null : value),
      z.string().trim().max(300, "Message must be 300 characters or fewer.").nullable().optional()
    ),
});

export const listParticipantsQuery = z.object({
  status: z
    .enum(["PENDING", "CONFIRMED", "REJECTED", "WITHDRAWN", "REMOVED"])
    .optional(),
  page: z.coerce.number().int().min(1).max(1000).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(30),
});

export const myParticipationsQuery = z.object({
  view: z.enum(["going", "requests", "all"]).default("all"),
  page: z.coerce.number().int().min(1).max(1000).default(1),
  limit: z.coerce.number().int().min(1).max(24).default(12),
});

export const savedExperiencesQuery = z.object({
  page: z.coerce.number().int().min(1).max(1000).default(1),
  limit: z.coerce.number().int().min(1).max(24).default(12),
});

export type ListParticipantsQuery = z.infer<typeof listParticipantsQuery>;
export type MyParticipationsQuery = z.infer<typeof myParticipationsQuery>;
export type SavedExperiencesQuery = z.infer<typeof savedExperiencesQuery>;
