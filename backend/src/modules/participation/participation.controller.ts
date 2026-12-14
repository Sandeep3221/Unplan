import type { RequestHandler } from "express";
import type { PrismaClient } from "../../generated/prisma/client.ts";
import { sendSuccess } from "../../lib/api-response.ts";
import { AppError } from "../../lib/http-error.ts";
import {
  approveParticipant,
  getMyParticipation,
  joinExperience,
  leaveExperience,
  listExperienceParticipants,
  listMyParticipations,
  listSavedExperiences,
  rejectParticipant,
  removeParticipant,
  saveExperience,
  unsaveExperience,
} from "./participation.service.ts";
import {
  experienceIdParam,
  joinExperienceBody,
  listParticipantsQuery,
  myParticipationsQuery,
  participantActionParams,
  savedExperiencesQuery,
} from "./participation.validation.ts";

export function createParticipationController(db: PrismaClient | undefined) {
  function requireDb(): PrismaClient {
    if (!db) {
      throw new AppError(503, "DATABASE_UNAVAILABLE", "Database is unavailable.");
    }
    return db;
  }

  const join: RequestHandler = async (req, res) => {
    const { id } = experienceIdParam.parse(req.params);
    const body = joinExperienceBody.parse(req.body ?? {});
    const result = await joinExperience(requireDb(), id, res.locals.userId, body.message);
    sendSuccess(res, result);
  };

  const leave: RequestHandler = async (req, res) => {
    const { id } = experienceIdParam.parse(req.params);
    const result = await leaveExperience(requireDb(), id, res.locals.userId);
    sendSuccess(res, result);
  };

  const getStatus: RequestHandler = async (req, res) => {
    const { id } = experienceIdParam.parse(req.params);
    const result = await getMyParticipation(requireDb(), id, res.locals.userId);
    sendSuccess(res, result);
  };

  const listParticipants: RequestHandler = async (req, res) => {
    const { id } = experienceIdParam.parse(req.params);
    const query = listParticipantsQuery.parse(req.query);
    const result = await listExperienceParticipants(
      requireDb(),
      id,
      res.locals.userId,
      query
    );
    sendSuccess(res, result);
  };

  const approve: RequestHandler = async (req, res) => {
    const { id, participantId } = participantActionParams.parse(req.params);
    const result = await approveParticipant(
      requireDb(),
      id,
      participantId,
      res.locals.userId
    );
    sendSuccess(res, result);
  };

  const reject: RequestHandler = async (req, res) => {
    const { id, participantId } = participantActionParams.parse(req.params);
    const result = await rejectParticipant(
      requireDb(),
      id,
      participantId,
      res.locals.userId
    );
    sendSuccess(res, result);
  };

  const remove: RequestHandler = async (req, res) => {
    const { id, participantId } = participantActionParams.parse(req.params);
    const result = await removeParticipant(
      requireDb(),
      id,
      participantId,
      res.locals.userId
    );
    sendSuccess(res, result);
  };

  const myParticipations: RequestHandler = async (req, res) => {
    const query = myParticipationsQuery.parse(req.query);
    const result = await listMyParticipations(requireDb(), res.locals.userId, query);
    sendSuccess(res, result);
  };

  const save: RequestHandler = async (req, res) => {
    const { id } = experienceIdParam.parse(req.params);
    const result = await saveExperience(requireDb(), id, res.locals.userId);
    sendSuccess(res, result);
  };

  const unsave: RequestHandler = async (req, res) => {
    const { id } = experienceIdParam.parse(req.params);
    const result = await unsaveExperience(requireDb(), id, res.locals.userId);
    sendSuccess(res, result);
  };

  const mySaved: RequestHandler = async (req, res) => {
    const query = savedExperiencesQuery.parse(req.query);
    const result = await listSavedExperiences(requireDb(), res.locals.userId, query);
    sendSuccess(res, result);
  };

  return {
    join,
    leave,
    getStatus,
    listParticipants,
    approve,
    reject,
    remove,
    myParticipations,
    save,
    unsave,
    mySaved,
  };
}
