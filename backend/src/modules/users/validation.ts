import { z } from "zod";

export const username = z.string().trim().toLowerCase().regex(/^[a-z0-9_]{3,30}$/,
  "Use 3–30 letters, numbers or underscores.");

const fields = {
  displayName: z.string().trim().min(1).max(80),
  username,
  locationId: z.uuid(),
  interestIds: z.array(z.uuid()).min(1).max(12).refine(ids => new Set(ids).size === ids.length),
};
export const onboarding = z.strictObject(fields);
export const profileUpdate = z.strictObject({
  ...fields,
  bio: z.string().trim().max(300).nullable(),
  profileImageUrl: z.url({ protocol: /^https$/, hostname: /.+/ }).max(2048).nullable(),
}).partial().refine(value => Object.keys(value).length > 0);
export type ProfileChanges = z.infer<typeof profileUpdate>;
