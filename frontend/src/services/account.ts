import { apiBaseUrl } from "@/lib/api";
import { apiFetch, notifyAccountAccessLost } from "@/lib/api-client";
import { SessionUnavailableError } from "@/lib/auth/token";

export class AccountApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(message: string, status: number, code: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export async function account<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await apiFetch(apiBaseUrl + "/account" + path, options).catch((error: unknown) => {
    if (error instanceof SessionUnavailableError) throw new AccountApiError(error.message, 401, "UNAUTHORIZED");
    throw error;
  });
  const result = await response.json();
  if (!response.ok || !result.success) {
    notifyAccountAccessLost(result.error?.code);
    throw new AccountApiError(
      result.error?.message ?? "Unable to load your account.",
      response.status,
      result.error?.code ?? "ACCOUNT_ERROR"
    );
  }
  return result.data;
}
