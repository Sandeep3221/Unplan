import { Router } from "express";
import type { PrismaClient } from "../../generated/prisma/client.ts";
import { sendError } from "../../lib/api-response.ts";
import { createRateLimiter } from "../../middleware/rate-limit.ts";
import { requirePlatformRole } from "../auth/admin.ts";
import { makeAdminController } from "./admin.controller.ts";

export function adminRouter(db: PrismaClient | undefined, authUrl?: string) {
  const router = Router();
  const unavailable = (_req: unknown, res: Parameters<typeof sendError>[0]) =>
    sendError(res, 503, "DATABASE_UNAVAILABLE", "Database is unavailable.");

  if (!db) {
    router.use("/admin", unavailable);
    return router;
  }

  const ctrl = makeAdminController(db);
  const readLimiter = createRateLimiter({ windowMs: 60_000, max: 120 });
  const writeLimiter = createRateLimiter({ windowMs: 60_000, max: 60 });

  router.get(
    "/admin/overview",
    ...requirePlatformRole(db, authUrl, "analytics:read"),
    readLimiter,
    ctrl.getOverview
  );

  router.get(
    "/admin/users",
    ...requirePlatformRole(db, authUrl, "users:read"),
    readLimiter,
    ctrl.getUsers
  );
  router.get(
    "/admin/users/:id",
    ...requirePlatformRole(db, authUrl, "users:read"),
    readLimiter,
    ctrl.getUserDetail
  );
  router.post(
    "/admin/users/:id/restrict",
    ...requirePlatformRole(db, authUrl, "moderation:temp_restrict"),
    writeLimiter,
    ctrl.postRestrictUser
  );
  router.post(
    "/admin/users/:id/reactivate",
    ...requirePlatformRole(db, authUrl, "users:reactivate"),
    writeLimiter,
    ctrl.postReactivateUser
  );
  router.patch(
    "/admin/users/:id/role",
    ...requirePlatformRole(db, authUrl, "roles:manage"),
    writeLimiter,
    ctrl.patchUserRole
  );

  router.get(
    "/admin/experiences",
    ...requirePlatformRole(db, authUrl, "moderation:content"),
    readLimiter,
    ctrl.getExperiences
  );
  router.get(
    "/admin/communities",
    ...requirePlatformRole(db, authUrl, "moderation:content"),
    readLimiter,
    ctrl.getCommunities
  );

  router.get(
    "/admin/audit-logs",
    ...requirePlatformRole(db, authUrl, "audit:read"),
    readLimiter,
    ctrl.getAuditLogs
  );

  router.get(
    "/admin/categories",
    ...requirePlatformRole(db, authUrl, "catalog:manage"),
    readLimiter,
    ctrl.getCategories
  );
  router.post(
    "/admin/categories",
    ...requirePlatformRole(db, authUrl, "catalog:manage"),
    writeLimiter,
    ctrl.postCategory
  );
  router.patch(
    "/admin/categories/:id",
    ...requirePlatformRole(db, authUrl, "catalog:manage"),
    writeLimiter,
    ctrl.patchCategory
  );

  router.get(
    "/admin/locations",
    ...requirePlatformRole(db, authUrl, "catalog:manage"),
    readLimiter,
    ctrl.getLocations
  );
  router.post(
    "/admin/locations",
    ...requirePlatformRole(db, authUrl, "catalog:manage"),
    writeLimiter,
    ctrl.postLocation
  );
  router.patch(
    "/admin/locations/:id",
    ...requirePlatformRole(db, authUrl, "catalog:manage"),
    writeLimiter,
    ctrl.patchLocation
  );

  return router;
}
