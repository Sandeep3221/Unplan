import { getBearerToken, rejectBearerToken, tryGetBearerToken } from "@/lib/auth/token";

export class ApiError extends Error {
  constructor(message: string, readonly status: number, readonly code?: string) {
    super(message);
  }
}

export const ACCOUNT_ACCESS_LOST = "unplan:account-access-lost";
export const MEMBER_ACCESS_CHANGED = "unplan:member-access-changed";

export function notifyMemberAccessChanged(path: string) {
  if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent(MEMBER_ACCESS_CHANGED, { detail: path }));
}

export function notifyAccountAccessLost(code: string | undefined) {
  if (typeof window !== "undefined" && (code === "ACCOUNT_INACTIVE" || code === "VERIFY_EMAIL" || code === "UNAUTHORIZED")) {
    window.dispatchEvent(new CustomEvent(ACCOUNT_ACCESS_LOST, { detail: code }));
  }
}

export async function apiFetch(
  url: string,
  options: RequestInit = {},
  auth: "none" | "required" | "optional" = "required",
) {
  const headers = new Headers(options.headers);
  if (options.body && !(options.body instanceof FormData)) headers.set("Content-Type", "application/json");

  function send(token: string | null) {
    options.signal?.throwIfAborted();
    if (token) headers.set("Authorization", "Bearer " + token);
    return fetch(url, { ...options, headers, cache: options.cache ?? "no-store", credentials: "omit", redirect: "error" });
  }

  const token = auth === "required" ? await getBearerToken() : auth === "optional" ? await tryGetBearerToken() : null;
  const response = await send(token);
  if (token && response.status === 401) {
    const canRetry = ["GET", "HEAD"].includes((options.method ?? "GET").toUpperCase());
    rejectBearerToken(token, !canRetry);
    if (canRetry && !options.signal?.aborted) {
      const replacement = await tryGetBearerToken();
      if (replacement && replacement !== token) {
        const retry = await send(replacement);
        if (retry.status === 401) {
          rejectBearerToken(replacement, true);
          if (auth === "required") notifyAccountAccessLost("UNAUTHORIZED");
        }
        return retry;
      }
    }
    if (auth === "required" && !options.signal?.aborted) notifyAccountAccessLost("UNAUTHORIZED");
  }
  return response;
}
