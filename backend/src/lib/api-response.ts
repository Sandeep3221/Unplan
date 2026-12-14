import type { Response } from "express";

export function sendSuccess<T>(res: Response, data: T) {
  res.status(200).json({ success: true, data });
}

export function sendError(res: Response, status: number, code: string, message: string) {
  res.status(status).json({ success: false, error: { code, message } });
}
