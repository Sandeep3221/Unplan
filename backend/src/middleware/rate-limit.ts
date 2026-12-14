import type { RequestHandler } from "express";
import { sendError } from "../lib/api-response.ts";

interface RateWindow {
  count: number;
  resetAt: number;
}

export function createRateLimiter({
  windowMs,
  max,
  message = "Too many requests. Please slow down and try again.",
}: {
  windowMs: number;
  max: number;
  message?: string;
}): RequestHandler {
  const buckets = new Map<string, RateWindow>();
  const maxEntries = 5_000;

  return (req, res, next) => {
    const now = Date.now();
    if (buckets.size > maxEntries) {
      for (const [key, entry] of buckets) {
        if (entry.resetAt <= now) buckets.delete(key);
      }
    }

    const key = String(res.locals.userId ?? req.ip ?? "anonymous");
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
