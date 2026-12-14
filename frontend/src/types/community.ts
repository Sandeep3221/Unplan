import type { LocationOption, PublicPersonSummary } from "@/types/experience";

export type CommunityVisibility = "PUBLIC" | "PRIVATE";
export type CommunityStatus = "ACTIVE" | "ARCHIVED";
export type CommunityRole = "OWNER" | "MODERATOR" | "MEMBER";
export type CommunityMembershipStatus = "PENDING" | "ACTIVE" | "REJECTED" | "LEFT" | "REMOVED";
export type CommunityPostType = "DISCUSSION" | "ANNOUNCEMENT";

export interface CommunityCategoryRef {
  id: string;
  name: string;
  slug: string;
}

export interface CommunitySummary {
  id: string;
  slug: string;
  name: string;
  description: string;
  visibility: CommunityVisibility;
  status: CommunityStatus;
  category: CommunityCategoryRef;
  location: LocationOption;
  activeMemberCount: number;
  avatarUrl: string | null;
  coverUrl: string | null;
  myRole: CommunityRole | null;
  myMembershipStatus: CommunityMembershipStatus | null;
  createdAt: string;
  updatedAt: string;
}

export interface CommunityDetail extends CommunitySummary {
  isPreviewOnly: boolean;
  guidelines: string | null;
  owner: PublicPersonSummary | null;
  canPost: boolean;
  canModerate: boolean;
  canManageSettings: boolean;
  pendingRequestCount?: number;
}

export interface MyCommunityItem extends CommunitySummary {
  pendingRequestCount?: number;
}

export interface CommunityListResponse {
  items: CommunitySummary[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
    hasMore: boolean;
  };
}

export interface CreateCommunityPayload {
  name: string;
  description: string;
  categoryId: string;
  locationId: string;
  visibility: CommunityVisibility;
  guidelines?: string | null;
}

export type UpdateCommunityPayload = Partial<CreateCommunityPayload>;

export interface CommunityMemberItem {
  id: string;
  role: CommunityRole;
  status: CommunityMembershipStatus;
  requestMessage: string | null;
  requestedAt: string;
  joinedAt: string | null;
  user: PublicPersonSummary & { locationName: string | null };
}

export interface CommunityMembersResponse {
  communityId: string;
  activeCount: number;
  pendingCount?: number;
  items: CommunityMemberItem[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
    hasMore: boolean;
  };
}

export interface CommunityPostItem {
  id: string;
  communityId: string;
  content: string;
  type: CommunityPostType;
  isPinned: boolean;
  author: PublicPersonSummary & { role: CommunityRole | null };
  media: {
    id: string;
    mimeType: string;
    fileSize: number;
    url: string;
  } | null;
  likeCount: number;
  commentCount: number;
  likedByMe: boolean;
  canEdit: boolean;
  canDelete: boolean;
  canPin: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CommunityFeedResponse {
  items: CommunityPostItem[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
    hasMore: boolean;
  };
}

export interface CommunityCommentItem {
  id: string;
  postId: string;
  content: string;
  author: PublicPersonSummary;
  canDelete: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CommunityCommentsResponse {
  items: CommunityCommentItem[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
    hasMore: boolean;
  };
}
