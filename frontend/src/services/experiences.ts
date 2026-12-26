import { apiBaseUrl, apiRootUrl } from "@/lib/api";
import { apiFetch, ApiError, notifyAccountAccessLost, notifyMemberAccessChanged } from "@/lib/api-client";
import { getBearerToken, rejectBearerToken } from "@/lib/auth/token";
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

export { cardImagePath, resolveApiMediaUrl } from "@/lib/api";
export { tryGetBearerToken } from "@/lib/auth/token";

export async function requestJson<T>(
  path: string,
  options: RequestInit = {},
  authMode: "none" | "required" | "optional" = "none"
): Promise<T> {
  const response = await apiFetch(apiBaseUrl + path, options, authMode);

  const payload = (await response.json().catch(() => null)) as
    | { success: true; data: T }
    | { success: false; error?: { code?: string; message?: string } }
    | null;

  if (!response.ok || !payload || !payload.success) {
    const error = payload && "error" in payload ? payload.error : undefined;
    notifyAccountAccessLost(error?.code);
    throw new ApiError(error?.message ?? "Request failed. Please try again.", response.status, error?.code);
  }
  if (options.method && options.method !== "GET") notifyMemberAccessChanged(path);
  return payload.data;
}

export function getCategories(signal?: AbortSignal): Promise<CategoryOption[]> {
  return requestJson<CategoryOption[]>("/categories", { signal, cache: "default" });
}

export function getPublicLocations(signal?: AbortSignal): Promise<LocationOption[]> {
  return requestJson<LocationOption[]>("/locations", { signal, cache: "default" });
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
  includeAuth = false,
  signal?: AbortSignal,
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
    { signal },
    includeAuth ? "optional" : "none"
  );
}

export function getPublicExperienceBySlug(
  slug: string,
  includeAuth = false,
  signal?: AbortSignal,
): Promise<PublicExperience> {
  return requestJson<PublicExperience>(
    "/experiences/" + encodeURIComponent(slug),
    { signal },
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
  lifecycle: HostLifecycleFilter = "all", signal?: AbortSignal
): Promise<HostExperience[]> {
  return requestJson<HostExperience[]>(
    "/account/experiences?lifecycle=" + encodeURIComponent(lifecycle),
    { signal },
    "required"
  );
}

export function getMyExperience(id: string, signal?: AbortSignal): Promise<HostExperience> {
  return requestJson<HostExperience>(
    "/account/experiences/" + encodeURIComponent(id),
    { signal },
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

export function getMyParticipation(id: string, signal?: AbortSignal): Promise<ParticipationStatusResponse> {
  return requestJson<ParticipationStatusResponse>(
    `/experiences/${encodeURIComponent(id)}/participation`,
    { signal },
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
  page = 1,
  signal?: AbortSignal,
): Promise<MyParticipationsResponse> {
  return requestJson<MyParticipationsResponse>(
    `/account/participations?view=${encodeURIComponent(view)}&page=${page}&limit=12`,
    { signal },
    "required"
  );
}

export function listSavedExperiences(page = 1, signal?: AbortSignal): Promise<SavedExperiencesResponse> {
  return requestJson<SavedExperiencesResponse>(
    `/account/saved-experiences?page=${page}&limit=12`,
    { signal },
    "required"
  );
}

export function listExperienceParticipants(
  id: string,
  status?: ParticipationStatus,
  signal?: AbortSignal,
): Promise<ParticipantsListResponse> {
  const query = status ? `?status=${encodeURIComponent(status)}` : "";
  return requestJson<ParticipantsListResponse>(
    `/experiences/${encodeURIComponent(id)}/participants${query}`,
    { signal },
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

export async function fetchAuthorizedApiBlobUrl(apiPath: string, signal?: AbortSignal): Promise<string> {
  if (!apiPath.startsWith("/") || apiPath.startsWith("//") || apiPath.includes("\\")) throw Error("Image is unavailable.");
  const resolved = apiPath.startsWith("/api/v1") ? apiRootUrl + apiPath : apiBaseUrl + apiPath;
  const response = await apiFetch(resolved, { signal });
  if (!response.ok) {
    const payload = await response.json().catch(() => null);
    notifyAccountAccessLost(payload?.error?.code);
    throw new ApiError("Image is unavailable.", response.status, payload?.error?.code);
  }
  const blob = await response.blob();
  signal?.throwIfAborted();
  return URL.createObjectURL(blob);
}

export async function fetchAuthorizedCoverBlobUrl(id: string, signal?: AbortSignal): Promise<string> {
  return fetchAuthorizedApiBlobUrl(`/account/experiences/${encodeURIComponent(id)}/cover`, signal);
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
          | { success: false; error?: { code?: string; message?: string } };
        if (xhr.status === 401) rejectBearerToken(token, true);
        if (xhr.status >= 200 && xhr.status < 300 && payload.success) {
          notifyMemberAccessChanged(`/experiences/${id}/cover`);
          resolve(payload.data);
          return;
        }
        const message = "error" in payload ? payload.error?.message : undefined;
        if ("error" in payload) notifyAccountAccessLost(payload.error?.code);
        reject(Error(message ?? "Cover upload failed."));
      } catch {
        reject(Error("Cover upload failed."));
      }
    };

    xhr.onerror = () => reject(Error("Network error while uploading cover image."));
    xhr.send(formData);
  });
}
