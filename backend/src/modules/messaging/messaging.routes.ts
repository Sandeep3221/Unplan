import { Router } from "express";
import multer from "multer";
import type { PrismaClient } from "../../generated/prisma/client.ts";
import { MAX_COVER_BYTES } from "../../lib/image.ts";
import type { RealtimeService } from "../../lib/realtime.ts";
import type { ObjectStorage } from "../../lib/storage.ts";
import { createRateLimiter } from "../../middleware/rate-limit.ts";
import { requireActiveMember, requireOnboardedMember } from "../auth/member.ts";
import { createMessagingController } from "./messaging.controller.ts";

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_COVER_BYTES,
    files: 1,
    fields: 2,
  },
});

export function messagingRouter(
  db: PrismaClient | undefined,
  authUrl?: string,
  storage?: ObjectStorage,
  realtime?: RealtimeService
) {
  const router = Router();
  const controller = createMessagingController(db, storage, realtime);
  const memberGuards = [...requireActiveMember(db, authUrl), requireOnboardedMember(db)];

  const directRequestLimiter = createRateLimiter({
    windowMs: 60_000,
    max: 10,
    message: "Too many direct message requests. Wait a moment and try again.",
  });

  const messageSendLimiter = createRateLimiter({
    windowMs: 60_000,
    max: 60,
    message: "You are sending messages too quickly. Wait a moment and try again.",
  });

  const attachmentUploadLimiter = createRateLimiter({
    windowMs: 60_000,
    max: 20,
    message: "Too many image uploads. Wait a moment and try again.",
  });

  const blockLimiter = createRateLimiter({
    windowMs: 60_000,
    max: 20,
    message: "Too many safety updates. Wait a moment and try again.",
  });

  // Inbox, unread counts & realtime inbox descriptor
  router.get("/account/conversations", ...memberGuards, controller.listConversations);
  router.get("/account/conversations/unread-count", ...memberGuards, controller.getUnread);
  router.get("/account/realtime/inbox", ...memberGuards, controller.getInboxRealtime);
  router.get("/account/blocked-users", ...memberGuards, controller.listBlocked);

  // Conversation creation & lookup
  router.post("/conversations/direct", ...memberGuards, directRequestLimiter, controller.createDirect);
  router.post("/experiences/:id/conversation", ...memberGuards, controller.openExperienceChat);
  router.post("/communities/:id/conversation", ...memberGuards, controller.openCommunityChat);
  router.get("/conversations/:id", ...memberGuards, controller.getConversation);
  router.post("/conversations/:id/accept", ...memberGuards, controller.acceptRequest);
  router.post("/conversations/:id/decline", ...memberGuards, controller.declineRequest);

  // Messages, attachments, read tracking & preferences
  router.get("/conversations/:id/messages", ...memberGuards, controller.getMessages);
  router.post(
    "/conversations/:id/messages",
    ...memberGuards,
    messageSendLimiter,
    controller.postMessage
  );
  router.patch(
    "/conversations/:id/messages/:messageId",
    ...memberGuards,
    messageSendLimiter,
    controller.patchMessage
  );
  router.delete(
    "/conversations/:id/messages/:messageId",
    ...memberGuards,
    messageSendLimiter,
    controller.removeMessage
  );
  router.post(
    "/conversations/:id/attachments",
    ...memberGuards,
    attachmentUploadLimiter,
    upload.single("image"),
    controller.postAttachment
  );
  router.get(
    "/messages/:messageId/attachments/:attachmentId",
    ...memberGuards,
    controller.getAttachment
  );
  router.post("/conversations/:id/read", ...memberGuards, controller.markRead);
  router.patch("/conversations/:id/preferences", ...memberGuards, controller.patchPreferences);
  router.get("/conversations/:id/realtime", ...memberGuards, controller.getConversationRealtime);

  // Blocking safety
  router.post("/users/:id/block", ...memberGuards, blockLimiter, controller.postBlock);
  router.delete("/users/:id/block", ...memberGuards, blockLimiter, controller.deleteBlock);

  return router;
}
