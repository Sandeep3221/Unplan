import type { PrismaClient } from "../../generated/prisma/client.ts";
import type { Identity } from "../auth/neon.ts";
import type { ProfileChanges } from "./validation.ts";

const profileFields = {
  username: true, displayName: true, email: true, bio: true, profileImageUrl: true,
  onboardingComplete: true, location: true,
  interests: { select: { interest: { select: { id: true, slug: true, name: true } } },
    orderBy: { interest: { name: "asc" } } },
} as const;

export async function syncIdentity(db: PrismaClient, identity: Identity) {
  const existing = await db.user.findUnique({
    where: { neonIdentityId: identity.sub }, select: { id: true, email: true, status: true },
  });
  if (existing && (existing.email === identity.email || existing.status !== "ACTIVE")) return existing;
  return db.user.upsert({
    where: { neonIdentityId: identity.sub },
    create: { neonIdentityId: identity.sub, email: identity.email },
    update: { email: identity.email },
    select: { id: true, status: true },
  });
}

export function readProfile(db: PrismaClient, userId: string) {
  return db.user.findUniqueOrThrow({ where: { id: userId, status: "ACTIVE" }, select: profileFields });
}

export function saveProfile(db: PrismaClient, userId: string, changes: ProfileChanges, complete: boolean) {
  const { interestIds, ...fields } = changes;
  return db.$transaction(async tx => {
    // Updating the parent first serializes concurrent replacements of its interest list.
    await tx.user.update({
      where: { id: userId, status: "ACTIVE" },
      data: { ...fields, updatedAt: new Date(), ...(complete && { onboardingComplete: true }) },
    });
    if (interestIds) {
      await tx.userInterest.deleteMany({ where: { userId } });
      await tx.userInterest.createMany({ data: interestIds.map(interestId => ({ userId, interestId })) });
    }
    return tx.user.findUniqueOrThrow({ where: { id: userId }, select: profileFields });
  });
}
