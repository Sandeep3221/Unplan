import { Router } from "express";
import type { RequestHandler } from "express";
import type { PrismaClient } from "../../generated/prisma/client.ts";
import { sendError, sendSuccess } from "../../lib/api-response.ts";
import { authenticate } from "../auth/neon.ts";
import { readProfile, saveProfile, syncIdentity } from "./users.service.ts";
import { onboarding, profileUpdate, username } from "./validation.ts";

export function accountRouter(db: PrismaClient | undefined, authUrl?: string) {
  const router = Router();
  router.use(authenticate(authUrl));
  if (!db) {
    router.use((_req, res) => sendError(res, 503, "DATABASE_UNAVAILABLE", "Database is unavailable."));
    return router;
  }
  router.use(async (_req, res, next) => {
    const user = await syncIdentity(db, res.locals.identity);
    if (user.status !== "ACTIVE") return sendError(res, 403, "ACCOUNT_INACTIVE", "Account is inactive.");
    res.locals.userId = user.id;
    next();
  });
  const profile: RequestHandler = async (_req, res) => {
    sendSuccess(res, await readProfile(db, res.locals.userId));
  };
  router.post("/sync", profile);
  router.get("/me", profile);
  router.put("/onboarding", async (req, res) => {
    const data = onboarding.parse(req.body);
    sendSuccess(res, await saveProfile(db, res.locals.userId, data, true));
  });
  router.patch("/me", async (req, res) => {
    const data = profileUpdate.parse(req.body);
    sendSuccess(res, await saveProfile(db, res.locals.userId, data, false));
  });
  router.get("/username", async (req, res) => {
    const name = username.parse(req.query.username);
    const owner = await db.user.findUnique({ where: { username: name }, select: { id: true } });
    sendSuccess(res, { available: !owner || owner.id === res.locals.userId });
  });
  router.get("/locations", async (_req, res) => {
    sendSuccess(res, await db.location.findMany({ orderBy: { name: "asc" } }));
  });
  router.get("/interests", async (_req, res) => {
    sendSuccess(res, await db.interest.findMany({ orderBy: { name: "asc" } }));
  });
  return router;
}
