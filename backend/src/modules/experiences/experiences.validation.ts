import { z } from "zod";

export const experienceTypes = ["SPONTANEOUS", "PLANNED", "ORGANIZED"] as const;
export const joiningMethods = ["INSTANT", "APPROVAL_REQUIRED"] as const;

const optionalTrimmed = (max: number) =>
  z.preprocess(
    (value) => (typeof value === "string" && value.trim() === "" ? null : value),
    z.string().trim().max(max).nullable().optional()
  );

const optionalUuid = z.preprocess(
  (value) => (value === "" ? null : value),
  z.uuid().nullable().optional()
);

const optionalIsoDate = z.preprocess(
  (value) => (value === "" ? null : value),
  z.coerce.date().nullable().optional()
);

const coordinateFields = {
  latitude: z.number().min(-90).max(90).nullable().optional(),
  longitude: z.number().min(-180).max(180).nullable().optional(),
};

export const uuidParam = z.object({
  id: z.uuid(),
});

export const slugParam = z.object({
  slug: z.string().trim().min(1).max(140).regex(/^[a-z0-9-]+$/),
});

export const experienceInput = z
  .strictObject({
    title: optionalTrimmed(120),
    description: optionalTrimmed(2000),
    categoryId: optionalUuid,
    locationId: optionalUuid,
    communityId: optionalUuid,
    type: z.enum(experienceTypes).optional(),
    meetingPoint: optionalTrimmed(200),
    destination: optionalTrimmed(200),
    ...coordinateFields,
    startsAt: optionalIsoDate,
    endsAt: optionalIsoDate,
    maxCapacity: z.number().int().min(1).max(500).nullable().optional(),
    joiningMethod: z.enum(joiningMethods).optional(),
    requirements: optionalTrimmed(500),
  })
  .refine(
    (data) =>
      (data.latitude === undefined && data.longitude === undefined) ||
      (data.latitude === null && data.longitude === null) ||
      (typeof data.latitude === "number" && typeof data.longitude === "number"),
    { message: "Provide both latitude and longitude, or omit both." }
  )
  .refine(
    (data) => !data.startsAt || !data.endsAt || data.endsAt.getTime() > data.startsAt.getTime(),
    { message: "End time must be later than start time." }
  );

export const experienceListQuery = z.object({
  locationId: z.preprocess((v) => (v === "" ? undefined : v), z.uuid().optional()),
  categoryId: z.preprocess((v) => (v === "" ? undefined : v), z.uuid().optional()),
  communityId: z.preprocess((v) => (v === "" ? undefined : v), z.uuid().optional()),
  category: z.preprocess(
    (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
    z.string().trim().min(1).max(80).optional()
  ),
  type: z.preprocess(
    (v) => (v === "" ? undefined : v),
    z.enum(experienceTypes).optional()
  ),
  q: z.preprocess(
    (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
    z.string().trim().max(80).optional()
  ),
  timeframe: z
    .enum(["upcoming", "today", "week", "month", "all"])
    .default("upcoming"),
  from: optionalIsoDate,
  to: optionalIsoDate,
  sort: z.enum(["upcoming", "newest"]).default("upcoming"),
  page: z.coerce.number().int().min(1).max(1000).default(1),
  limit: z.coerce.number().int().min(1).max(24).default(12),
});

export const coverImageQuery = z.object({
  size: z.literal("card").optional().catch(undefined),
  v: z.string().max(40).optional().catch(undefined),
});
export type CoverImageQuery = z.infer<typeof coverImageQuery>;

export const hostExperiencesQuery = z.object({
  lifecycle: z
    .enum(["all", "draft", "upcoming", "ongoing", "past", "cancelled"])
    .default("all"),
});

export const publishCandidate = z
  .object({
    title: z.string().trim().min(3, "Title must be at least 3 characters.").max(120),
    description: z
      .string()
      .trim()
      .min(10, "Description must be at least 10 characters.")
      .max(2000),
    categoryId: z.uuid("Select an active category."),
    locationId: z.uuid("Select a town or location."),
    type: z.enum(experienceTypes),
    meetingPoint: z
      .string()
      .trim()
      .min(3, "Meeting point must be at least 3 characters.")
      .max(200),
    destination: z.string().trim().max(200).nullable().optional(),
    latitude: z.number().min(-90).max(90).nullable().optional(),
    longitude: z.number().min(-180).max(180).nullable().optional(),
    startsAt: z.date({ message: "Select a start date and time." }),
    endsAt: z.date({ message: "Select an end date and time." }),
    maxCapacity: z.number().int().min(1).max(500),
    joiningMethod: z.enum(joiningMethods),
    requirements: z.string().trim().max(500).nullable().optional(),
  })
  .refine((data) => data.endsAt.getTime() > data.startsAt.getTime(), {
    message: "End time must be later than start time.",
  });

export type ExperienceInput = z.infer<typeof experienceInput>;
export type ExperienceListQuery = z.infer<typeof experienceListQuery>;
export type HostExperiencesQuery = z.infer<typeof hostExperiencesQuery>;
