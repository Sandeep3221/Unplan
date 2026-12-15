import type { RequestHandler } from "express";
import { z } from "zod";
import { sendError } from "../../lib/api-response.ts";

const claims = z.object({ sub: z.string().min(1), email: z.email(), emailVerified: z.boolean() });
export type Identity = z.infer<typeof claims>;

const verifierCache = new Map<string, Promise<(token: string) => Promise<Identity | null>>>();

async function createVerifier(baseUrl: string) {
  const { createRemoteJWKSet, jwtVerify, errors } = await import("jose");
  const issuer = new URL(baseUrl).origin;
  const keys = createRemoteJWKSet(new URL(baseUrl.replace(/\/$/, "") + "/.well-known/jwks.json"));
  return async (token: string) => {
    try {
      const { payload } = await jwtVerify(token, keys, {
        issuer, audience: issuer, algorithms: ["EdDSA"], requiredClaims: ["exp", "sub"],
      });
      const identity = claims.safeParse(payload);
      return identity.success ? identity.data : null;
    } catch (error) {
      if (error instanceof errors.JWTInvalid || error instanceof errors.JWTExpired ||
          error instanceof errors.JWTClaimValidationFailed || error instanceof errors.JWSInvalid ||
          error instanceof errors.JWSSignatureVerificationFailed || error instanceof errors.JOSEAlgNotAllowed ||
          error instanceof errors.JWKSNoMatchingKey) return null;
      throw error;
    }
  };
}

function getVerifier(baseUrl: string) {
  let cached = verifierCache.get(baseUrl);
  if (!cached) {
    cached = createVerifier(baseUrl);
    verifierCache.set(baseUrl, cached);
  }
  return cached;
}

function readBearerToken(header?: string) {
  return /^Bearer ([\w-]+\.[\w-]+\.[\w-]+)$/i.exec(header ?? "")?.[1];
}

export async function verifyBearerToken(
  authorizationHeader: string | undefined,
  baseUrl: string
): Promise<Identity | null> {
  const bearer = readBearerToken(authorizationHeader);
  if (!bearer) return null;
  const verifier = await getVerifier(baseUrl);
  return verifier(bearer);
}

export function authenticate(baseUrl?: string): RequestHandler {
  return async (req, res, next) => {
    res.set("Cache-Control", "private, no-store");
    const bearer = readBearerToken(req.get("Authorization"));
    if (!bearer) return sendError(res, 401, "UNAUTHORIZED", "Sign in to continue.");
    if (!baseUrl) return sendError(res, 503, "AUTH_UNAVAILABLE", "Authentication is unavailable.");
    try {
      const identity = await (await getVerifier(baseUrl))(bearer);
      if (!identity) return sendError(res, 401, "UNAUTHORIZED", "Session expired or invalid.");
      if (!identity.emailVerified) return sendError(res, 403, "VERIFY_EMAIL", "Verify your email to continue.");
      res.locals.identity = identity;
    } catch {
      return sendError(res, 503, "AUTH_UNAVAILABLE", "Authentication is unavailable.");
    }
    next();
  };
}
