import { ZodError } from "zod";
import { Prisma } from "../generated/prisma/client.ts";
import type { ErrorRequestHandler, RequestHandler } from "express";
import { sendError } from "../lib/api-response.ts";

export const notFound: RequestHandler = (_req, res) => {
  sendError(res, 404, "NOT_FOUND", "Route not found.");
};

export const handleError: ErrorRequestHandler = (error: unknown, req, res, next) => {
  if (res.headersSent) {
    next(error);
    return;
  }

  if (error instanceof ZodError) {
    return sendError(res, 400, "INVALID_INPUT", "Check the submitted profile fields.");
  }
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === "P2002") return sendError(res, 409, "USERNAME_TAKEN", "That username is taken.");
    if (error.code === "P2003") return sendError(res, 400, "INVALID_SELECTION", "Choose an available location and interests.");
    if (error.code === "P2025") return sendError(res, 403, "ACCOUNT_UNAVAILABLE", "Account is unavailable.");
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
      req.log.error("Unhandled request error");
      sendError(res, 500, "INTERNAL_ERROR", "An unexpected error occurred.");
  }
};
