import type { PublicPersonSummary } from "@/types/experience";

export type NotificationCategory =
  | "EXPERIENCES"
  | "PARTICIPATION"
  | "COMMUNITIES"
  | "SOCIAL"
  | "MESSAGING"
  | "REMINDERS"
  | "ACCOUNT";

export type NotificationType =
  | "EXPERIENCE_CANCELLED"
  | "EXPERIENCE_UPDATED"
  | "EXPERIENCE_REMINDER_24H"
  | "EXPERIENCE_REMINDER_1H"
  | "PARTICIPATION_REQUESTED"
  | "PARTICIPATION_APPROVED"
  | "PARTICIPATION_REJECTED"
  | "PARTICIPATION_REMOVED"
  | "PARTICIPATION_WITHDRAWN"
  | "COMMUNITY_JOIN_REQUESTED"
  | "COMMUNITY_JOIN_APPROVED"
  | "COMMUNITY_JOIN_REJECTED"
  | "COMMUNITY_MEMBER_REMOVED"
  | "COMMUNITY_ROLE_CHANGED"
  | "COMMUNITY_ANNOUNCEMENT"
  | "COMMUNITY_ARCHIVED"
  | "POST_LIKED"
  | "POST_COMMENTED"
  | "DIRECT_MESSAGE_REQUESTED"
  | "DIRECT_MESSAGE_ACCEPTED"
  | "NEW_DIRECT_MESSAGE"
  | "NEW_EXPERIENCE_MESSAGE"
  | "NEW_COMMUNITY_MESSAGE"
  | "ACCOUNT_ESSENTIAL_NOTICE";

export interface NotificationItem {
  id: string;
  category: NotificationCategory;
  type: NotificationType;
  title: string;
  body: string;
  targetHref: string | null;
  isResourceAccessible: boolean;
  actor: PublicPersonSummary | null;
  actorCount: number;
  readAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface NotificationsPageResponse {
  items: NotificationItem[];
  nextCursor: string | null;
  hasMore: boolean;
}

export interface UnreadNotificationsResponse {
  unreadCount: number;
}

export interface NotificationPreferenceItem {
  category: NotificationCategory;
  label: string;
  description: string;
  essential: boolean;
  inAppEnabled: boolean;
  pushEnabled: boolean;
}

export interface PushSubscriptionItem {
  id: string;
  deviceLabel: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface NotificationPreferencesResponse {
  pushConfigured: boolean;
  vapidPublicKey: string | null;
  categories: NotificationPreferenceItem[];
  subscriptions: PushSubscriptionItem[];
}
