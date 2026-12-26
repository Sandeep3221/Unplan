import type { RequestHandler } from "express";
import type { PrismaClient } from "../../generated/prisma/client.ts";
import { sendSuccess } from "../../lib/api-response.ts";
import { getRequestId } from "../auth/admin.ts";
import {
  createAdminCategory,
  createAdminLocation,
  getAdminOverview,
  getAdminUserDetail,
  listAdminAuditLogs,
  listAdminCategories,
  listAdminCommunities,
  listAdminExperiences,
  listAdminLocations,
  listAdminUsers,
  reactivateOrRevokeRestriction,
  restrictUserAccount,
  updateAdminCategory,
  updateAdminLocation,
  updatePlatformUserRole,
} from "./admin.service.ts";
import { clearCatalogCache } from "../experiences/experiences.service.ts";
import {
  adminCommunitiesQuery,
  adminExperiencesQuery,
  adminUsersQuery,
  auditLogsQuery,
  createCategoryInput,
  createLocationInput,
  overviewQuery,
  reactivateUserInput,
  restrictUserInput,
  updateCategoryInput,
  updateLocationInput,
  updateUserRoleInput,
  uuidParam,
} from "./admin.validation.ts";

export function makeAdminController(db: PrismaClient) {
  const getOverview: RequestHandler = async (req, res) => {
    const query = overviewQuery.parse(req.query);
    sendSuccess(res, await getAdminOverview(db, query));
  };

  const getUsers: RequestHandler = async (req, res) => {
    const query = adminUsersQuery.parse(req.query);
    sendSuccess(res, await listAdminUsers(db, query));
  };

  const getUserDetail: RequestHandler = async (req, res) => {
    const { id } = uuidParam.parse(req.params);
    sendSuccess(res, await getAdminUserDetail(db, id));
  };

  const postRestrictUser: RequestHandler = async (req, res) => {
    const { id } = uuidParam.parse(req.params);
    const input = restrictUserInput.parse(req.body);
    const result = await restrictUserAccount(
      db,
      id,
      { id: res.locals.userId, role: res.locals.platformRole },
      input,
      getRequestId(res)
    );
    sendSuccess(res, result, 201);
  };

  const postReactivateUser: RequestHandler = async (req, res) => {
    const { id } = uuidParam.parse(req.params);
    const input = reactivateUserInput.parse(req.body);
    const result = await reactivateOrRevokeRestriction(
      db,
      id,
      { id: res.locals.userId, role: res.locals.platformRole },
      input,
      getRequestId(res)
    );
    sendSuccess(res, result);
  };

  const patchUserRole: RequestHandler = async (req, res) => {
    const { id } = uuidParam.parse(req.params);
    const input = updateUserRoleInput.parse(req.body);
    const result = await updatePlatformUserRole(
      db,
      id,
      { id: res.locals.userId, role: res.locals.platformRole },
      input,
      getRequestId(res)
    );
    sendSuccess(res, result);
  };

  const getExperiences: RequestHandler = async (req, res) => {
    const query = adminExperiencesQuery.parse(req.query);
    sendSuccess(res, await listAdminExperiences(db, query));
  };

  const getCommunities: RequestHandler = async (req, res) => {
    const query = adminCommunitiesQuery.parse(req.query);
    sendSuccess(res, await listAdminCommunities(db, query));
  };

  const getAuditLogs: RequestHandler = async (req, res) => {
    const query = auditLogsQuery.parse(req.query);
    sendSuccess(res, await listAdminAuditLogs(db, query));
  };

  const getCategories: RequestHandler = async (_req, res) => {
    sendSuccess(res, await listAdminCategories(db));
  };

  const postCategory: RequestHandler = async (req, res) => {
    const input = createCategoryInput.parse(req.body);
    const created = await createAdminCategory(db, res.locals.userId, input, getRequestId(res));
    clearCatalogCache(db);
    sendSuccess(res, created, 201);
  };

  const patchCategory: RequestHandler = async (req, res) => {
    const { id } = uuidParam.parse(req.params);
    const input = updateCategoryInput.parse(req.body);
    const updated = await updateAdminCategory(db, id, res.locals.userId, input, getRequestId(res));
    clearCatalogCache(db);
    sendSuccess(res, updated);
  };

  const getLocations: RequestHandler = async (_req, res) => {
    sendSuccess(res, await listAdminLocations(db));
  };

  const postLocation: RequestHandler = async (req, res) => {
    const input = createLocationInput.parse(req.body);
    const created = await createAdminLocation(db, res.locals.userId, input, getRequestId(res));
    clearCatalogCache(db);
    sendSuccess(res, created, 201);
  };

  const patchLocation: RequestHandler = async (req, res) => {
    const { id } = uuidParam.parse(req.params);
    const input = updateLocationInput.parse(req.body);
    const updated = await updateAdminLocation(db, id, res.locals.userId, input, getRequestId(res));
    clearCatalogCache(db);
    sendSuccess(res, updated);
  };

  return {
    getOverview,
    getUsers,
    getUserDetail,
    postRestrictUser,
    postReactivateUser,
    patchUserRole,
    getExperiences,
    getCommunities,
    getAuditLogs,
    getCategories,
    postCategory,
    patchCategory,
    getLocations,
    postLocation,
    patchLocation,
  };
}
