export type ReportTargetType =
  | "USER"
  | "EXPERIENCE"
  | "COMMUNITY"
  | "COMMUNITY_POST"
  | "COMMUNITY_COMMENT"
  | "MESSAGE";

export type ReportReason =
  | "HARASSMENT"
  | "SPAM"
  | "FRAUD"
  | "UNSAFE_BEHAVIOR"
  | "INAPPROPRIATE_CONTENT"
  | "IMPERSONATION"
  | "PRIVACY_VIOLATION"
  | "OTHER";

export type ReportStatus = "OPEN" | "IN_REVIEW" | "RESOLVED" | "DISMISSED";

export type RestrictionType =
  | "FULL_SUSPENSION"
  | "MESSAGING_RESTRICTION"
  | "HOSTING_RESTRICTION"
  | "COMMUNITY_RESTRICTION";

export type AppealStatus =
  | "OPEN"
  | "IN_REVIEW"
  | "APPROVED"
  | "REJECTED"
  | "INFO_REQUESTED";

export interface MyReportItem {
  id: string;
  targetType: ReportTargetType;
  targetRef: string;
  reason: ReportReason;
  status: ReportStatus;
  resolutionNote: string | null;
  createdAt: string;
  resolvedAt: string | null;
}

export interface MyReportsPageResponse {
  items: MyReportItem[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
    hasMore: boolean;
  };
}

export interface AccountRestrictionItem {
  id: string;
  type: RestrictionType;
  reason: string;
  moderationActionId: string;
  effectiveAt: string;
  expiresAt: string | null;
  revokedAt: string | null;
  revocationReason: string | null;
}

export interface AppealableDecisionItem {
  id: string;
  targetType: ReportTargetType;
  targetRef: string;
  actionType: string;
  reason: string;
  restrictionExpiresAt: string | null;
  createdAt: string;
  canAppeal: boolean;
  openAppealId: string | null;
  latestAppealStatus: AppealStatus | null;
}

export interface AccountRestrictionsResponse {
  accountStatus: "ACTIVE" | "SUSPENDED";
  activeRestrictions: Array<{
    id: string;
    type: RestrictionType;
    reason: string;
    effectiveAt: string;
    expiresAt: string | null;
  }>;
  restrictionHistory: AccountRestrictionItem[];
  appealableDecisions: AppealableDecisionItem[];
}

export interface ModerationAppealItem {
  id: string;
  moderationActionId: string;
  restrictionId: string | null;
  explanation: string;
  additionalInfo: string | null;
  status: AppealStatus;
  resolutionNote: string | null;
  moderationAction: {
    id: string;
    targetType: ReportTargetType;
    actionType: string;
    reason: string;
    createdAt: string;
  };
  restriction: {
    id: string;
    type: RestrictionType;
    expiresAt: string | null;
    revokedAt: string | null;
  } | null;
  createdAt: string;
  resolvedAt: string | null;
}
