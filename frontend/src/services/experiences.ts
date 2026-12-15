import { apiBaseUrl } from "@/lib/api";
import { authClient } from "@/lib/auth/client";
import type {
  CategoryOption,
  ExperienceListResponse,
  ExperiencePayload,
  ExperienceType,
  HostExperience,
  HostLifecycleFilter,
  LocationOption,
  MyParticipationsResponse,
  ParticipantsListResponse,
  ParticipationRecord,
  ParticipationStatus,
  ParticipationStatusResponse,
  PrivateMeetingDetails,
  PublicExperience,
  PublicUserProfile,
  SavedExperiencesResponse,
} from "@/types/experience";

function apiRootUrl(): string {
  return apiBaseUrl.replace(/\/api\/v1\/?$/, "");
}

export function resolveApiMediaUrl(path: string | null | undefined): string | null {
  if (!path) return null;
  if (/^https?:\/\//i.test(path)) return path;
  return apiRootUrl() + (path.startsWith("/") ? path : `/${path}`);
}

export async function getBearerToken(): Promise<string> {
  const { data, error } = await authClient.token();
  const token = data?.token;
  if (error || !token || !/^[\w-]+\.[\w-]+\.[\w-]+$/.test(token)) {
    throw Error("Your session is unavailable. Please sign in again.");
  }
  return token;
}

export async function tryGetBearerToken(): Promise<string | null> {
  try {
    const { data, error } = await authClient.token();
    const token = data?.token;
    if (error || !token || !/^[\w-]+\.[\w-]+\.[\w-]+$/.test(token)) return null;
    return token;
  } catch {
    return null;
  }
}

export async function requestJson<T>(
  path: string,
  options: RequestInit = {},
  authMode: "none" | "required" | "optional" = "none"
): Promise<T> {
  const headers: Record<string, string> = {};
  if (authMode === "required") {
    headers.Authorization = "Bearer " + (await getBearerToken());
  } else if (authMode === "optional") {
    const token = await tryGetBearerToken();
    if (token) headers.Authorization = "Bearer " + token;
  }
  if (options.body && !(options.body instanceof FormData)) {
    headers["Content-Type"] = "application/json";
  }

  const response = await fetch(apiBaseUrl + path, {
    ...options,
    cache: "no-store",
    credentials: "omit",
    redirect: "error",
    headers: {
      ...headers,
      ...(options.headers as Record<string, string> | undefined),
    },
  });

  const payload = (await response.json().catch(() => null)) as
    | { success: true; data: T }
    | { success: false; error?: { message?: string } }
    | null;

  if (!response.ok || !payload || !payload.success) {
    const message =
      payload && "error" in payload ? payload.error?.message : undefined;
    throw Error(message ?? "Request failed. Please try again.");
  }
  return payload.data;
}

export function getCategories(): Promise<CategoryOption[]> {
  return requestJson<CategoryOption[]>("/categories");
}

export function getPublicLocations(): Promise<LocationOption[]> {
  return requestJson<LocationOption[]>("/locations");
}

export interface DiscoverFilters {
  locationId?: string;
  categoryId?: string;
  communityId?: string;
  category?: string;
  type?: ExperienceType | "";
  q?: string;
  timeframe?: "upcoming" | "today" | "week" | "month" | "all";
  sort?: "upcoming" | "newest";
  page?: number;
  limit?: number;
}

export function listPublicExperiences(
  filters: DiscoverFilters = {},
  includeAuth = false
): Promise<ExperienceListResponse> {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) {
    if (value !== undefined && value !== null && value !== "") {
      params.set(key, String(value));
    }
  }
  const query = params.toString();
  return requestJson<ExperienceListResponse>(
    "/experiences" + (query ? `?${query}` : ""),
    {},
    includeAuth ? "optional" : "none"
  );
}

export function getPublicExperienceBySlug(
  slug: string,
  includeAuth = false
): Promise<PublicExperience> {
  return requestJson<PublicExperience>(
    "/experiences/" + encodeURIComponent(slug),
    {},
    includeAuth ? "optional" : "none"
  );
}

export function getPublicUserProfile(
  username: string,
  includeAuth = false
): Promise<PublicUserProfile> {
  return requestJson<PublicUserProfile>(
    "/users/" + encodeURIComponent(username),
    {},
    includeAuth ? "optional" : "none"
  );
}

export function listMyExperiences(
  lifecycle: HostLifecycleFilter = "all"
): Promise<HostExperience[]> {
  return requestJson<HostExperience[]>(
    "/account/experiences?lifecycle=" + encodeURIComponent(lifecycle),
    {},
    "required"
  );
}

export function getMyExperience(id: string): Promise<HostExperience> {
  return requestJson<HostExperience>(
    "/account/experiences/" + encodeURIComponent(id),
    {},
    "required"
  );
}

export function createDraftExperience(payload: ExperiencePayload): Promise<HostExperience> {
  return requestJson<HostExperience>(
    "/experiences",
    { method: "POST", body: JSON.stringify(payload) },
    "required"
  );
}

export function updateExperience(
  id: string,
  payload: ExperiencePayload
): Promise<HostExperience> {
  return requestJson<HostExperience>(
    "/experiences/" + encodeURIComponent(id),
    { method: "PATCH", body: JSON.stringify(payload) },
    "required"
  );
}

export function publishExperience(id: string): Promise<HostExperience> {
  return requestJson<HostExperience>(
    `/experiences/${encodeURIComponent(id)}/publish`,
    { method: "POST" },
    "required"
  );
}

export function cancelExperience(id: string): Promise<HostExperience> {
  return requestJson<HostExperience>(
    `/experiences/${encodeURIComponent(id)}/cancel`,
    { method: "POST" },
    "required"
  );
}

export function deleteDraftExperience(id: string): Promise<{ deleted: boolean; id: string }> {
  return requestJson<{ deleted: boolean; id: string }>(
    `/experiences/${encodeURIComponent(id)}`,
    { method: "DELETE" },
    "required"
  );
}

export function removeExperienceCover(id: string): Promise<HostExperience> {
  return requestJson<HostExperience>(
    `/experiences/${encodeURIComponent(id)}/cover`,
    { method: "DELETE" },
    "required"
  );
}

// Participation & Bookmarks

export function getMyParticipation(id: string): Promise<ParticipationStatusResponse> {
  return requestJson<ParticipationStatusResponse>(
    `/experiences/${encodeURIComponent(id)}/participation`,
    {},
    "required"
  );
}

export function joinExperience(
  id: string,
  message?: string | null
): Promise<{
  participation: ParticipationRecord;
  confirmedCount: number;
  maxCapacity: number | null;
  remainingSpots: number | null;
  privateDetails: PrivateMeetingDetails | null;
}> {
  return requestJson(
    `/experiences/${encodeURIComponent(id)}/join`,
    { method: "POST", body: JSON.stringify({ ...(message ? { message } : {}) }) },
    "required"
  );
}

export function leaveExperience(id: string): Promise<{
  participation: ParticipationRecord;
  confirmedCount: number;
  maxCapacity: number | null;
  remainingSpots: number | null;
}> {
  return requestJson(
    `/experiences/${encodeURIComponent(id)}/leave`,
    { method: "POST" },
    "required"
  );
}

export function saveExperience(id: string): Promise<{ saved: boolean; experienceId: string }> {
  return requestJson(
    `/experiences/${encodeURIComponent(id)}/save`,
    { method: "POST" },
    "required"
  );
}

export function unsaveExperience(id: string): Promise<{ saved: boolean; experienceId: string }> {
  return requestJson(
    `/experiences/${encodeURIComponent(id)}/save`,
    { method: "DELETE" },
    "required"
  );
}

export function listMyParticipations(
  view: "going" | "requests" | "all" = "all",
  page = 1
): Promise<MyParticipationsResponse> {
  return requestJson<MyParticipationsResponse>(
    `/account/participations?view=${encodeURIComponent(view)}&page=${page}&limit=12`,
    {},
    "required"
  );
}

export function listSavedExperiences(page = 1): Promise<SavedExperiencesResponse> {
  return requestJson<SavedExperiencesResponse>(
    `/account/saved-experiences?page=${page}&limit=12`,
    {},
    "required"
  );
}

export function listExperienceParticipants(
  id: string,
  status?: ParticipationStatus
): Promise<ParticipantsListResponse> {
  const query = status ? `?status=${encodeURIComponent(status)}` : "";
  return requestJson<ParticipantsListResponse>(
    `/experiences/${encodeURIComponent(id)}/participants${query}`,
    {},
    "required"
  );
}

export function approveParticipant(
  id: string,
  participantId: string
): Promise<ParticipationRecord> {
  return requestJson<ParticipationRecord>(
    `/experiences/${encodeURIComponent(id)}/participants/${encodeURIComponent(participantId)}/approve`,
    { method: "POST" },
    "required"
  );
}

export function rejectParticipant(
  id: string,
  participantId: string
): Promise<ParticipationRecord> {
  return requestJson<ParticipationRecord>(
    `/experiences/${encodeURIComponent(id)}/participants/${encodeURIComponent(participantId)}/reject`,
    { method: "POST" },
    "required"
  );
}

export function removeParticipant(
  id: string,
  participantId: string
): Promise<ParticipationRecord> {
  return requestJson<ParticipationRecord>(
    `/experiences/${encodeURIComponent(id)}/participants/${encodeURIComponent(participantId)}/remove`,
    { method: "POST" },
    "required"
  );
}

export async function fetchAuthorizedApiBlobUrl(apiPath: string): Promise<string> {
  const token = await getBearerToken();
  const resolved = apiPath.startsWith("/api/v1") ? apiRootUrl() + apiPath : apiBaseUrl + apiPath;
  const response = await fetch(resolved, {
    cache: "no-store",
    credentials: "omit",
    headers: { Authorization: "Bearer " + token },
  });
  if (!response.ok) throw Error("Image is unavailable.");
  const blob = await response.blob();
  return URL.createObjectURL(blob);
}

export async function fetchAuthorizedCoverBlobUrl(id: string): Promise<string> {
  return fetchAuthorizedApiBlobUrl(`/experiences/${encodeURIComponent(id)}/cover`.replace(/^\/experiences/, "/account/experiences"));
}

export async function uploadExperienceCover(
  id: string,
  file: File,
  onProgress?: (percent: number) => void
): Promise<HostExperience> {
  const token = await getBearerToken();
  const formData = new FormData();
  formData.append("cover", file);

  return new Promise<HostExperience>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", `${apiBaseUrl}/experiences/${encodeURIComponent(id)}/cover`);
    xhr.setRequestHeader("Authorization", "Bearer " + token);

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && onProgress) {
        onProgress(Math.round((event.loaded / event.total) * 100));
      }
    };

    xhr.onload = () => {
      try {
        const payload = JSON.parse(xhr.responseText) as
          | { success: true; data: HostExperience }
          | { success: false; error?: { message?: string } };
        if (xhr.status >= 200 && xhr.status < 300 && payload.success) {
          resolve(payload.data);
          return;
        }
        const message =
          "error" in payload ? payload.error?.message : undefined;
        reject(Error(message ?? "Cover upload failed."));
      } catch {
        reject(Error("Cover upload failed."));
      }
    };

    xhr.onerror = () => reject(Error("Network error while uploading cover image."));
    xhr.send(formData);
  });
}
