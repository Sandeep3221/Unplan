import type { CategoryOption, LocationOption, PublicExperience } from "../../src/types/experience";
import type { ConversationMeta, MessageItem } from "../../src/types/messaging";
import type { Profile } from "../../src/types/profile";

import type { CommunityDetail, CommunityPostItem } from "../../src/types/community";
import type { PublicUserProfile } from "../../src/types/experience";
import type { NotificationItem, NotificationPreferencesResponse } from "../../src/types/notifications";
import type { AdminOverviewResponse, AdminUserDetail, AdminUserItem } from "../../src/types/admin";

export const start = "2027-01-09T06:00:00.000Z";
export const town: LocationOption = { id: "siliguri", name: "Siliguri", district: "Darjeeling", state: "West Bengal", country: "India" };
export const secondTown = { ...town, id: "kurseong", name: "Kurseong and surrounding tea gardens" };
const host = { username: "ananya", displayName: "Ananya Chatterjee Biswas", profileImageUrl: null };
export const categories: CategoryOption[] = [
  ["trekking", "Hiking & Trails"],
  ["biking", "Cycling"],
  ["food", "Food & Coffee"],
  ["music", "Music"],
  ["photography", "Photography"],
  ["sports", "Sports"],
].map(([slug, name], displayOrder) => ({ id: slug, slug, name, description: null, displayOrder }));
export const profile: Profile = {
  username: "mira-das", displayName: "Mira Das Majumdar", email: "mira@example.test",
  role: "MODERATOR", status: "ACTIVE", location: town, onboardingComplete: true,
  interests: [{ interest: { id: "biking", name: "Cycling" } }],
  bio: "Usually looking for a quiet trail or the next coffee stop.", profileImageUrl: null,
};
export const first: PublicExperience = {
  id: "forest-ride", slug: "forest-ride", title: "Sunday cycle ride through the Mahananda forest",
  description: "An easy morning ride along the forest road, with a tea stop on the way back.",
  type: "PLANNED", status: "PUBLISHED", temporalState: "UPCOMING", destination: "Mahananda forest road",
  startsAt: start, endsAt: "2027-01-09T09:00:00.000Z", maxCapacity: 12, confirmedCount: 8,
  remainingSpots: 4, confirmedAvatars: [host], isSaved: false, joiningMethod: "INSTANT", requirements: null,
  category: categories[1], location: town, host, publishedAt: start, createdAt: start, updatedAt: start,
  coverImage: { id: "forest-cover", mimeType: "image/jpeg", fileSize: 1, url: "/images/bike-ride.jpg" },
  community: { id: "club", slug: "foothills-cycling", name: "Foothills Cycling Club", visibility: "PUBLIC", status: "ACTIVE" },
};
export const experiences: PublicExperience[] = [
  first,
  { ...first, id: "coffee", slug: "coffee", title: "Coffee and sketching at the market", category: categories[2], community: null,
    coverImage: { ...first.coverImage!, url: "/images/coffee-meetup.jpg" }, confirmedCount: 6, remainingSpots: 0, isSaved: true },
  { ...first, id: "photo-walk", slug: "photo-walk", title: "Photowalk through the tea gardens", category: categories[4], location: secondTown,
    community: null, coverImage: null, maxCapacity: null, remainingSpots: null, myParticipationStatus: "PENDING" },
];
export const conversation: ConversationMeta = {
  id: "foothills", type: "EXPERIENCE", title: first.title!, subtitle: "Experience chat", avatarUrl: null,
  contextHref: "/experiences/forest-ride", isPrivateContext: false, directRequestStatus: null,
  isRequestRecipient: false, canWrite: true, readOnlyReason: null, lastMessageSeq: 4, myLastReadSeq: 3,
  otherMemberLastReadSeq: null, muted: false, archived: false, otherUser: null,
  lastActivityAt: start, createdAt: start, updatedAt: start,
};
export const messages: MessageItem[] = [
  "Can we meet by the tea stall before heading into the forest?",
  "Yes. Bring a spare tube if you have one.",
  "Here’s the route reference.",
  "https://example.test/routes/mahananda-forest-with-a-very-long-unbroken-reference",
].map((content, index) => ({
  id: `message-${index}`, conversationId: conversation.id, seq: index + 1, clientMutationId: `fixture-${index}`,
  type: index === 2 ? "IMAGE" : "TEXT", content, isDeleted: false,
  sender: index === 1 ? { ...host, username: profile.username, displayName: profile.displayName } : host,
  attachments: index === 2 ? [{ id: "attachment", mimeType: "image/jpeg", fileSize: 1, width: 1000, height: 700, url: "/fixture-media/hero-trail" }] : [],
  replyTo: index === 1 ? { id: "message-0", seq: 1, type: "TEXT", isDeleted: false, content: "Can we meet by the tea stall?", sender: host } : null,
  createdAt: start, editedAt: null, deletedAt: null,
}));

export function collection(items: unknown[]) {
  return { items, pagination: { page: 1, limit: 12, total: items.length, totalPages: 1, hasMore: false } };
}

export const club: CommunityDetail = {
  id: "club", slug: "foothills-cycling", name: "Foothills Cycling Club",
  description: "Weekend rides on the back roads and forest trails around Siliguri.",
  visibility: "PUBLIC", status: "ACTIVE", category: categories[1], location: town,
  activeMemberCount: 22, avatarUrl: null, coverUrl: "/images/bike-ride.jpg",
  myRole: "OWNER", myMembershipStatus: "ACTIVE", createdAt: start, updatedAt: start,
  isPreviewOnly: false, guidelines: "Ride at a pace that keeps the group together.", owner: host,
  canPost: true, canModerate: true, canManageSettings: true, pendingRequestCount: 1,
};
export const post: CommunityPostItem = {
  id: "post-1", communityId: club.id, content: "Sunday ride update. The tea stall is open from 7 am.",
  type: "ANNOUNCEMENT", isPinned: true, author: { ...host, role: "OWNER" }, media: null,
  likeCount: 3, commentCount: 1, likedByMe: false, canEdit: false, canDelete: true, canPin: true,
  createdAt: start, updatedAt: start,
};
export const publicProfile: PublicUserProfile = {
  ...host, username: "ananya", bio: "Cycling the forest roads around Siliguri.", location: town,
  interests: categories.slice(0, 2), hostedExperiences: experiences,
};
export const notices: NotificationItem[] = [
  {
    id: "notice-1", category: "EXPERIENCES", type: "EXPERIENCE_UPDATED",
    title: "Sunday cycle ride through the Mahananda forest has an updated start time",
    body: "Ananya moved the start to 7 am. Check the plan before setting off.",
    readAt: null, targetHref: "/experiences/forest-ride", isResourceAccessible: true, actor: host,
    actorCount: 1, createdAt: start, updatedAt: start,
  },
  {
    id: "notice-2", category: "COMMUNITIES", type: "COMMUNITY_ANNOUNCEMENT",
    title: "Foothills Cycling Club posted an announcement", body: "The tea stall is open from 7 am.",
    readAt: start, targetHref: "/communities/foothills-cycling", isResourceAccessible: true, actor: host,
    actorCount: 1, createdAt: start, updatedAt: start,
  },
];
export const preferences: NotificationPreferencesResponse = {
  pushConfigured: false, vapidPublicKey: null, subscriptions: [],
  categories: [
    { category: "EXPERIENCES", label: "Experiences", description: "Changes to plans you're part of.", essential: false, inAppEnabled: true, pushEnabled: false },
    { category: "ACCOUNT", label: "Account", description: "Important updates about your account.", essential: true, inAppEnabled: true, pushEnabled: false },
  ],
};
export const staffOverview: AdminOverviewResponse = {
  windowDays: 30, registrationsByDay: [], recentModerationActions: [],
  metrics: {
    totalUsers: 121, activeAccountStatusUsers: 119, suspendedUsers: 2, newRegistrations: 11,
    publishedExperiences: 45, upcomingExperiences: 5, confirmedParticipations: 130, activeCommunities: 9,
    activeCommunityMemberships: 66, openReports: 3, inReviewReports: 2, pendingAppeals: 1,
  },
};
export const staffUser: AdminUserItem = {
  ...host, id: "ananya", role: "USER", status: "ACTIVE", onboardingComplete: true, location: town,
  counts: { hostedExperiences: 4, confirmedParticipations: 9, activeCommunities: 2, reportsReceived: 1, activeRestrictions: 0 },
  createdAt: start,
};
export const staffDetail: AdminUserDetail = {
  ...staffUser, location: town, bio: publicProfile.bio, updatedAt: start, restrictions: [], moderationHistory: [],
  counts: { hostedExperiences: 4, participations: 9, ownedCommunities: 1, communityMembers: 2, reportsAgainstUser: 1, appealsSubmitted: 0 },
};
export const draft = {
  ...first, id: "draft-1", slug: "draft-ride", title: "Tea garden ride with the Foothills group", coverImage: null,
  status: "DRAFT", temporalState: "DRAFT", meetingPoint: null, latitude: null, longitude: null,
};
export const direct: ConversationMeta = {
  ...conversation, id: "direct-ananya", type: "DIRECT", title: host.displayName, subtitle: null, contextHref: null,
  directRequestStatus: "ACCEPTED", otherUser: { ...host, id: "ananya" }, otherMemberLastReadSeq: 4,
};
export const clubChat: ConversationMeta = {
  ...conversation, id: "club-chat", type: "COMMUNITY", title: club.name, contextHref: "/communities/foothills-cycling",
};
export const incoming: ConversationMeta = {
  ...direct, id: "request-1", title: "Riya Basu", directRequestStatus: "PENDING", isRequestRecipient: true, canWrite: false,
};
