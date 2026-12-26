import multer from "multer";
import { ZodError } from "zod";
import { Prisma } from "../generated/prisma/client.ts";
import type { ErrorRequestHandler, RequestHandler } from "express";
import { sendError } from "../lib/api-response.ts";
import { AppError } from "../lib/http-error.ts";
import { describeError } from "../lib/log-error.ts";

export const notFound: RequestHandler = (_req, res) => {
  sendError(res, 404, "NOT_FOUND", "Route not found.");
};

export const handleError: ErrorRequestHandler = (error: unknown, req, res, next) => {
  if (res.headersSent) {
    next(error);
    return;
  }

  if (error instanceof AppError) {
    return sendError(res, error.status, error.code, error.message);
  }

  if (error instanceof multer.MulterError) {
    if (error.code === "LIMIT_FILE_SIZE") {
      return sendError(res, 413, "FILE_TOO_LARGE", "Images must be 5 MB or smaller.");
    }
    return sendError(res, 400, "INVALID_UPLOAD", "Upload a single valid image file.");
  }

  if (error instanceof ZodError) {
    const firstIssue = error.issues[0];
    const message = firstIssue?.message || "Check the submitted fields.";
    return sendError(res, 400, "INVALID_INPUT", message);
  }

  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === "P2002") {
      const target = Array.isArray(error.meta?.target) ? error.meta.target.join(",") : "";
      if (target.includes("username")) {
        return sendError(res, 409, "USERNAME_TAKEN", "That username is taken.");
      }
      return sendError(res, 409, "CONFLICT", "A conflicting record already exists.");
    }
    if (error.code === "P2003") {
      return sendError(res, 400, "INVALID_SELECTION", "Choose an available option.");
    }
    if (error.code === "P2025") {
      return sendError(res, 403, "ACCOUNT_UNAVAILABLE", "Account is unavailable.");
    }
  }

  const type = error instanceof Error && "type" in error ? error.type : undefined;

  switch (type) {
    case "entity.parse.failed":
    case "request.size.invalid":
    case "request.aborted":
      sendError(res, 400, "INVALID_BODY", "Request body could not be parsed.");
      return;
    case "entity.too.large":
      sendError(res, 413, "BODY_TOO_LARGE", "Request body is too large.");
      return;
    case "encoding.unsupported":
    case "charset.unsupported":
      sendError(res, 415, "UNSUPPORTED_MEDIA_TYPE", "Request body encoding is unsupported.");
      return;
    default:
      // The matched route template identifies the endpoint without logging IDs or query strings.
      req.log.error({ ...describeError(error), route: req.route?.path }, "Unhandled request error");
      sendError(res, 500, "INTERNAL_ERROR", "An unexpected error occurred.");
  }
};
