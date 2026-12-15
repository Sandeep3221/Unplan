import type { PrismaClient, RestrictionType } from "../../generated/prisma/client.ts";
import { AppError } from "../../lib/http-error.ts";

const RESTRICTION_LABELS: Record<RestrictionType, string> = {
  FULL_SUSPENSION: "account suspension",
  MESSAGING_RESTRICTION: "messaging restriction",
  HOSTING_RESTRICTION: "hosting restriction",
  COMMUNITY_RESTRICTION: "community participation restriction",
};

export interface ActiveRestrictionSummary {
  id: string;
  type: RestrictionType;
  reason: string;
  effectiveAt: string;
  expiresAt: string | null;
}

export async function listActiveRestrictions(
  db: PrismaClient,
  userId: string
): Promise<ActiveRestrictionSummary[]> {
  const now = new Date();
  const rows = await db.accountRestriction.findMany({
    where: {
      userId,
      revokedAt: null,
      OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
    },
    orderBy: [{ effectiveAt: "desc" }],
    select: {
      id: true,
      type: true,
      reason: true,
      effectiveAt: true,
      expiresAt: true,
    },
  });

  return rows.map((row) => ({
    id: row.id,
    type: row.type,
    reason: row.reason,
    effectiveAt: row.effectiveAt.toISOString(),
    expiresAt: row.expiresAt ? row.expiresAt.toISOString() : null,
  }));
}

export async function assertNoActiveRestriction(
  db: PrismaClient,
  userId: string,
  restrictionType: RestrictionType,
  actionDescription?: string
): Promise<void> {
  const now = new Date();
  const active = await db.accountRestriction.findFirst({
    where: {
      userId,
      revokedAt: null,
      type: { in: ["FULL_SUSPENSION", restrictionType] },
      OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
    },
    orderBy: [{ effectiveAt: "desc" }],
    select: {
      type: true,
      reason: true,
      expiresAt: true,
    },
  });

  if (!active) {
    return;
  }

  const label = RESTRICTION_LABELS[active.type];
  const untilSuffix = active.expiresAt
    ? ` until ${active.expiresAt.toISOString()}`
    : "";
  const actionPrefix = actionDescription
    ? `Cannot ${actionDescription} due to an active ${label}${untilSuffix}.`
    : `Your account currently has an active ${label}${untilSuffix}.`;

  throw new AppError(403, "ACCOUNT_RESTRICTED", `${actionPrefix} Reason: ${active.reason}`);
}
