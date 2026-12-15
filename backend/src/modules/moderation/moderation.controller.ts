import type { RequestHandler } from "express";
import type { PrismaClient } from "../../generated/prisma/client.ts";
import { sendSuccess } from "../../lib/api-response.ts";
import { getRequestId } from "../auth/admin.ts";
import {
  createAppeal,
  executeContentModerationAction,
  getMyRestrictionsAndDecisions,
  listAdminAppeals,
  listModerationActions,
  listMyAppeals,
  resolveAdminAppeal,
  submitAdditionalAppealInfo,
} from "./moderation.service.ts";
import {
  adminAppealsQuery,
  appealIdParam,
  createAppealInput,
  moderationActionInput,
  moderationActionsListQuery,
  resolveAppealInput,
  submitAppealInfoInput,
} from "./moderation.validation.ts";

export function makeModerationController(db: PrismaClient) {
  const getAccountRestrictions: RequestHandler = async (_req, res) => {
    res.set("Cache-Control", "private, no-store");
    sendSuccess(res, await getMyRestrictionsAndDecisions(db, res.locals.userId));
  };

  const getAccountAppeals: RequestHandler = async (_req, res) => {
    res.set("Cache-Control", "private, no-store");
    sendSuccess(res, await listMyAppeals(db, res.locals.userId));
  };

  const postAccountAppeal: RequestHandler = async (req, res) => {
    const input = createAppealInput.parse(req.body);
    sendSuccess(res, await createAppeal(db, res.locals.userId, input), 201);
  };

  const postAppealInfo: RequestHandler = async (req, res) => {
    const { id } = appealIdParam.parse(req.params);
    const input = submitAppealInfoInput.parse(req.body);
    sendSuccess(res, await submitAdditionalAppealInfo(db, id, res.locals.userId, input));
  };

  const postModerationAction: RequestHandler = async (req, res) => {
    const input = moderationActionInput.parse(req.body);
    const result = await executeContentModerationAction(
      db,
      { id: res.locals.userId, role: res.locals.platformRole },
      input,
      getRequestId(res)
    );
    sendSuccess(res, result, 201);
  };

  const getModerationActions: RequestHandler = async (req, res) => {
    const query = moderationActionsListQuery.parse(req.query);
    sendSuccess(res, await listModerationActions(db, query));
  };

  const getAppeals: RequestHandler = async (req, res) => {
    const query = adminAppealsQuery.parse(req.query);
    sendSuccess(res, await listAdminAppeals(db, query));
  };

  const resolveAppeal: RequestHandler = async (req, res) => {
    const { id } = appealIdParam.parse(req.params);
    const input = resolveAppealInput.parse(req.body);
    const resolved = await resolveAdminAppeal(
      db,
      id,
      { id: res.locals.userId, role: res.locals.platformRole },
      input,
      getRequestId(res)
    );
    sendSuccess(res, resolved);
  };

  return {
    getAccountRestrictions,
    getAccountAppeals,
    postAccountAppeal,
    postAppealInfo,
    postModerationAction,
    getModerationActions,
    getAppeals,
    resolveAppeal,
  };
}
