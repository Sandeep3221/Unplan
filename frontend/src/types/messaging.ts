import type { PublicPersonSummary } from "@/types/experience";

export type ConversationType = "DIRECT" | "EXPERIENCE" | "COMMUNITY";
export type DirectRequestStatus = "PENDING" | "ACCEPTED" | "DECLINED";
export type MessageType = "TEXT" | "IMAGE";
export type ConversationFilter =
  | "all"
  | "direct"
  | "experiences"
  | "communities"
  | "requests"
  | "archived";

export interface ConversationMeta {
  id: string;
  type: ConversationType;
  title: string;
  subtitle: string | null;
  avatarUrl: string | null;
  contextHref: string | null;
  isPrivateContext: boolean;
  directRequestStatus: DirectRequestStatus | null;
  isRequestRecipient: boolean;
  canWrite: boolean;
  readOnlyReason: string | null;
  lastMessageSeq: number;
  myLastReadSeq: number;
  otherMemberLastReadSeq: number | null;
  muted: boolean;
  archived: boolean;
  otherUser: (PublicPersonSummary & { id: string }) | null;
  lastActivityAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface LatestMessagePreview {
  id: string;
  seq: number;
  type: MessageType;
  content: string | null;
  isDeleted: boolean;
  senderUsername: string | null;
  senderDisplayName: string | null;
  createdAt: string;
}

export interface InboxConversationItem extends ConversationMeta {
  unreadCount: number;
  latestMessage: LatestMessagePreview | null;
}

export interface InboxResponse {
  items: InboxConversationItem[];
  pendingRequestCount: number;
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
    hasMore: boolean;
  };
}

export interface UnreadCountResponse {
  unreadConversations: number;
  unreadMessages: number;
  pendingRequests: number;
}

export interface MessageAttachmentItem {
  id: string;
  mimeType: string;
  fileSize: number;
  width: number | null;
  height: number | null;
  url: string;
}

export interface MessageReplyPreview {
  id: string;
  seq: number;
  type: MessageType;
  isDeleted: boolean;
  content: string | null;
  sender: {
    username: string | null;
    displayName: string | null;
  };
}

export interface MessageItem {
  id: string;
  conversationId: string;
  seq: number;
  clientMutationId: string;
  type: MessageType;
  content: string | null;
  sender: PublicPersonSummary;
  isDeleted: boolean;
  isModerated?: boolean;
  attachments: MessageAttachmentItem[];
  replyTo: MessageReplyPreview | null;
  createdAt: string;
  editedAt: string | null;
  deletedAt: string | null;
  // Client-side optimistic tracking
  optimisticStatus?: "sending" | "failed";
  localAttachmentPreviews?: string[];
}

export interface MessagesPageResponse {
  conversation: ConversationMeta;
  items: MessageItem[];
  hasMoreOlder: boolean;
  latestSeq: number;
  hasMoreChanges?: boolean;
}

export interface StagedAttachmentResult {
  id: string;
  mimeType: string;
  fileSize: number;
  width: number | null;
  height: number | null;
  expiresAt: string | null;
}

export interface RealtimeDescriptor<Row> {
  enabled: boolean;
  url: string | null;
  sealedQuery: {
    readonly capability: string;
    readonly queryFingerprint: string;
    readonly expiresAt: number;
    readonly __row?: string & { readonly __type: Row };
  } | null;
}

export interface BlockedUserItem {
  blockedAt: string;
  user: PublicPersonSummary & { id: string };
}
