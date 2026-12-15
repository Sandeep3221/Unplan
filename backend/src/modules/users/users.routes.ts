import { Router } from "express";
import type { RequestHandler } from "express";
import type { PrismaClient } from "../../generated/prisma/client.ts";
import { sendError, sendSuccess } from "../../lib/api-response.ts";
import { optionalActiveMember, requireActiveMember } from "../auth/member.ts";
import { readProfile, readPublicProfile, saveProfile } from "./users.service.ts";
import { onboarding, profileUpdate, username } from "./validation.ts";

export function accountRouter(db: PrismaClient | undefined, authUrl?: string) {
  const router = Router();
  router.use(...requireActiveMember(db, authUrl));
  if (!db) {
    router.use((_req, res) => sendError(res, 503, "DATABASE_UNAVAILABLE", "Database is unavailable."));
    return router;
  }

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
    sendSuccess(res, await db.location.findMany({ where: { isActive: true }, orderBy: { name: "asc" } }));
  });
  router.get("/interests", async (_req, res) => {
    sendSuccess(res, await db.interest.findMany({ orderBy: { name: "asc" } }));
  });
  return router;
}

export function publicUsersRouter(db: PrismaClient | undefined, authUrl?: string) {
  const router = Router();
  const optionalMember = optionalActiveMember(db, authUrl);

  router.get("/:username", optionalMember, async (req, res) => {
    if (!db) {
      sendError(res, 503, "DATABASE_UNAVAILABLE", "Database is unavailable.");
      return;
    }
    const parsed = username.safeParse(req.params.username);
    if (!parsed.success) {
      sendError(res, 404, "USER_NOT_FOUND", "Member profile not found.");
      return;
    }
    const profile = await readPublicProfile(db, parsed.data, res.locals.userId);
    if (!profile) {
      sendError(res, 404, "USER_NOT_FOUND", "Member profile not found.");
      return;
    }
    sendSuccess(res, profile);
  });

  return router;
}
