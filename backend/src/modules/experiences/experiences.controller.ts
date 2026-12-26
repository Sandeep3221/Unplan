import type { RequestHandler } from "express";
import type { PrismaClient } from "../../generated/prisma/client.ts";
import { sendSuccess } from "../../lib/api-response.ts";
import { AppError } from "../../lib/http-error.ts";
import type { ObjectStorage } from "../../lib/storage.ts";
import {
  cancelExperience,
  createDraftExperience,
  deleteDraftExperience,
  getHostExperience,
  getHostExperienceCover,
  getPublicExperienceBySlug,
  getPublicExperienceCover,
  listActiveCategories,
  listHostExperiences,
  listLocations,
  listPublicExperiences,
  publishExperience,
  removeExperienceCover,
  updateExperience,
  uploadExperienceCover,
} from "./experiences.service.ts";
import {
  coverImageQuery,
  experienceInput,
  experienceListQuery,
  hostExperiencesQuery,
  slugParam,
  uuidParam,
} from "./experiences.validation.ts";

const catalogCacheControl = "public, max-age=60, stale-while-revalidate=3600";

export function createExperiencesController(
  db: PrismaClient | undefined,
  storage?: ObjectStorage
) {
  function requireDb(): PrismaClient {
    if (!db) {
      throw new AppError(503, "DATABASE_UNAVAILABLE", "Database is unavailable.");
    }
    return db;
  }

  const getCategories: RequestHandler = async (_req, res) => {
    const categories = await listActiveCategories(requireDb());
    res.set("Cache-Control", catalogCacheControl);
    sendSuccess(res, categories);
  };

  const getLocations: RequestHandler = async (_req, res) => {
    const locations = await listLocations(requireDb());
    res.set("Cache-Control", catalogCacheControl);
    sendSuccess(res, locations);
  };

  const listPublic: RequestHandler = async (req, res) => {
    const query = experienceListQuery.parse(req.query);
    const data = await listPublicExperiences(requireDb(), query, res.locals.userId);
    sendSuccess(res, data);
  };

  const getBySlug: RequestHandler = async (req, res) => {
    const { slug } = slugParam.parse(req.params);
    const experience = await getPublicExperienceBySlug(requireDb(), slug, res.locals.userId);
    sendSuccess(res, experience);
  };

  const getPublicCover: RequestHandler = async (req, res) => {
    const { id } = uuidParam.parse(req.params);
    const media = await getPublicExperienceCover(
      requireDb(),
      id,
      storage,
      res.locals.userId,
      coverImageQuery.parse(req.query)
    );
    res.set({
      "Content-Type": media.mimeType,
      "Cache-Control": media.cacheable ? "private, max-age=86400" : "private, no-store",
      "X-Content-Type-Options": "nosniff",
    });
    res.status(200).send(media.body);
  };

  const listMine: RequestHandler = async (req, res) => {
    const query = hostExperiencesQuery.parse(req.query);
    const items = await listHostExperiences(requireDb(), res.locals.userId, query);
    sendSuccess(res, items);
  };

  const getMine: RequestHandler = async (req, res) => {
    const { id } = uuidParam.parse(req.params);
    const item = await getHostExperience(requireDb(), id, res.locals.userId);
    sendSuccess(res, item);
  };

  const getMyCover: RequestHandler = async (req, res) => {
    const { id } = uuidParam.parse(req.params);
    const media = await getHostExperienceCover(requireDb(), id, res.locals.userId, storage);
    res.set({
      "Content-Type": media.mimeType,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    });
    res.status(200).send(media.body);
  };

  const createDraft: RequestHandler = async (req, res) => {
    const body = experienceInput.parse(req.body ?? {});
    const created = await createDraftExperience(requireDb(), res.locals.userId, body);
    res.status(201).json({ success: true, data: created });
  };

  const patch: RequestHandler = async (req, res) => {
    const { id } = uuidParam.parse(req.params);
    const body = experienceInput.parse(req.body ?? {});
    const updated = await updateExperience(requireDb(), id, res.locals.userId, body);
    sendSuccess(res, updated);
  };

  const publish: RequestHandler = async (req, res) => {
    const { id } = uuidParam.parse(req.params);
    const published = await publishExperience(requireDb(), id, res.locals.userId);
    sendSuccess(res, published);
  };

  const cancel: RequestHandler = async (req, res) => {
    const { id } = uuidParam.parse(req.params);
    const cancelled = await cancelExperience(requireDb(), id, res.locals.userId);
    sendSuccess(res, cancelled);
  };

  const removeDraft: RequestHandler = async (req, res) => {
    const { id } = uuidParam.parse(req.params);
    const result = await deleteDraftExperience(requireDb(), id, res.locals.userId, storage);
    if (result.storageCleanupFailed) {
      req.log.warn("Deleted draft cover cleanup failed in storage");
    }
    sendSuccess(res, { deleted: true, id: result.id });
  };

  const putCover: RequestHandler = async (req, res) => {
    const { id } = uuidParam.parse(req.params);
    if (!req.file?.buffer) {
      throw new AppError(400, "MISSING_FILE", "Attach a JPEG, PNG, or WebP cover image.");
    }
    const result = await uploadExperienceCover(
      requireDb(),
      id,
      res.locals.userId,
      req.file.buffer,
      storage
    );
    if (result.cleanupFailed) {
      req.log.warn("Previous cover cleanup failed in storage after replacement");
    }
    sendSuccess(res, result.experience);
  };

  const deleteCover: RequestHandler = async (req, res) => {
    const { id } = uuidParam.parse(req.params);
    const result = await removeExperienceCover(requireDb(), id, res.locals.userId, storage);
    if (result.cleanupFailed) {
      req.log.warn("Removed cover cleanup failed in storage");
    }
    sendSuccess(res, result.experience);
  };

  return {
    getCategories,
    getLocations,
    listPublic,
    getBySlug,
    getPublicCover,
    listMine,
    getMine,
    getMyCover,
    createDraft,
    patch,
    publish,
    cancel,
    removeDraft,
    putCover,
    deleteCover,
  };
}
