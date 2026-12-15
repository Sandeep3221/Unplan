import { apiBaseUrl } from "@/lib/api";
import { getBearerToken } from "@/services/experiences";
import type {
  AccountRestrictionsResponse,
  ModerationAppealItem,
  MyReportsPageResponse,
  ReportReason,
  ReportTargetType,
} from "@/types/safety";

export class SafetyApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(message: string, status: number, code: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function safetyRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = await getBearerToken();
  const headers: Record<string, string> = {
    Authorization: "Bearer " + token,
    ...(options.headers as Record<string, string> | undefined),
  };
  if (options.body) {
    headers["Content-Type"] = "application/json";
  }

  const response = await fetch(apiBaseUrl + path, {
    ...options,
    cache: "no-store",
    credentials: "omit",
    redirect: "error",
    headers,
  });

  const payload = (await response.json().catch(() => null)) as
    | { success: true; data: T }
    | { success: false; error?: { code?: string; message?: string } }
    | null;

  if (!response.ok || !payload || !payload.success) {
    const err = payload && !payload.success ? payload.error : undefined;
    throw new SafetyApiError(
      err?.message ?? "Request could not be completed.",
      response.status,
      err?.code ?? "REQUEST_FAILED"
    );
  }

  return payload.data;
}

export function submitReport(payload: {
  targetType: ReportTargetType;
  targetId: string;
  reason: ReportReason;
  explanation?: string | null;
}) {
  return safetyRequest<{
    id: string;
    status: string;
    message: string;
  }>("/reports", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function listMyReports(page = 1, limit = 15) {
  return safetyRequest<MyReportsPageResponse>(`/account/reports?page=${page}&limit=${limit}`);
}

export function getMyRestrictions() {
  return safetyRequest<AccountRestrictionsResponse>("/account/restrictions");
}

export function listMyAppeals() {
  return safetyRequest<ModerationAppealItem[]>("/account/appeals");
}

export function createAppeal(payload: {
  moderationActionId: string;
  restrictionId?: string;
  explanation: string;
}) {
  return safetyRequest<{ id: string; status: string }>("/account/appeals", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function submitAppealAdditionalInfo(appealId: string, additionalInfo: string) {
  return safetyRequest<{ id: string; status: string }>(`/account/appeals/${appealId}/info`, {
    method: "POST",
    body: JSON.stringify({ additionalInfo }),
  });
}
