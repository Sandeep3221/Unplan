import { Router } from "express";
import type { PrismaClient } from "../../generated/prisma/client.ts";
import { sendError } from "../../lib/api-response.ts";
import { createRateLimiter } from "../../middleware/rate-limit.ts";
import { requirePlatformRole } from "../auth/admin.ts";
import { requireAuthenticatedUser } from "../auth/member.ts";
import { makeModerationController } from "./moderation.controller.ts";

export function moderationRouter(db: PrismaClient | undefined, authUrl?: string) {
  const router = Router();
  const unavailable = (_req: unknown, res: Parameters<typeof sendError>[0]) =>
    sendError(res, 503, "DATABASE_UNAVAILABLE", "Database is unavailable.");

  if (!db) {
    router.use("/account/restrictions", unavailable);
    router.use("/account/appeals", unavailable);
    router.use("/admin/moderation", unavailable);
    router.use("/admin/appeals", unavailable);
    return router;
  }

  const ctrl = makeModerationController(db);
  const appealLimiter = createRateLimiter({ windowMs: 60 * 60 * 1000, max: 10 });
  const adminReadLimiter = createRateLimiter({ windowMs: 60_000, max: 120 });
  const adminWriteLimiter = createRateLimiter({ windowMs: 60_000, max: 60 });

  // Narrowly scoped authenticated member endpoints (accessible even if account is SUSPENDED).
  router.get(
    "/account/restrictions",
    ...requireAuthenticatedUser(db, authUrl),
    ctrl.getAccountRestrictions
  );
  router.get(
    "/account/appeals",
    ...requireAuthenticatedUser(db, authUrl),
    ctrl.getAccountAppeals
  );
  router.post(
    "/account/appeals",
    ...requireAuthenticatedUser(db, authUrl),
    appealLimiter,
    ctrl.postAccountAppeal
  );
  router.post(
    "/account/appeals/:id/info",
    ...requireAuthenticatedUser(db, authUrl),
    appealLimiter,
    ctrl.postAppealInfo
  );

  // Staff moderation & appeal review endpoints.
  router.get(
    "/admin/moderation/actions",
    ...requirePlatformRole(db, authUrl, "moderation:content"),
    adminReadLimiter,
    ctrl.getModerationActions
  );
  router.post(
    "/admin/moderation/actions",
    ...requirePlatformRole(db, authUrl, "moderation:content"),
    adminWriteLimiter,
    ctrl.postModerationAction
  );
  router.get(
    "/admin/appeals",
    ...requirePlatformRole(db, authUrl, "appeals:read"),
    adminReadLimiter,
    ctrl.getAppeals
  );
  router.post(
    "/admin/appeals/:id/resolve",
    ...requirePlatformRole(db, authUrl, "appeals:resolve"),
    adminWriteLimiter,
    ctrl.resolveAppeal
  );

  return router;
}
