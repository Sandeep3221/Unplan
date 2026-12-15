import { Router } from "express";
import type { RequestHandler } from "express";
import type { PrismaClient } from "../../generated/prisma/client.ts";
import { sendError, sendSuccess } from "../../lib/api-response.ts";
import { optionalActiveMember, requireActiveMember, restoreExpiredSuspension } from "../auth/member.ts";
import { authenticate } from "../auth/neon.ts";
import { readProfile, readProfileByIdentity, readPublicProfile, saveProfile, syncIdentity } from "./users.service.ts";
import { onboarding, profileUpdate, username } from "./validation.ts";

export function accountRouter(db: PrismaClient | undefined, authUrl?: string) {
  const router = Router();
  const profile: RequestHandler = async (_req, res) => {
    if (!db) return sendError(res, 503, "DATABASE_UNAVAILABLE", "Database is unavailable.");
    const identity = res.locals.identity;
    const existing = await readProfileByIdentity(db, identity.sub);
    if (existing) {
      const { id, ...data } = existing;
      if (data.status === "ACTIVE" && data.email === identity.email) return sendSuccess(res, data);
      if (data.status !== "ACTIVE") {
        if (!(await restoreExpiredSuspension(db, id))) return sendError(res, 403, "ACCOUNT_INACTIVE", "Account is inactive.");
        return sendSuccess(res, await readProfile(db, id));
      }
    }
    const user = await syncIdentity(db, identity);
    if (user.status !== "ACTIVE" && !(await restoreExpiredSuspension(db, user.id))) {
      return sendError(res, 403, "ACCOUNT_INACTIVE", "Account is inactive.");
    }
    sendSuccess(res, await readProfile(db, user.id));
  };

  const verifyJwt = authenticate(authUrl);
  router.post("/sync", verifyJwt, profile);
  router.get("/me", verifyJwt, profile);
  router.use(...requireActiveMember(db, authUrl));
  if (!db) return router;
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
