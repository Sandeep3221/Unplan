import { apiBaseUrl } from "@/lib/api";
import { authClient } from "@/lib/auth/client";

export async function account<T>(path: string, options?: RequestInit): Promise<T> {
  // Better Auth's session token is opaque. The JWT plugin issues API bearer tokens.
  const { data, error } = await authClient.token();
  const token = data?.token;
  if (error || !token || !/^[\w-]+\.[\w-]+\.[\w-]+$/.test(token)) {
    throw Error("Your session is unavailable. Please sign in again.");
  }
  const response = await fetch(apiBaseUrl + "/account" + path, {
    ...options, cache: "no-store", credentials: "omit", redirect: "error",
    headers: {
      Authorization: "Bearer " + token,
      ...(options?.body && { "Content-Type": "application/json" }),
    },
  });
  const result = await response.json();
  if (!response.ok || !result.success) throw Error(result.error?.message ?? "Unable to load your account.");
  return result.data;
}
