import type { RequestHandler } from "express";
import type { PrismaClient } from "../../generated/prisma/client.ts";
import { sendError } from "../../lib/api-response.ts";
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
      sendError(res, 403, "ACCOUNT_INACTIVE", "Account is inactive.");
      return;
    }
    res.locals.userId = user.id;
    next();
  };
  return [verifyJwt, loadMember];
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
