import type { RequestHandler } from "express";
import type { PrismaClient } from "../../generated/prisma/client.ts";
import { sendError } from "../../lib/api-response.ts";
import { lockPlatformAccounts } from "./admin.ts";
import { authenticate, verifyBearerToken } from "./neon.ts";
import { syncIdentity } from "../users/users.service.ts";

export function requireActiveMember(db: PrismaClient | undefined, authUrl?: string): RequestHandler[] {
  const verifyJwt = authenticate(authUrl);
  const loadMember: RequestHandler = async (_req, res, next) => {
    if (!db) {
      sendError(res, 503, "DATABASE_UNAVAILABLE", "Database is unavailable.");
      return;
    }
    const user = await syncIdentity(db, res.locals.identity);
    if (user.status !== "ACTIVE") {
      const active = await db.$transaction(async (tx) => {
        await lockPlatformAccounts(tx);
        const current = await tx.user.findUnique({ where: { id: user.id }, select: { status: true } });
        if (current?.status === "ACTIVE") return true;
        if (current?.status !== "SUSPENDED") return false;
        const suspensions = await tx.accountRestriction.findMany({
          where: { userId: user.id, type: "FULL_SUSPENSION", revokedAt: null },
          select: { expiresAt: true },
        });
        const now = new Date();
        if (!suspensions.length || suspensions.some(({ expiresAt }) => !expiresAt || expiresAt > now)) return false;
        await tx.user.update({ where: { id: user.id }, data: { status: "ACTIVE" } });
        return true;
      });
      if (!active) return sendError(res, 403, "ACCOUNT_INACTIVE", "Account is inactive.");
    }
    res.locals.userId = user.id;
    next();
  };
  return [verifyJwt, loadMember];
}

/**
 * Authenticates an application user even when suspended so they can view
 * active restrictions and submit or track appeals via narrowly scoped routes.
 */
export function requireAuthenticatedUser(
  db: PrismaClient | undefined,
  authUrl?: string
): RequestHandler[] {
  const verifyJwt = authenticate(authUrl);
  const loadAccount: RequestHandler = async (_req, res, next) => {
    if (!db) {
      sendError(res, 503, "DATABASE_UNAVAILABLE", "Database is unavailable.");
      return;
    }
    const user = await syncIdentity(db, res.locals.identity);
    res.locals.userId = user.id;
    res.locals.accountStatus = user.status;
    res.locals.platformRole = user.role;
    next();
  };
  return [verifyJwt, loadAccount];
}

export function requireOnboardedMember(db: PrismaClient | undefined): RequestHandler {
  return async (_req, res, next) => {
    if (!db) {
      sendError(res, 503, "DATABASE_UNAVAILABLE", "Database is unavailable.");
      return;
    }
    const user = await db.user.findUnique({
      where: { id: res.locals.userId, status: "ACTIVE" },
      select: { onboardingComplete: true },
    });
    if (!user) {
      sendError(res, 403, "ACCOUNT_INACTIVE", "Account is inactive.");
      return;
    }
    if (!user.onboardingComplete) {
      sendError(
        res,
        403,
        "ONBOARDING_REQUIRED",
        "Complete onboarding before creating or managing experiences."
      );
      return;
    }
    next();
  };
}

/**
 * Resolves an authenticated active member when a valid Authorization header is sent,
 * while permitting anonymous access when no Authorization header is provided.
 */
export function optionalActiveMember(
  db: PrismaClient | undefined,
  authUrl?: string
): RequestHandler {
  return async (req, res, next) => {
    const authHeader = req.get("Authorization");
    if (!authHeader || !db || !authUrl) {
      next();
      return;
    }
    res.set("Cache-Control", "private, no-store");
    try {
      const identity = await verifyBearerToken(authHeader, authUrl);
      if (!identity || !identity.emailVerified) {
        next();
        return;
      }
      const user = await db.user.findUnique({
        where: { neonIdentityId: identity.sub },
        select: { id: true, status: true },
      });
      if (user && user.status === "ACTIVE") {
        res.locals.userId = user.id;
      }
    } catch {
      // Optional identity resolution never blocks public discovery reads.
    }
    next();
  };
}
