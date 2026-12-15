import type { PlatformRole } from "@/types/profile";
import type {
  AppealStatus,
  ReportReason,
  ReportStatus,
  ReportTargetType,
  RestrictionType,
} from "@/types/safety";

export type ReportPriority = "LOW" | "MEDIUM" | "HIGH" | "URGENT";

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  hasMore: boolean;
}

export interface StaffPersonRef {
  id: string;
  username: string | null;
  displayName: string | null;
  role?: PlatformRole;
  status?: "ACTIVE" | "SUSPENDED";
}

export interface AdminOverviewResponse {
  windowDays: number;
  metrics: {
    totalUsers: number;
    activeAccountStatusUsers: number;
    suspendedUsers: number;
    newRegistrations: number;
    publishedExperiences: number;
    upcomingExperiences: number;
    confirmedParticipations: number;
    activeCommunities: number;
    activeCommunityMemberships: number;
    openReports: number;
    inReviewReports: number;
    pendingAppeals: number;
  };
  registrationsByDay: Array<{ date: string; count: number }>;
  recentModerationActions: Array<{
    id: string;
    actionType: string;
    targetType: ReportTargetType;
    targetRef: string;
    reason: string;
    actor: StaffPersonRef;
    targetUser: StaffPersonRef | null;
    createdAt: string;
  }>;
}

export interface AdminUserItem {
  id: string;
  username: string | null;
  displayName: string | null;
  profileImageUrl: string | null;
  role: PlatformRole;
  status: "ACTIVE" | "SUSPENDED";
  onboardingComplete: boolean;
  location: { id: string; name: string; district: string } | null;
  counts: {
    hostedExperiences: number;
    confirmedParticipations: number;
    activeCommunities: number;
    reportsReceived: number;
    activeRestrictions: number;
  };
  createdAt: string;
}

export interface AdminUserDetail {
  id: string;
  username: string | null;
  displayName: string | null;
  bio: string | null;
  profileImageUrl: string | null;
  role: PlatformRole;
  status: "ACTIVE" | "SUSPENDED";
  onboardingComplete: boolean;
  location: { id: string; name: string; district: string; state: string } | null;
  counts: {
    hostedExperiences: number;
    participations: number;
    ownedCommunities: number;
    communityMembers: number;
    reportsAgainstUser: number;
    appealsSubmitted: number;
  };
  restrictions: Array<{
    id: string;
    type: RestrictionType;
    reason: string;
    effectiveAt: string;
    expiresAt: string | null;
    revokedAt: string | null;
    revocationReason: string | null;
    isActive: boolean;
    issuedBy: StaffPersonRef;
    revokedBy: StaffPersonRef | null;
  }>;
  moderationHistory: Array<{
    id: string;
    actionType: string;
    targetType: ReportTargetType;
    targetRef: string;
    reason: string;
    internalNote: string | null;
    restrictionExpiresAt: string | null;
    actor: StaffPersonRef;
    createdAt: string;
  }>;
  createdAt: string;
  updatedAt: string;
}

export interface AdminReportListItem {
  id: string;
  targetType: ReportTargetType;
  targetRef: string;
  reason: ReportReason;
  status: ReportStatus;
  priority: ReportPriority;
  reporter: StaffPersonRef;
  targetUser: StaffPersonRef | null;
  assignedModerator: StaffPersonRef | null;
  targetExperience: { id: string; slug: string; title: string | null; moderationStatus: string } | null;
  targetCommunity: { id: string; slug: string; name: string; moderationStatus: string } | null;
  createdAt: string;
  updatedAt: string;
  resolvedAt: string | null;
}

export interface AdminReportDetail extends Omit<AdminReportListItem, "targetExperience" | "targetCommunity"> {
  explanation: string | null;
  internalNotes: string | null;
  resolutionNote: string | null;
  evidenceSnapshot: Record<string, unknown> | null;
  evidenceExpired: boolean;
  evidenceExpiresAt: string | null;
  resolvedBy: StaffPersonRef | null;
  targetExperience: {
    id: string;
    slug: string;
    title: string | null;
    status: string;
    moderationStatus: string;
  } | null;
  targetCommunity: {
    id: string;
    slug: string;
    name: string;
    status: string;
    moderationStatus: string;
  } | null;
  targetPost: { id: string; communityId: string; moderationStatus: string } | null;
  targetComment: { id: string; postId: string; moderationStatus: string } | null;
  targetMessage: {
    id: string;
    conversationId: string;
    seq: number;
    isDeleted: boolean;
    isModerated: boolean;
  } | null;
  moderationActions: Array<{
    id: string;
    actionType: string;
    reason: string;
    internalNote: string | null;
    restrictionExpiresAt: string | null;
    actor: StaffPersonRef;
    createdAt: string;
  }>;
}

export interface AdminExperienceItem {
  id: string;
  slug: string;
  title: string | null;
  type: string;
  status: string;
  moderationStatus: "VISIBLE" | "HIDDEN";
  moderatedAt: string | null;
  moderationReason: string | null;
  startsAt: string | null;
  category: { id: string; name: string } | null;
  location: { id: string; name: string } | null;
  host: StaffPersonRef;
  _count: { participants: number; reports: number };
  createdAt: string;
}

export interface AdminCommunityItem {
  id: string;
  slug: string;
  name: string;
  visibility: string;
  status: string;
  moderationStatus: "VISIBLE" | "HIDDEN";
  moderatedAt: string | null;
  moderationReason: string | null;
  category: { id: string; name: string } | null;
  location: { id: string; name: string } | null;
  owner: StaffPersonRef;
  _count: { members: number; reports: number };
  createdAt: string;
}

export interface AdminModerationActionItem {
  id: string;
  actionType: string;
  targetType: ReportTargetType;
  targetRef: string;
  reason: string;
  internalNote: string | null;
  restrictionExpiresAt: string | null;
  reportId: string | null;
  actor: StaffPersonRef;
  targetUser: StaffPersonRef | null;
  createdAt: string;
}

export interface AdminAppealItem {
  id: string;
  status: AppealStatus;
  explanation: string;
  additionalInfo: string | null;
  resolutionNote: string | null;
  appellant: StaffPersonRef;
  moderationAction: {
    id: string;
    actorId: string;
    actionType: string;
    targetType: ReportTargetType;
    targetRef: string;
    reason: string;
    createdAt: string;
    actor: StaffPersonRef;
  };
  restriction: {
    id: string;
    type: RestrictionType;
    expiresAt: string | null;
    revokedAt: string | null;
  } | null;
  resolvedBy: StaffPersonRef | null;
  createdAt: string;
  resolvedAt: string | null;
}

export interface AdminAuditLogItem {
  id: string;
  action: string;
  targetType: string;
  targetRef: string;
  metadata: Record<string, unknown> | null;
  requestId: string | null;
  actor: StaffPersonRef;
  createdAt: string;
}

export interface AdminCategoryItem {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  isActive: boolean;
  displayOrder: number;
  _count: { experiences: number; communities: number };
}

export interface AdminLocationItem {
  id: string;
  name: string;
  district: string;
  state: string;
  country: string;
  latitude: number | null;
  longitude: number | null;
  isActive: boolean;
  _count: { users: number; experiences: number; communities: number };
}
