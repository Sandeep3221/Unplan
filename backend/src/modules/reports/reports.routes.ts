import { Router } from "express";
import type { PrismaClient } from "../../generated/prisma/client.ts";
import { sendError } from "../../lib/api-response.ts";
import { createRateLimiter } from "../../middleware/rate-limit.ts";
import { requirePlatformRole } from "../auth/admin.ts";
import { requireActiveMember, requireOnboardedMember } from "../auth/member.ts";
import { makeReportsController } from "./reports.controller.ts";

export function reportsRouter(db: PrismaClient | undefined, authUrl?: string) {
  const router = Router();
  const unavailable = (_req: unknown, res: Parameters<typeof sendError>[0]) =>
    sendError(res, 503, "DATABASE_UNAVAILABLE", "Database is unavailable.");

  if (!db) {
    router.use("/reports", unavailable);
    router.use("/account/reports", unavailable);
    router.use("/admin/reports", unavailable);
    return router;
  }

  const ctrl = makeReportsController(db);
  const reportLimiter = createRateLimiter({
    windowMs: 60 * 60 * 1000,
    max: 15,
    message: "Too many reports submitted recently. Try again later.",
  });
  const adminReadLimiter = createRateLimiter({ windowMs: 60_000, max: 120 });
  const adminWriteLimiter = createRateLimiter({ windowMs: 60_000, max: 60 });

  router.post(
    "/reports",
    ...requireActiveMember(db, authUrl),
    requireOnboardedMember(db),
    reportLimiter,
    ctrl.submitReport
  );
  router.get(
    "/account/reports",
    ...requireActiveMember(db, authUrl),
    ctrl.getMyReports
  );

  router.get(
    "/admin/reports",
    ...requirePlatformRole(db, authUrl, "reports:read"),
    adminReadLimiter,
    ctrl.getAdminReports
  );
  router.get(
    "/admin/reports/:id",
    ...requirePlatformRole(db, authUrl, "reports:read"),
    adminReadLimiter,
    ctrl.getAdminReport
  );
  router.post(
    "/admin/reports/:id/assign",
    ...requirePlatformRole(db, authUrl, "reports:manage"),
    adminWriteLimiter,
    ctrl.assignReport
  );
  router.post(
    "/admin/reports/:id/resolve",
    ...requirePlatformRole(db, authUrl, "reports:manage"),
    adminWriteLimiter,
    ctrl.resolveReport
  );

  return router;
}
