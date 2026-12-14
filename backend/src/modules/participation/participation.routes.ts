import { Router } from "express";
import type { PrismaClient } from "../../generated/prisma/client.ts";
import { createRateLimiter } from "../../middleware/rate-limit.ts";
import { requireActiveMember, requireOnboardedMember } from "../auth/member.ts";
import { createParticipationController } from "./participation.controller.ts";

export function participationRouter(db: PrismaClient | undefined, authUrl?: string) {
  const router = Router();
  const controller = createParticipationController(db);

  const activeGuards = requireActiveMember(db, authUrl);
  const onboardedGuards = [...activeGuards, requireOnboardedMember(db)];

  const actionLimiter = createRateLimiter({
    windowMs: 60_000,
    max: 40,
    message: "Too many participation requests. Wait a moment and try again.",
  });

  // Member participation & saved lists
  router.get("/account/participations", ...activeGuards, controller.myParticipations);
  router.get("/account/saved-experiences", ...activeGuards, controller.mySaved);

  // Per-experience participation & bookmarks
  router.get("/experiences/:id/participation", ...activeGuards, controller.getStatus);
  router.post("/experiences/:id/join", ...onboardedGuards, actionLimiter, controller.join);
  router.post("/experiences/:id/leave", ...onboardedGuards, actionLimiter, controller.leave);
  router.post("/experiences/:id/save", ...onboardedGuards, actionLimiter, controller.save);
  router.delete("/experiences/:id/save", ...onboardedGuards, actionLimiter, controller.unsave);

  // Host participant management
  router.get("/experiences/:id/participants", ...onboardedGuards, controller.listParticipants);
  router.post(
    "/experiences/:id/participants/:participantId/approve",
    ...onboardedGuards,
    actionLimiter,
    controller.approve
  );
  router.post(
    "/experiences/:id/participants/:participantId/reject",
    ...onboardedGuards,
    actionLimiter,
    controller.reject
  );
  router.post(
    "/experiences/:id/participants/:participantId/remove",
    ...onboardedGuards,
    actionLimiter,
    controller.remove
  );

  return router;
}
