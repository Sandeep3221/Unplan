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
import { createCommunitiesController } from "./communities.controller.ts";

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_COVER_BYTES,
    files: 1,
    fields: 2,
  },
});

export function communitiesRouter(
  db: PrismaClient | undefined,
  authUrl?: string,
  storage?: ObjectStorage
) {
  const router = Router();
  const controller = createCommunitiesController(db, storage);
  const memberGuards = [...requireActiveMember(db, authUrl), requireOnboardedMember(db)];
  const optionalMember = optionalActiveMember(db, authUrl);

  const mutationLimiter = createRateLimiter({
    windowMs: 60_000,
    max: 40,
    message: "Too many community requests. Wait a moment and try again.",
  });

  const uploadLimiter = createRateLimiter({
    windowMs: 60_000,
    max: 15,
    message: "Too many image uploads. Wait a moment and try again.",
  });

  // Discovery, account memberships, and details
  router.get("/communities", optionalMember, controller.listPublic);
  router.get("/account/communities", ...memberGuards, controller.listMine);
  router.get("/communities/:id/avatar", optionalMember, controller.getAvatar);
  router.get("/communities/:id/cover", optionalMember, controller.getCover);
  router.get("/communities/:slug", optionalMember, controller.getBySlug);

  // Community lifecycle & settings
  router.post("/communities", ...memberGuards, mutationLimiter, controller.create);
  router.patch("/communities/:id", ...memberGuards, mutationLimiter, controller.patch);
  router.post("/communities/:id/archive", ...memberGuards, mutationLimiter, controller.archive);

  router.put(
    "/communities/:id/avatar",
    ...memberGuards,
    uploadLimiter,
    upload.single("image"),
    controller.putAvatar
  );
  router.delete("/communities/:id/avatar", ...memberGuards, mutationLimiter, controller.deleteAvatar);

  router.put(
    "/communities/:id/cover",
    ...memberGuards,
    uploadLimiter,
    upload.single("image"),
    controller.putCover
  );
  router.delete("/communities/:id/cover", ...memberGuards, mutationLimiter, controller.deleteCover);

  // Membership & roles
  router.post("/communities/:id/join", ...memberGuards, mutationLimiter, controller.join);
  router.post("/communities/:id/leave", ...memberGuards, mutationLimiter, controller.leave);
  router.get("/communities/:id/members", optionalMember, controller.listMembers);
  router.post(
    "/communities/:id/members/:memberId/approve",
    ...memberGuards,
    mutationLimiter,
    controller.approveMember
  );
  router.post(
    "/communities/:id/members/:memberId/reject",
    ...memberGuards,
    mutationLimiter,
    controller.rejectMember
  );
  router.post(
    "/communities/:id/members/:memberId/remove",
    ...memberGuards,
    mutationLimiter,
    controller.removeMember
  );
  router.patch(
    "/communities/:id/members/:memberId/role",
    ...memberGuards,
    mutationLimiter,
    controller.updateRole
  );

  // Community feed, post media, likes, comments
  router.get("/communities/:id/posts", optionalMember, controller.listPosts);
  router.post("/communities/:id/posts", ...memberGuards, mutationLimiter, controller.createPost);
  router.patch(
    "/communities/:id/posts/:postId",
    ...memberGuards,
    mutationLimiter,
    controller.patchPost
  );
  router.delete(
    "/communities/:id/posts/:postId",
    ...memberGuards,
    mutationLimiter,
    controller.deletePost
  );
  router.put(
    "/communities/:id/posts/:postId/media",
    ...memberGuards,
    uploadLimiter,
    upload.single("image"),
    controller.putPostMedia
  );
  router.get("/communities/:id/posts/:postId/media", optionalMember, controller.getPostMedia);
  router.post(
    "/communities/:id/posts/:postId/like",
    ...memberGuards,
    mutationLimiter,
    controller.likePost
  );
  router.delete(
    "/communities/:id/posts/:postId/like",
    ...memberGuards,
    mutationLimiter,
    controller.unlikePost
  );
  router.get("/communities/:id/posts/:postId/comments", optionalMember, controller.listComments);
  router.post(
    "/communities/:id/posts/:postId/comments",
    ...memberGuards,
    mutationLimiter,
    controller.createComment
  );
  router.delete(
    "/communities/:id/posts/:postId/comments/:commentId",
    ...memberGuards,
    mutationLimiter,
    controller.deleteComment
  );

  return router;
}
