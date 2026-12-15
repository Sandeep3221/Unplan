export type ExperienceType = "SPONTANEOUS" | "PLANNED" | "ORGANIZED";
export type ExperienceStatus = "DRAFT" | "PUBLISHED" | "CANCELLED";
export type TemporalState = "DRAFT" | "UPCOMING" | "ONGOING" | "COMPLETED" | "CANCELLED";
export type JoiningMethod = "INSTANT" | "APPROVAL_REQUIRED";
export type HostLifecycleFilter = "all" | "draft" | "upcoming" | "ongoing" | "past" | "cancelled";
export type ParticipationStatus = "PENDING" | "CONFIRMED" | "REJECTED" | "WITHDRAWN" | "REMOVED";

export interface CategoryOption {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  displayOrder: number;
}

export interface LocationOption {
  id: string;
  name: string;
  district: string;
  state: string;
  country: string;
}

export interface PublicPersonSummary {
  username: string | null;
  displayName: string | null;
  profileImageUrl: string | null;
}

export interface PublicExperience {
  id: string;
  slug: string;
  title: string | null;
  description: string | null;
  type: ExperienceType;
  status: ExperienceStatus;
  temporalState: TemporalState;
  destination: string | null;
  startsAt: string | null;
  endsAt: string | null;
  maxCapacity: number | null;
  confirmedCount?: number;
  remainingSpots?: number | null;
  confirmedAvatars?: PublicPersonSummary[];
  isSaved?: boolean;
  myParticipationStatus?: ParticipationStatus | null;
  isHost?: boolean;
  joiningMethod: JoiningMethod;
  requirements: string | null;
  category: { id: string; name: string; slug: string } | null;
  location: LocationOption | null;
  community?: {
    id: string;
    slug: string;
    name: string;
    visibility: "PUBLIC" | "PRIVATE";
    status: "ACTIVE" | "ARCHIVED";
  } | null;
  host: PublicPersonSummary;
  coverImage: {
    id: string;
    mimeType: string;
    fileSize: number;
    url: string;
  } | null;
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface HostExperience extends PublicExperience {
  meetingPoint: string | null;
  latitude: number | null;
  longitude: number | null;
}

export interface ExperienceListResponse {
  items: PublicExperience[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
    hasMore: boolean;
  };
}

export interface ExperiencePayload {
  title?: string | null;
  description?: string | null;
  categoryId?: string | null;
  locationId?: string | null;
  communityId?: string | null;
  type?: ExperienceType;
  meetingPoint?: string | null;
  destination?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  startsAt?: string | null;
  endsAt?: string | null;
  maxCapacity?: number | null;
  joiningMethod?: JoiningMethod;
  requirements?: string | null;
}

export interface ParticipationRecord {
  id: string;
  experienceId: string;
  status: ParticipationStatus;
  message: string | null;
  requestedAt: string;
  confirmedAt: string | null;
  decidedAt: string | null;
}

export interface PrivateMeetingDetails {
  meetingPoint: string | null;
  latitude: number | null;
  longitude: number | null;
}

export interface ParticipationStatusResponse {
  isHost: boolean;
  isSaved: boolean;
  participation: ParticipationRecord | null;
  confirmedCount: number;
  maxCapacity: number | null;
  remainingSpots: number | null;
  privateDetails: PrivateMeetingDetails | null;
}

export interface ExperienceParticipantItem extends ParticipationRecord {
  user: PublicPersonSummary & { locationName: string | null };
}

export interface ParticipantsListResponse {
  experienceId: string;
  maxCapacity: number | null;
  confirmedCount: number;
  pendingCount: number;
  remainingSpots: number | null;
  items: ExperienceParticipantItem[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
    hasMore: boolean;
  };
}

export interface MyParticipationItem {
  participation: ParticipationRecord;
  experience: PublicExperience;
  privateDetails: PrivateMeetingDetails | null;
}

export interface MyParticipationsResponse {
  items: MyParticipationItem[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
    hasMore: boolean;
  };
}

export interface SavedExperienceItem {
  savedAt: string;
  experience: PublicExperience;
}

export interface SavedExperiencesResponse {
  items: SavedExperienceItem[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
    hasMore: boolean;
  };
}

export interface PublicUserCommunityItem {
  id: string;
  slug: string;
  name: string;
  role: "OWNER" | "MODERATOR" | "MEMBER";
  visibility: "PUBLIC" | "PRIVATE";
  category: { id: string; name: string; slug: string };
  location: LocationOption;
  activeMemberCount: number;
  avatarUrl: string | null;
  coverUrl: string | null;
}

export interface PublicUserProfile {
  id?: string;
  username: string;
  displayName: string | null;
  profileImageUrl: string | null;
  bio: string | null;
  location: LocationOption | null;
  interests: { id: string; name: string; slug: string }[];
  hostedExperiences: PublicExperience[];
  publicCommunities?: PublicUserCommunityItem[];
  isSelf?: boolean;
  isBlockedByMe?: boolean;
  hasBlockedMe?: boolean;
}
