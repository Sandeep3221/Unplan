import { apiBaseUrl } from "@/lib/api";
import { getBearerToken } from "@/services/experiences";
import type {
  AdminAppealItem,
  AdminAuditLogItem,
  AdminCategoryItem,
  AdminCommunityItem,
  AdminExperienceItem,
  AdminLocationItem,
  AdminModerationActionItem,
  AdminOverviewResponse,
  AdminReportDetail,
  AdminReportListItem,
  AdminUserDetail,
  AdminUserItem,
  PaginationMeta,
  ReportPriority,
} from "@/types/admin";
import type { PlatformRole } from "@/types/profile";
import type {
  AppealStatus,
  ReportStatus,
  ReportTargetType,
  RestrictionType,
} from "@/types/safety";

export class AdminApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(message: string, status: number, code: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function adminRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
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
    throw new AdminApiError(
      err?.message ?? "Admin request failed.",
      response.status,
      err?.code ?? "ADMIN_ERROR"
    );
  }

  return payload.data;
}

function toQuery(params: Record<string, string | number | boolean | undefined>): string {
  const search = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== "") search.set(k, String(v));
  }
  const str = search.toString();
  return str ? `?${str}` : "";
}

export function getAdminOverview(days = 30) {
  return adminRequest<AdminOverviewResponse>(`/admin/overview${toQuery({ days })}`);
}

export function listAdminUsers(params: {
  page?: number;
  limit?: number;
  q?: string;
  status?: string;
  role?: string;
}) {
  return adminRequest<{ items: AdminUserItem[]; pagination: PaginationMeta }>(
    `/admin/users${toQuery(params)}`
  );
}

export function getAdminUser(id: string) {
  return adminRequest<AdminUserDetail>(`/admin/users/${id}`);
}

export function restrictAdminUser(
  id: string,
  payload: {
    type: RestrictionType;
    reason: string;
    internalNote?: string | null;
    expiresAt?: string | null;
  }
) {
  return adminRequest<{ restrictionId: string; moderationActionId: string }>(
    `/admin/users/${id}/restrict`,
    {
      method: "POST",
      body: JSON.stringify(payload),
    }
  );
}

export function reactivateAdminUser(
  id: string,
  payload: { reason: string; restrictionId?: string }
) {
  return adminRequest<{ userId: string; status: string; revokedCount: number }>(
    `/admin/users/${id}/reactivate`,
    {
      method: "POST",
      body: JSON.stringify(payload),
    }
  );
}

export function updateAdminUserRole(
  id: string,
  payload: { role: PlatformRole; reason: string }
) {
  return adminRequest<{ id: string; username: string | null; role: PlatformRole }>(
    `/admin/users/${id}/role`,
    {
      method: "PATCH",
      body: JSON.stringify(payload),
    }
  );
}

export function listAdminReports(params: {
  page?: number;
  limit?: number;
  status?: ReportStatus | "";
  targetType?: ReportTargetType | "";
  priority?: ReportPriority | "";
  assignedToMe?: boolean;
  q?: string;
}) {
  return adminRequest<{ items: AdminReportListItem[]; pagination: PaginationMeta }>(
    `/admin/reports${toQuery(params)}`
  );
}

export function getAdminReport(id: string) {
  return adminRequest<AdminReportDetail>(`/admin/reports/${id}`);
}

export function assignAdminReport(
  id: string,
  payload: {
    moderatorId?: string | null;
    assignToSelf?: boolean;
    priority?: ReportPriority;
    internalNotes?: string | null;
  }
) {
  return adminRequest(`/admin/reports/${id}/assign`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function resolveAdminReport(
  id: string,
  payload: {
    status: "RESOLVED" | "DISMISSED";
    resolutionNote: string;
    internalNotes?: string | null;
    moderationDecision?: "NONE" | "HIDE_CONTENT" | "RESTRICT_ACCOUNT" | "SUSPEND_ACCOUNT";
    restrictionType?: RestrictionType;
    restrictionExpiresAt?: string | null;
  }
) {
  return adminRequest(`/admin/reports/${id}/resolve`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function listAdminExperiences(params: {
  page?: number;
  limit?: number;
  q?: string;
  status?: string;
  moderationStatus?: string;
}) {
  return adminRequest<{ items: AdminExperienceItem[]; pagination: PaginationMeta }>(
    `/admin/experiences${toQuery(params)}`
  );
}

export function listAdminCommunities(params: {
  page?: number;
  limit?: number;
  q?: string;
  status?: string;
  moderationStatus?: string;
}) {
  return adminRequest<{ items: AdminCommunityItem[]; pagination: PaginationMeta }>(
    `/admin/communities${toQuery(params)}`
  );
}

export function listAdminModerationActions(params: {
  page?: number;
  limit?: number;
  actionType?: string;
  targetType?: string;
}) {
  return adminRequest<{ items: AdminModerationActionItem[]; pagination: PaginationMeta }>(
    `/admin/moderation/actions${toQuery(params)}`
  );
}

export function executeAdminModerationAction(payload: {
  targetType: Exclude<ReportTargetType, "USER">;
  targetId: string;
  decision: "HIDE" | "RESTORE";
  reason: string;
  internalNote?: string | null;
}) {
  return adminRequest(`/admin/moderation/actions`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function listAdminAppeals(params: {
  page?: number;
  limit?: number;
  status?: AppealStatus | "";
  q?: string;
}) {
  return adminRequest<{ items: AdminAppealItem[]; pagination: PaginationMeta }>(
    `/admin/appeals${toQuery(params)}`
  );
}

export function resolveAdminAppeal(
  id: string,
  payload: { decision: "APPROVED" | "REJECTED" | "INFO_REQUESTED"; resolutionNote: string }
) {
  return adminRequest(`/admin/appeals/${id}/resolve`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function listAdminAuditLogs(params: {
  page?: number;
  limit?: number;
  action?: string;
  targetType?: string;
}) {
  return adminRequest<{ items: AdminAuditLogItem[]; pagination: PaginationMeta }>(
    `/admin/audit-logs${toQuery(params)}`
  );
}

export function listAdminCategories() {
  return adminRequest<AdminCategoryItem[]>("/admin/categories");
}

export function createAdminCategory(payload: {
  name: string;
  slug: string;
  description?: string | null;
  displayOrder: number;
  isActive: boolean;
}) {
  return adminRequest<AdminCategoryItem>("/admin/categories", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function updateAdminCategory(
  id: string,
  payload: Partial<{
    name: string;
    slug: string;
    description: string | null;
    displayOrder: number;
    isActive: boolean;
  }>
) {
  return adminRequest<AdminCategoryItem>(`/admin/categories/${id}`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export function listAdminLocations() {
  return adminRequest<AdminLocationItem[]>("/admin/locations");
}

export function createAdminLocation(payload: {
  name: string;
  district: string;
  state: string;
  country: string;
  latitude?: number | null;
  longitude?: number | null;
  isActive: boolean;
}) {
  return adminRequest<AdminLocationItem>("/admin/locations", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function updateAdminLocation(
  id: string,
  payload: Partial<{
    name: string;
    district: string;
    state: string;
    country: string;
    latitude: number | null;
    longitude: number | null;
    isActive: boolean;
  }>
) {
  return adminRequest<AdminLocationItem>(`/admin/locations/${id}`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}
