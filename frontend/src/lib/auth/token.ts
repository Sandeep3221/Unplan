"use client";

const refreshMarginMs = 15_000;
const retryDelayMs = 3_000;

let identity: string | undefined;
let generation = 0;
let cached: { value: string; expiresAt: number } | undefined;
let pending: Promise<string> | undefined;
let retryAfter = 0;
let rejected: string | undefined;

export const AUTH_SESSION_CHANGED = "unplan:auth-session-changed";
const sessionChannel = typeof window !== "undefined" && typeof BroadcastChannel === "function"
  ? new BroadcastChannel(AUTH_SESSION_CHANGED)
  : null;

sessionChannel?.addEventListener("message", () => {
  clearBearerToken();
  window.dispatchEvent(new Event(AUTH_SESSION_CHANGED));
});

export class SessionUnavailableError extends Error {
  constructor() {
    super("Your session is unavailable. Please sign in again.");
  }
}

export function clearBearerToken() {
  generation++;
  cached = undefined;
  pending = undefined;
  rejected = undefined;
  retryAfter = 0;
}

export function announceAuthSessionChange() {
  clearBearerToken();
  sessionChannel?.postMessage("changed");
}

export function setBearerIdentity(userId?: string) {
  if (identity === userId) return;
  identity = userId;
  if (userId && cached && cached.expiresAt > Date.now() && readClaims(cached.value)?.sub === userId) {
    return;
  }
  clearBearerToken();
}

function readClaims(token: string): { exp: number; sub: string } | null {
  if (!/^[\w-]+\.[\w-]+\.[\w-]+$/.test(token)) return null;
  try {
    const { exp, sub } = JSON.parse(atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
    return Number.isFinite(exp) && typeof sub === "string" ? { exp, sub } : null;
  } catch {
    return null;
  }
}

export function getBearerToken(): Promise<string> {
  if (cached && cached.expiresAt > Date.now() + refreshMarginMs) return Promise.resolve(cached.value);
  if (pending) return pending;
  if (Date.now() < retryAfter) {
    if (cached && cached.expiresAt > Date.now()) return Promise.resolve(cached.value);
    return Promise.reject(new SessionUnavailableError());
  }

  const requestGeneration = generation;
  // The SDK shares its get-session cache with /token. The dedicated token response has its own lifetime.
  // Loading the SDK on first use keeps it out of the landing page and public browsing.
  pending = import("./client")
    .then(({ authClient }) => authClient.token({ fetchOptions: { headers: { "X-Force-Fetch": "true" } } }))
    .then(({ data, error }) => {
      const token = data?.token;
      const claims = token ? readClaims(token) : null;
      if (requestGeneration !== generation || error || !token || !claims ||
        (identity && claims.sub !== identity) || claims.exp * 1000 <= Date.now() || token === rejected) {
        throw new SessionUnavailableError();
      }
      cached = { value: token, expiresAt: claims.exp * 1000 };
      retryAfter = cached.expiresAt <= Date.now() + refreshMarginMs ? Date.now() + retryDelayMs : 0;
      return token;
    })
    .catch(() => {
      if (requestGeneration === generation) {
        retryAfter = Date.now() + retryDelayMs;
        if (cached && cached.expiresAt > Date.now()) return cached.value;
      }
      throw new SessionUnavailableError();
    })
    .finally(() => {
      if (requestGeneration === generation) pending = undefined;
    });
  return pending;
}

export function rejectBearerToken(token: string, backOff = false) {
  if (cached?.value !== token) return;
  cached = undefined;
  rejected = token;
  if (backOff) retryAfter = Date.now() + retryDelayMs;
}

export function tryGetBearerToken() {
  return getBearerToken().catch(() => null);
}
