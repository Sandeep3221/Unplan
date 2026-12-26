import type { NextFunction, Request, Response } from "express";
import type { PrismaClient } from "../../generated/prisma/client.ts";
import { coverImageQuery } from "../experiences/experiences.validation.ts";
import { sendSuccess } from "../../lib/api-response.ts";
import { AppError } from "../../lib/http-error.ts";
import type { ObjectStorage } from "../../lib/storage.ts";
import {
  commentsListQuery,
  communityCommentParam,
  communityIdParam,
  communityListQuery,
  communityMemberParam,
  communityPostParam,
  communitySlugParam,
  createCommentInput,
  createCommunityInput,
  createPostInput,
  feedListQuery,
  joinCommunityInput,
  membersListQuery,
  myCommunitiesQuery,
  updateCommunityInput,
  updateMemberRoleInput,
  updatePostInput,
} from "./communities.validation.ts";
import {
  archiveCommunity,
  createCommunity,
  decideMembershipRequest,
  getCommunityBySlug,
  getCommunityImage,
  joinCommunity,
  leaveCommunity,
  listCommunities,
  listCommunityMembers,
  listMyCommunities,
  removeCommunityImage,
  removeCommunityMember,
  updateCommunity,
  updateCommunityMemberRole,
  uploadCommunityImage,
} from "./communities.service.ts";
import {
  createCommunityPost,
  createPostComment,
  deleteCommunityPost,
  deletePostComment,
  getPostMedia,
  likeCommunityPost,
  listCommunityPosts,
  listPostComments,
  unlikeCommunityPost,
  updateCommunityPost,
  uploadPostMedia,
} from "./community-feed.service.ts";

function dbRequired(db: PrismaClient | undefined): PrismaClient {
  if (!db) throw new AppError(503, "DATABASE_UNAVAILABLE", "Database connection unavailable.");
  return db;
}

function userIdRequired(res: Response): string {
  const userId = res.locals.userId as string | undefined;
  if (!userId) throw new AppError(401, "UNAUTHORIZED", "Authentication required.");
  return userId;
}

function optionalUserId(res: Response): string | undefined {
  return res.locals.userId as string | undefined;
}

export function createCommunitiesController(db?: PrismaClient, storage?: ObjectStorage) {
  return {
    async listPublic(req: Request, res: Response, next: NextFunction) {
      try {
        const query = communityListQuery.parse(req.query);
        const viewerId = optionalUserId(res);
        const result = await listCommunities(dbRequired(db), query, viewerId);
        res.setHeader("Cache-Control", "private, no-store");
        sendSuccess(res, result);
      } catch (error) {
        next(error);
      }
    },

    async listMine(req: Request, res: Response, next: NextFunction) {
      try {
        const query = myCommunitiesQuery.parse(req.query);
        const items = await listMyCommunities(dbRequired(db), userIdRequired(res), query);
        res.setHeader("Cache-Control", "private, no-store");
        sendSuccess(res, items);
      } catch (error) {
        next(error);
      }
    },

    async getBySlug(req: Request, res: Response, next: NextFunction) {
      try {
        const { slug } = communitySlugParam.parse(req.params);
        const data = await getCommunityBySlug(dbRequired(db), slug, optionalUserId(res));
        res.setHeader("Cache-Control", "private, no-store");
        sendSuccess(res, data);
      } catch (error) {
        next(error);
      }
    },

    async create(req: Request, res: Response, next: NextFunction) {
      try {
        const input = createCommunityInput.parse(req.body);
        const data = await createCommunity(dbRequired(db), userIdRequired(res), input);
        res.setHeader("Cache-Control", "private, no-store");
        res.status(201).json({ success: true, data });
      } catch (error) {
        next(error);
      }
    },

    async patch(req: Request, res: Response, next: NextFunction) {
      try {
        const { id } = communityIdParam.parse(req.params);
        const input = updateCommunityInput.parse(req.body);
        const data = await updateCommunity(dbRequired(db), id, userIdRequired(res), input);
        res.setHeader("Cache-Control", "private, no-store");
        sendSuccess(res, data);
      } catch (error) {
        next(error);
      }
    },

    async archive(req: Request, res: Response, next: NextFunction) {
      try {
        const { id } = communityIdParam.parse(req.params);
        const data = await archiveCommunity(dbRequired(db), id, userIdRequired(res));
        res.setHeader("Cache-Control", "private, no-store");
        sendSuccess(res, data);
      } catch (error) {
        next(error);
      }
    },

    async putAvatar(req: Request, res: Response, next: NextFunction) {
      try {
        const { id } = communityIdParam.parse(req.params);
        if (!req.file?.buffer) {
          throw new AppError(400, "IMAGE_REQUIRED", "Select a JPEG, PNG, or WebP avatar image.");
        }
        const data = await uploadCommunityImage(
          dbRequired(db),
          id,
          userIdRequired(res),
          "avatar",
          req.file.buffer,
          storage
        );
        res.setHeader("Cache-Control", "private, no-store");
        sendSuccess(res, data);
      } catch (error) {
        next(error);
      }
    },

    async deleteAvatar(req: Request, res: Response, next: NextFunction) {
      try {
        const { id } = communityIdParam.parse(req.params);
        const data = await removeCommunityImage(
          dbRequired(db),
          id,
          userIdRequired(res),
          "avatar",
          storage
        );
        res.setHeader("Cache-Control", "private, no-store");
        sendSuccess(res, data);
      } catch (error) {
        next(error);
      }
    },

    async getAvatar(req: Request, res: Response, next: NextFunction) {
      try {
        const { id } = communityIdParam.parse(req.params);
        const image = await getCommunityImage(
          dbRequired(db),
          id,
          "avatar",
          storage,
          optionalUserId(res),
          coverImageQuery.parse(req.query)
        );
        res.set({
          "Content-Type": image.mimeType,
          "Cache-Control": image.cacheable ? "private, max-age=86400" : "private, no-store",
          "X-Content-Type-Options": "nosniff",
        });
        res.send(image.body);
      } catch (error) {
        next(error);
      }
    },

    async putCover(req: Request, res: Response, next: NextFunction) {
      try {
        const { id } = communityIdParam.parse(req.params);
        if (!req.file?.buffer) {
          throw new AppError(400, "IMAGE_REQUIRED", "Select a JPEG, PNG, or WebP cover image.");
        }
        const data = await uploadCommunityImage(
          dbRequired(db),
          id,
          userIdRequired(res),
          "cover",
          req.file.buffer,
          storage
        );
        res.setHeader("Cache-Control", "private, no-store");
        sendSuccess(res, data);
      } catch (error) {
        next(error);
      }
    },

    async deleteCover(req: Request, res: Response, next: NextFunction) {
      try {
        const { id } = communityIdParam.parse(req.params);
        const data = await removeCommunityImage(
          dbRequired(db),
          id,
          userIdRequired(res),
          "cover",
          storage
        );
        res.setHeader("Cache-Control", "private, no-store");
        sendSuccess(res, data);
      } catch (error) {
        next(error);
      }
    },

    async getCover(req: Request, res: Response, next: NextFunction) {
      try {
        const { id } = communityIdParam.parse(req.params);
        const image = await getCommunityImage(
          dbRequired(db),
          id,
          "cover",
          storage,
          optionalUserId(res),
          coverImageQuery.parse(req.query)
        );
        res.set({
          "Content-Type": image.mimeType,
          "Cache-Control": image.cacheable ? "private, max-age=86400" : "private, no-store",
          "X-Content-Type-Options": "nosniff",
        });
        res.send(image.body);
      } catch (error) {
        next(error);
      }
    },

    async join(req: Request, res: Response, next: NextFunction) {
      try {
        const { id } = communityIdParam.parse(req.params);
        const body = joinCommunityInput.parse(req.body ?? {});
        const data = await joinCommunity(dbRequired(db), id, userIdRequired(res), body.message);
        res.setHeader("Cache-Control", "private, no-store");
        sendSuccess(res, data);
      } catch (error) {
        next(error);
      }
    },

    async leave(req: Request, res: Response, next: NextFunction) {
      try {
        const { id } = communityIdParam.parse(req.params);
        const data = await leaveCommunity(dbRequired(db), id, userIdRequired(res));
        res.setHeader("Cache-Control", "private, no-store");
        sendSuccess(res, data);
      } catch (error) {
        next(error);
      }
    },

    async listMembers(req: Request, res: Response, next: NextFunction) {
      try {
        const { id } = communityIdParam.parse(req.params);
        const query = membersListQuery.parse(req.query);
        const data = await listCommunityMembers(dbRequired(db), id, query, optionalUserId(res));
        res.setHeader("Cache-Control", "private, no-store");
        sendSuccess(res, data);
      } catch (error) {
        next(error);
      }
    },

    async approveMember(req: Request, res: Response, next: NextFunction) {
      try {
        const { id, memberId } = communityMemberParam.parse(req.params);
        const data = await decideMembershipRequest(
          dbRequired(db),
          id,
          memberId,
          userIdRequired(res),
          "APPROVE"
        );
        res.setHeader("Cache-Control", "private, no-store");
        sendSuccess(res, data);
      } catch (error) {
        next(error);
      }
    },

    async rejectMember(req: Request, res: Response, next: NextFunction) {
      try {
        const { id, memberId } = communityMemberParam.parse(req.params);
        const data = await decideMembershipRequest(
          dbRequired(db),
          id,
          memberId,
          userIdRequired(res),
          "REJECT"
        );
        res.setHeader("Cache-Control", "private, no-store");
        sendSuccess(res, data);
      } catch (error) {
        next(error);
      }
    },

    async removeMember(req: Request, res: Response, next: NextFunction) {
      try {
        const { id, memberId } = communityMemberParam.parse(req.params);
        const data = await removeCommunityMember(dbRequired(db), id, memberId, userIdRequired(res));
        res.setHeader("Cache-Control", "private, no-store");
        sendSuccess(res, data);
      } catch (error) {
        next(error);
      }
    },

    async updateRole(req: Request, res: Response, next: NextFunction) {
      try {
        const { id, memberId } = communityMemberParam.parse(req.params);
        const body = updateMemberRoleInput.parse(req.body);
        const data = await updateCommunityMemberRole(
          dbRequired(db),
          id,
          memberId,
          userIdRequired(res),
          body
        );
        res.setHeader("Cache-Control", "private, no-store");
        sendSuccess(res, data);
      } catch (error) {
        next(error);
      }
    },

    async listPosts(req: Request, res: Response, next: NextFunction) {
      try {
        const { id } = communityIdParam.parse(req.params);
        const query = feedListQuery.parse(req.query);
        const data = await listCommunityPosts(dbRequired(db), id, query, optionalUserId(res));
        res.setHeader("Cache-Control", "private, no-store");
        sendSuccess(res, data);
      } catch (error) {
        next(error);
      }
    },

    async createPost(req: Request, res: Response, next: NextFunction) {
      try {
        const { id } = communityIdParam.parse(req.params);
        const input = createPostInput.parse(req.body);
        const data = await createCommunityPost(dbRequired(db), id, userIdRequired(res), input);
        res.setHeader("Cache-Control", "private, no-store");
        res.status(201).json({ success: true, data });
      } catch (error) {
        next(error);
      }
    },

    async patchPost(req: Request, res: Response, next: NextFunction) {
      try {
        const { id, postId } = communityPostParam.parse(req.params);
        const input = updatePostInput.parse(req.body);
        const data = await updateCommunityPost(
          dbRequired(db),
          id,
          postId,
          userIdRequired(res),
          input
        );
        res.setHeader("Cache-Control", "private, no-store");
        sendSuccess(res, data);
      } catch (error) {
        next(error);
      }
    },

    async deletePost(req: Request, res: Response, next: NextFunction) {
      try {
        const { id, postId } = communityPostParam.parse(req.params);
        const data = await deleteCommunityPost(
          dbRequired(db),
          id,
          postId,
          userIdRequired(res),
          storage
        );
        res.setHeader("Cache-Control", "private, no-store");
        sendSuccess(res, data);
      } catch (error) {
        next(error);
      }
    },

    async putPostMedia(req: Request, res: Response, next: NextFunction) {
      try {
        const { id, postId } = communityPostParam.parse(req.params);
        if (!req.file?.buffer) {
          throw new AppError(400, "IMAGE_REQUIRED", "Select a JPEG, PNG, or WebP photo.");
        }
        const data = await uploadPostMedia(
          dbRequired(db),
          id,
          postId,
          userIdRequired(res),
          req.file.buffer,
          storage
        );
        res.setHeader("Cache-Control", "private, no-store");
        sendSuccess(res, data);
      } catch (error) {
        next(error);
      }
    },

    async getPostMedia(req: Request, res: Response, next: NextFunction) {
      try {
        const { id, postId } = communityPostParam.parse(req.params);
        const image = await getPostMedia(
          dbRequired(db),
          id,
          postId,
          optionalUserId(res),
          storage
        );
        res.set({
          "Content-Type": image.mimeType,
          "Cache-Control": "private, no-store",
          "X-Content-Type-Options": "nosniff",
        });
        res.send(image.body);
      } catch (error) {
        next(error);
      }
    },

    async likePost(req: Request, res: Response, next: NextFunction) {
      try {
        const { id, postId } = communityPostParam.parse(req.params);
        const data = await likeCommunityPost(dbRequired(db), id, postId, userIdRequired(res));
        res.setHeader("Cache-Control", "private, no-store");
        sendSuccess(res, data);
      } catch (error) {
        next(error);
      }
    },

    async unlikePost(req: Request, res: Response, next: NextFunction) {
      try {
        const { id, postId } = communityPostParam.parse(req.params);
        const data = await unlikeCommunityPost(dbRequired(db), id, postId, userIdRequired(res));
        res.setHeader("Cache-Control", "private, no-store");
        sendSuccess(res, data);
      } catch (error) {
        next(error);
      }
    },

    async listComments(req: Request, res: Response, next: NextFunction) {
      try {
        const { id, postId } = communityPostParam.parse(req.params);
        const query = commentsListQuery.parse(req.query);
        const data = await listPostComments(
          dbRequired(db),
          id,
          postId,
          query,
          optionalUserId(res)
        );
        res.setHeader("Cache-Control", "private, no-store");
        sendSuccess(res, data);
      } catch (error) {
        next(error);
      }
    },

    async createComment(req: Request, res: Response, next: NextFunction) {
      try {
        const { id, postId } = communityPostParam.parse(req.params);
        const input = createCommentInput.parse(req.body);
        const data = await createPostComment(
          dbRequired(db),
          id,
          postId,
          userIdRequired(res),
          input
        );
        res.setHeader("Cache-Control", "private, no-store");
        res.status(201).json({ success: true, data });
      } catch (error) {
        next(error);
      }
    },

    async deleteComment(req: Request, res: Response, next: NextFunction) {
      try {
        const { id, postId, commentId } = communityCommentParam.parse(req.params);
        const data = await deletePostComment(
          dbRequired(db),
          id,
          postId,
          commentId,
          userIdRequired(res)
        );
        res.setHeader("Cache-Control", "private, no-store");
        sendSuccess(res, data);
      } catch (error) {
        next(error);
      }
    },
  };
}
