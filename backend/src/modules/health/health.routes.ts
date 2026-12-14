import { Router } from "express";
import { sendError, sendSuccess } from "../../lib/api-response.ts";

export function createHealthRouter(checkDatabase: () => Promise<boolean>) {
  const router = Router();

  router.get("/health", (_req, res) => {
    res.set("Cache-Control", "no-store");
    sendSuccess(res, { status: "ok" });
  });

  router.get("/ready", async (req, res) => {
    res.set("Cache-Control", "no-store");

    try {
      if (await checkDatabase()) {
        sendSuccess(res, { status: "ready", database: "up" });
        return;
      }
    } catch {
      req.log.warn("Database readiness check failed");
    }

    sendError(res, 503, "DATABASE_UNAVAILABLE", "Database is unavailable.");
  });

  return router;
}
