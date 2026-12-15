import { apiBaseUrl } from "@/lib/api";
import { apiFetch, notifyAccountAccessLost } from "@/lib/api-client";
import { requestJson } from "@/services/experiences";
import type {
  CommunityCommentsResponse,
  CommunityCommentItem,
  CommunityDetail,
  CommunityFeedResponse,
  CommunityListResponse,
  CommunityMembersResponse,
  CommunityMembershipStatus,
  CommunityPostItem,
  CommunityPostType,
  CommunityVisibility,
  CreateCommunityPayload,
  MyCommunityItem,
  UpdateCommunityPayload,
} from "@/types/community";

export interface CommunityBrowseFilters {
  locationId?: string;
  category?: string;
  visibility?: CommunityVisibility | "";
  q?: string;
  sort?: "members" | "newest";
  page?: number;
  limit?: number;
}

export function listCommunities(
  filters: CommunityBrowseFilters = {},
  includeAuth = false,
  signal?: AbortSignal,
): Promise<CommunityListResponse> {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) {
    if (value !== undefined && value !== null && value !== "") {
      params.set(key, String(value));
    }
  }
  const query = params.toString();
  return requestJson<CommunityListResponse>(
    "/communities" + (query ? `?${query}` : ""),
    { signal },
    includeAuth ? "optional" : "none"
  );
}

export function listMyCommunities(
  filter: "all" | "owned" | "moderating" | "joined" | "pending" = "all", signal?: AbortSignal
): Promise<MyCommunityItem[]> {
  return requestJson<MyCommunityItem[]>(
    `/account/communities?filter=${encodeURIComponent(filter)}`,
    { signal },
    "required"
  );
}

export function getCommunityBySlug(slug: string, includeAuth = false, signal?: AbortSignal): Promise<CommunityDetail> {
  return requestJson<CommunityDetail>(
    `/communities/${encodeURIComponent(slug)}`,
    { signal },
    includeAuth ? "optional" : "none"
  );
}

export function createCommunity(payload: CreateCommunityPayload): Promise<CommunityDetail> {
  return requestJson<CommunityDetail>(
    "/communities",
    { method: "POST", body: JSON.stringify(payload) },
    "required"
  );
}

export function updateCommunity(
  id: string,
  payload: UpdateCommunityPayload
): Promise<CommunityDetail> {
  return requestJson<CommunityDetail>(
    `/communities/${encodeURIComponent(id)}`,
    { method: "PATCH", body: JSON.stringify(payload) },
    "required"
  );
}

export function archiveCommunity(id: string): Promise<CommunityDetail> {
  return requestJson<CommunityDetail>(
    `/communities/${encodeURIComponent(id)}/archive`,
    { method: "POST" },
    "required"
  );
}

export async function uploadCommunityImage(
  id: string,
  kind: "avatar" | "cover",
  file: File
): Promise<CommunityDetail> {
  const formData = new FormData();
  formData.append("image", file);

  const response = await apiFetch(
    `${apiBaseUrl}/communities/${encodeURIComponent(id)}/${kind}`,
    {
      method: "PUT",
      body: formData,
    }
  );
  const payload = (await response.json().catch(() => null)) as
    | { success: true; data: CommunityDetail }
    | { success: false; error?: { code?: string; message?: string } }
    | null;
  if (!response.ok || !payload || !payload.success) {
    if (payload && "error" in payload) notifyAccountAccessLost(payload.error?.code);
    const message = payload && "error" in payload ? payload.error?.message : undefined;
    throw Error(message ?? `Failed to upload community ${kind}.`);
  }
  return payload.data;
}

export function removeCommunityImage(
  id: string,
  kind: "avatar" | "cover"
): Promise<CommunityDetail> {
  return requestJson<CommunityDetail>(
    `/communities/${encodeURIComponent(id)}/${kind}`,
    { method: "DELETE" },
    "required"
  );
}

export function joinCommunity(
  id: string,
  message?: string | null
): Promise<{
  membership: { id: string; role: string; status: CommunityMembershipStatus };
  community: CommunityDetail;
}> {
  return requestJson(
    `/communities/${encodeURIComponent(id)}/join`,
    { method: "POST", body: JSON.stringify({ ...(message ? { message } : {}) }) },
    "required"
  );
}

export function leaveCommunity(id: string): Promise<{ id: string; status: string }> {
  return requestJson(
    `/communities/${encodeURIComponent(id)}/leave`,
    { method: "POST" },
    "required"
  );
}

export function listCommunityMembers(
  id: string,
  status: CommunityMembershipStatus = "ACTIVE",
  page = 1,
  signal?: AbortSignal,
): Promise<CommunityMembersResponse> {
  return requestJson<CommunityMembersResponse>(
    `/communities/${encodeURIComponent(id)}/members?status=${encodeURIComponent(status)}&page=${page}&limit=24`,
    { signal },
    "optional"
  );
}

export function approveCommunityMember(id: string, memberId: string) {
  return requestJson(
    `/communities/${encodeURIComponent(id)}/members/${encodeURIComponent(memberId)}/approve`,
    { method: "POST" },
    "required"
  );
}

export function rejectCommunityMember(id: string, memberId: string) {
  return requestJson(
    `/communities/${encodeURIComponent(id)}/members/${encodeURIComponent(memberId)}/reject`,
    { method: "POST" },
    "required"
  );
}

export function removeCommunityMember(id: string, memberId: string) {
  return requestJson(
    `/communities/${encodeURIComponent(id)}/members/${encodeURIComponent(memberId)}/remove`,
    { method: "POST" },
    "required"
  );
}

export function updateCommunityMemberRole(
  id: string,
  memberId: string,
  role: "MODERATOR" | "MEMBER"
) {
  return requestJson(
    `/communities/${encodeURIComponent(id)}/members/${encodeURIComponent(memberId)}/role`,
    { method: "PATCH", body: JSON.stringify({ role }) },
    "required"
  );
}

export function listCommunityPosts(
  id: string,
  page = 1,
  includeAuth = false,
  signal?: AbortSignal,
): Promise<CommunityFeedResponse> {
  return requestJson<CommunityFeedResponse>(
    `/communities/${encodeURIComponent(id)}/posts?page=${page}&limit=15`,
    { signal },
    includeAuth ? "optional" : "none"
  );
}

export function createCommunityPost(
  id: string,
  payload: { content: string; type?: CommunityPostType; isPinned?: boolean }
): Promise<CommunityPostItem> {
  return requestJson<CommunityPostItem>(
    `/communities/${encodeURIComponent(id)}/posts`,
    { method: "POST", body: JSON.stringify(payload) },
    "required"
  );
}

export function updateCommunityPost(
  id: string,
  postId: string,
  payload: { content?: string; type?: CommunityPostType; isPinned?: boolean }
): Promise<CommunityPostItem> {
  return requestJson<CommunityPostItem>(
    `/communities/${encodeURIComponent(id)}/posts/${encodeURIComponent(postId)}`,
    { method: "PATCH", body: JSON.stringify(payload) },
    "required"
  );
}

export function deleteCommunityPost(
  id: string,
  postId: string
): Promise<{ deleted: boolean; id: string }> {
  return requestJson(
    `/communities/${encodeURIComponent(id)}/posts/${encodeURIComponent(postId)}`,
    { method: "DELETE" },
    "required"
  );
}

export async function uploadPostMedia(
  id: string,
  postId: string,
  file: File
): Promise<CommunityPostItem> {
  const formData = new FormData();
  formData.append("image", file);

  const response = await apiFetch(
    `${apiBaseUrl}/communities/${encodeURIComponent(id)}/posts/${encodeURIComponent(postId)}/media`,
    {
      method: "PUT",
      body: formData,
    }
  );
  const payload = (await response.json().catch(() => null)) as
    | { success: true; data: CommunityPostItem }
    | { success: false; error?: { code?: string; message?: string } }
    | null;
  if (!response.ok || !payload || !payload.success) {
    if (payload && "error" in payload) notifyAccountAccessLost(payload.error?.code);
    const message = payload && "error" in payload ? payload.error?.message : undefined;
    throw Error(message ?? "Failed to upload post photo.");
  }
  return payload.data;
}

export function likeCommunityPost(
  id: string,
  postId: string
): Promise<{ postId: string; likedByMe: boolean; likeCount: number }> {
  return requestJson(
    `/communities/${encodeURIComponent(id)}/posts/${encodeURIComponent(postId)}/like`,
    { method: "POST" },
    "required"
  );
}

export function unlikeCommunityPost(
  id: string,
  postId: string
): Promise<{ postId: string; likedByMe: boolean; likeCount: number }> {
  return requestJson(
    `/communities/${encodeURIComponent(id)}/posts/${encodeURIComponent(postId)}/like`,
    { method: "DELETE" },
    "required"
  );
}

export function listPostComments(
  id: string,
  postId: string,
  page = 1,
  includeAuth = false
): Promise<CommunityCommentsResponse> {
  return requestJson<CommunityCommentsResponse>(
    `/communities/${encodeURIComponent(id)}/posts/${encodeURIComponent(postId)}/comments?page=${page}&limit=20`,
    {},
    includeAuth ? "optional" : "none"
  );
}

export function createPostComment(
  id: string,
  postId: string,
  content: string
): Promise<CommunityCommentItem> {
  return requestJson<CommunityCommentItem>(
    `/communities/${encodeURIComponent(id)}/posts/${encodeURIComponent(postId)}/comments`,
    { method: "POST", body: JSON.stringify({ content }) },
    "required"
  );
}

export function deletePostComment(
  id: string,
  postId: string,
  commentId: string
): Promise<{ deleted: boolean; id: string }> {
  return requestJson(
    `/communities/${encodeURIComponent(id)}/posts/${encodeURIComponent(postId)}/comments/${encodeURIComponent(commentId)}`,
    { method: "DELETE" },
    "required"
  );
}
