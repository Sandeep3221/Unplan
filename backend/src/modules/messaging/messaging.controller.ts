import type { NextFunction, Request, Response } from "express";
import type { PrismaClient } from "../../generated/prisma/client.ts";
import { sendSuccess } from "../../lib/api-response.ts";
import { AppError } from "../../lib/http-error.ts";
import type { RealtimeService } from "../../lib/realtime.ts";
import type { ObjectStorage } from "../../lib/storage.ts";
import {
  attachmentRetrievalParam,
  conversationIdParam,
  conversationsListQuery,
  directConversationInput,
  editMessageInput,
  markReadInput,
  messageIdParam,
  messagesListQuery,
  preferencesInput,
  resourceIdParam,
  sendMessageInput,
  userIdentifierParam,
} from "./messaging.validation.ts";
import {
  blockUser,
  createOrOpenDirectConversation,
  deleteMessage,
  editMessage,
  ensureCommunityConversation,
  ensureExperienceConversation,
  getConversationAttachment,
  getConversationDetail,
  getConversationRealtimeDescriptor,
  getInboxRealtimeDescriptor,
  getUnreadCount,
  listBlockedUsers,
  listMessages,
  listMyConversations,
  markConversationRead,
  respondToDirectRequest,
  sendMessage,
  stageMessageAttachment,
  unblockUser,
  updateConversationPreferences,
} from "./messaging.service.ts";

function dbRequired(db: PrismaClient | undefined): PrismaClient {
  if (!db) throw new AppError(503, "DATABASE_UNAVAILABLE", "Database connection unavailable.");
  return db;
}

function userIdRequired(res: Response): string {
  const userId = res.locals.userId as string | undefined;
  if (!userId) throw new AppError(401, "UNAUTHORIZED", "Authentication required.");
  return userId;
}

export function createMessagingController(
  db?: PrismaClient,
  storage?: ObjectStorage,
  realtime?: RealtimeService
) {
  return {
    async listConversations(req: Request, res: Response, next: NextFunction) {
      try {
        const query = conversationsListQuery.parse(req.query);
        const data = await listMyConversations(dbRequired(db), userIdRequired(res), query);
        res.setHeader("Cache-Control", "private, no-store");
        sendSuccess(res, data);
      } catch (error) {
        next(error);
      }
    },

    async getUnread(req: Request, res: Response, next: NextFunction) {
      try {
        const data = await getUnreadCount(dbRequired(db), userIdRequired(res));
        res.setHeader("Cache-Control", "private, no-store");
        sendSuccess(res, data);
      } catch (error) {
        next(error);
      }
    },

    async createDirect(req: Request, res: Response, next: NextFunction) {
      try {
        const input = directConversationInput.parse(req.body ?? {});
        const data = await createOrOpenDirectConversation(
          dbRequired(db),
          userIdRequired(res),
          input
        );
        res.setHeader("Cache-Control", "private, no-store");
        sendSuccess(res, data);
      } catch (error) {
        next(error);
      }
    },

    async openExperienceChat(req: Request, res: Response, next: NextFunction) {
      try {
        const { id } = resourceIdParam.parse(req.params);
        const data = await ensureExperienceConversation(dbRequired(db), id, userIdRequired(res));
        res.setHeader("Cache-Control", "private, no-store");
        sendSuccess(res, data);
      } catch (error) {
        next(error);
      }
    },

    async openCommunityChat(req: Request, res: Response, next: NextFunction) {
      try {
        const { id } = resourceIdParam.parse(req.params);
        const data = await ensureCommunityConversation(dbRequired(db), id, userIdRequired(res));
        res.setHeader("Cache-Control", "private, no-store");
        sendSuccess(res, data);
      } catch (error) {
        next(error);
      }
    },

    async getConversation(req: Request, res: Response, next: NextFunction) {
      try {
        const { id } = conversationIdParam.parse(req.params);
        const data = await getConversationDetail(dbRequired(db), id, userIdRequired(res));
        res.setHeader("Cache-Control", "private, no-store");
        sendSuccess(res, data);
      } catch (error) {
        next(error);
      }
    },

    async acceptRequest(req: Request, res: Response, next: NextFunction) {
      try {
        const { id } = conversationIdParam.parse(req.params);
        const data = await respondToDirectRequest(
          dbRequired(db),
          id,
          userIdRequired(res),
          "ACCEPTED"
        );
        res.setHeader("Cache-Control", "private, no-store");
        sendSuccess(res, data);
      } catch (error) {
        next(error);
      }
    },

    async declineRequest(req: Request, res: Response, next: NextFunction) {
      try {
        const { id } = conversationIdParam.parse(req.params);
        const data = await respondToDirectRequest(
          dbRequired(db),
          id,
          userIdRequired(res),
          "DECLINED"
        );
        res.setHeader("Cache-Control", "private, no-store");
        sendSuccess(res, data);
      } catch (error) {
        next(error);
      }
    },

    async getMessages(req: Request, res: Response, next: NextFunction) {
      try {
        const { id } = conversationIdParam.parse(req.params);
        const query = messagesListQuery.parse(req.query);
        const data = await listMessages(dbRequired(db), id, userIdRequired(res), query);
        res.setHeader("Cache-Control", "private, no-store");
        sendSuccess(res, data);
      } catch (error) {
        next(error);
      }
    },

    async postMessage(req: Request, res: Response, next: NextFunction) {
      try {
        const { id } = conversationIdParam.parse(req.params);
        const input = sendMessageInput.parse(req.body ?? {});
        const result = await sendMessage(dbRequired(db), id, userIdRequired(res), input);
        res.setHeader("Cache-Control", "private, no-store");
        res.status(result.duplicate ? 200 : 201).json({ success: true, data: result.message });
      } catch (error) {
        next(error);
      }
    },

    async patchMessage(req: Request, res: Response, next: NextFunction) {
      try {
        const { id, messageId } = messageIdParam.parse(req.params);
        const input = editMessageInput.parse(req.body ?? {});
        const data = await editMessage(dbRequired(db), id, messageId, userIdRequired(res), input);
        res.setHeader("Cache-Control", "private, no-store");
        sendSuccess(res, data);
      } catch (error) {
        next(error);
      }
    },

    async removeMessage(req: Request, res: Response, next: NextFunction) {
      try {
        const { id, messageId } = messageIdParam.parse(req.params);
        const data = await deleteMessage(
          dbRequired(db),
          id,
          messageId,
          userIdRequired(res),
          storage
        );
        res.setHeader("Cache-Control", "private, no-store");
        sendSuccess(res, data);
      } catch (error) {
        next(error);
      }
    },

    async postAttachment(req: Request, res: Response, next: NextFunction) {
      try {
        const { id } = conversationIdParam.parse(req.params);
        if (!req.file?.buffer) {
          throw new AppError(400, "IMAGE_REQUIRED", "Select a JPEG, PNG, or WebP image.");
        }
        const data = await stageMessageAttachment(
          dbRequired(db),
          id,
          userIdRequired(res),
          req.file.buffer,
          storage
        );
        res.setHeader("Cache-Control", "private, no-store");
        res.status(201).json({ success: true, data });
      } catch (error) {
        next(error);
      }
    },

    async getAttachment(req: Request, res: Response, next: NextFunction) {
      try {
        const { messageId, attachmentId } = attachmentRetrievalParam.parse(req.params);
        const media = await getConversationAttachment(
          dbRequired(db),
          messageId,
          attachmentId,
          userIdRequired(res),
          storage
        );
        res.set({
          "Content-Type": media.mimeType,
          "Cache-Control": "private, no-store",
          "X-Content-Type-Options": "nosniff",
        });
        res.send(media.body);
      } catch (error) {
        next(error);
      }
    },

    async markRead(req: Request, res: Response, next: NextFunction) {
      try {
        const { id } = conversationIdParam.parse(req.params);
        const input = markReadInput.parse(req.body ?? {});
        const data = await markConversationRead(dbRequired(db), id, userIdRequired(res), input);
        res.setHeader("Cache-Control", "private, no-store");
        sendSuccess(res, data);
      } catch (error) {
        next(error);
      }
    },

    async patchPreferences(req: Request, res: Response, next: NextFunction) {
      try {
        const { id } = conversationIdParam.parse(req.params);
        const input = preferencesInput.parse(req.body ?? {});
        const data = await updateConversationPreferences(
          dbRequired(db),
          id,
          userIdRequired(res),
          input
        );
        res.setHeader("Cache-Control", "private, no-store");
        sendSuccess(res, data);
      } catch (error) {
        next(error);
      }
    },

    async getConversationRealtime(req: Request, res: Response, next: NextFunction) {
      try {
        const { id } = conversationIdParam.parse(req.params);
        const data = await getConversationRealtimeDescriptor(
          dbRequired(db),
          id,
          userIdRequired(res),
          realtime
        );
        res.setHeader("Cache-Control", "private, no-store");
        sendSuccess(res, data);
      } catch (error) {
        next(error);
      }
    },

    async getInboxRealtime(_req: Request, res: Response, next: NextFunction) {
      try {
        const data = await getInboxRealtimeDescriptor(userIdRequired(res), realtime);
        res.setHeader("Cache-Control", "private, no-store");
        sendSuccess(res, data);
      } catch (error) {
        next(error);
      }
    },

    async postBlock(req: Request, res: Response, next: NextFunction) {
      try {
        const { id } = userIdentifierParam.parse(req.params);
        const data = await blockUser(dbRequired(db), userIdRequired(res), id);
        res.setHeader("Cache-Control", "private, no-store");
        sendSuccess(res, data);
      } catch (error) {
        next(error);
      }
    },

    async deleteBlock(req: Request, res: Response, next: NextFunction) {
      try {
        const { id } = userIdentifierParam.parse(req.params);
        const data = await unblockUser(dbRequired(db), userIdRequired(res), id);
        res.setHeader("Cache-Control", "private, no-store");
        sendSuccess(res, data);
      } catch (error) {
        next(error);
      }
    },

    async listBlocked(req: Request, res: Response, next: NextFunction) {
      try {
        const data = await listBlockedUsers(dbRequired(db), userIdRequired(res));
        res.setHeader("Cache-Control", "private, no-store");
        sendSuccess(res, data);
      } catch (error) {
        next(error);
      }
    },
  };
}
