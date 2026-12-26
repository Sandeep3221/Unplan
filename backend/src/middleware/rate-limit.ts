import type { Request, RequestHandler, Response } from "express";
import { sendError } from "../lib/api-response.ts";

interface RateWindow {
  count: number;
  resetAt: number;
}

export function createRateLimiter({
  windowMs,
  max,
  message = "Too many requests. Please slow down and try again.",
  keyFor = (req, res) => String(res.locals.userId ?? req.ip ?? "anonymous"),
}: {
  windowMs: number;
  max: number;
  message?: string;
  /** Returning undefined skips the limit for that request. */
  keyFor?: (req: Request, res: Response) => string | undefined;
}): RequestHandler {
  const buckets = new Map<string, RateWindow>();
  const maxEntries = 5_000;

  return (req, res, next) => {
    const key = keyFor(req, res);
    if (key === undefined) return next();

    const now = Date.now();
    if (buckets.size > maxEntries) {
      for (const [key, entry] of buckets) {
        if (entry.resetAt <= now) buckets.delete(key);
      }
    }

    const existing = buckets.get(key);

    if (!existing || existing.resetAt <= now) {
      buckets.set(key, { count: 1, resetAt: now + windowMs });
      next();
      return;
    }

    if (existing.count >= max) {
      res.set("Retry-After", String(Math.ceil((existing.resetAt - now) / 1000)));
      sendError(res, 429, "RATE_LIMITED", message);
      return;
    }

    existing.count += 1;
    next();
  };
}

/**
 * Bounds total traffic from one client address. Behind a proxy that does not identify
 * the client, every visitor shares one address, so those requests are not limited.
 */
export function createClientRateLimiter(): RequestHandler {
  return createRateLimiter({
    windowMs: 60_000,
    max: 600,
    keyFor: (req) => {
      if (req.path === "/health" || req.path === "/ready") return undefined;
      return req.get("cf-connecting-ip") ?? (req.app.get("trust proxy") ? req.ip : undefined);
    },
  });
}
