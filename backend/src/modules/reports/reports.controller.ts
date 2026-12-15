import type { RequestHandler } from "express";
import type { PrismaClient } from "../../generated/prisma/client.ts";
import { sendSuccess } from "../../lib/api-response.ts";
import { getRequestId } from "../auth/admin.ts";
import {
  assignAdminReport,
  createReport,
  getAdminReportDetail,
  listAdminReports,
  listMyReports,
  resolveAdminReport,
} from "./reports.service.ts";
import {
  adminReportsQuery,
  assignReportInput,
  createReportInput,
  myReportsQuery,
  reportIdParam,
  resolveReportInput,
} from "./reports.validation.ts";

export function makeReportsController(db: PrismaClient) {
  const submitReport: RequestHandler = async (req, res) => {
    const input = createReportInput.parse(req.body);
    const created = await createReport(db, res.locals.userId, input);
    sendSuccess(res, created, 201);
  };

  const getMyReports: RequestHandler = async (req, res) => {
    const query = myReportsQuery.parse(req.query);
    sendSuccess(res, await listMyReports(db, res.locals.userId, query));
  };

  const getAdminReports: RequestHandler = async (req, res) => {
    const query = adminReportsQuery.parse(req.query);
    sendSuccess(res, await listAdminReports(db, res.locals.userId, query));
  };

  const getAdminReport: RequestHandler = async (req, res) => {
    const { id } = reportIdParam.parse(req.params);
    const detail = await getAdminReportDetail(
      db,
      id,
      { id: res.locals.userId, role: res.locals.platformRole },
      getRequestId(res)
    );
    sendSuccess(res, detail);
  };

  const assignReport: RequestHandler = async (req, res) => {
    const { id } = reportIdParam.parse(req.params);
    const input = assignReportInput.parse(req.body);
    const updated = await assignAdminReport(
      db,
      id,
      { id: res.locals.userId, role: res.locals.platformRole },
      input,
      getRequestId(res)
    );
    sendSuccess(res, updated);
  };

  const resolveReport: RequestHandler = async (req, res) => {
    const { id } = reportIdParam.parse(req.params);
    const input = resolveReportInput.parse(req.body);
    const resolved = await resolveAdminReport(
      db,
      id,
      { id: res.locals.userId, role: res.locals.platformRole },
      input,
      getRequestId(res)
    );
    sendSuccess(res, resolved);
  };

  return {
    submitReport,
    getMyReports,
    getAdminReports,
    getAdminReport,
    assignReport,
    resolveReport,
  };
}
