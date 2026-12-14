import { Router } from "express";
import multer from "multer";
import type { PrismaClient } from "../../generated/prisma/client.ts";
import { MAX_COVER_BYTES } from "../../lib/image.ts";
import type { ObjectStorage } from "../../lib/storage.ts";
import { createRateLimiter } from "../../middleware/rate-limit.ts";
import {
  optionalActiveMember,
  requireActiveMember,
  requireOnboardedMember,
} from "../auth/member.ts";
import { createExperiencesController } from "./experiences.controller.ts";

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_COVER_BYTES,
    files: 1,
    fields: 2,
  },
});

export function experiencesRouter(
  db: PrismaClient | undefined,
  authUrl?: string,
  storage?: ObjectStorage
) {
  const router = Router();
  const controller = createExperiencesController(db, storage);
  const memberGuards = [...requireActiveMember(db, authUrl), requireOnboardedMember(db)];
  const optionalMember = optionalActiveMember(db, authUrl);

  const mutationLimiter = createRateLimiter({
    windowMs: 60_000,
    max: 30,
    message: "Too many experience updates. Wait a moment and try again.",
  });

  const uploadLimiter = createRateLimiter({
    windowMs: 60_000,
    max: 12,
    message: "Too many cover uploads. Wait a moment and try again.",
  });

  // Public discovery & catalog routes
  router.get("/categories", controller.getCategories);
  router.get("/locations", controller.getLocations);
  router.get("/experiences", optionalMember, controller.listPublic);
  router.get("/experiences/:id/cover", optionalMember, controller.getPublicCover);
  router.get("/experiences/:slug", optionalMember, controller.getBySlug);

  // Authenticated host owner routes
  router.get("/account/experiences", ...memberGuards, controller.listMine);
  router.get("/account/experiences/:id", ...memberGuards, controller.getMine);
  router.get("/account/experiences/:id/cover", ...memberGuards, controller.getMyCover);

  router.post("/experiences", ...memberGuards, mutationLimiter, controller.createDraft);
  router.patch("/experiences/:id", ...memberGuards, mutationLimiter, controller.patch);
  router.post("/experiences/:id/publish", ...memberGuards, mutationLimiter, controller.publish);
  router.post("/experiences/:id/cancel", ...memberGuards, mutationLimiter, controller.cancel);
  router.delete("/experiences/:id", ...memberGuards, mutationLimiter, controller.removeDraft);

  router.put(
    "/experiences/:id/cover",
    ...memberGuards,
    uploadLimiter,
    upload.single("cover"),
    controller.putCover
  );
  router.delete("/experiences/:id/cover", ...memberGuards, mutationLimiter, controller.deleteCover);

  return router;
}
