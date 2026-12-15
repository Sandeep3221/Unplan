import { apiBaseUrl } from "@/lib/api";
import { getBearerToken, requestJson } from "@/services/experiences";
import type {
  BlockedUserItem,
  ConversationFilter,
  ConversationMeta,
  InboxResponse,
  MessageItem,
  MessagesPageResponse,
  RealtimeDescriptor,
  StagedAttachmentResult,
  UnreadCountResponse,
} from "@/types/messaging";

export class MessagingApiError extends Error {
  status: number;
  code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function messagingRequest<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const token = await getBearerToken();
  const headers: Record<string, string> = {
    Authorization: "Bearer " + token,
    ...(options.headers as Record<string, string> | undefined),
  };
  if (options.body && !(options.body instanceof FormData)) {
    headers["Content-Type"] = "application/json";
  }

  const response = await fetch(apiBaseUrl + path, {
    ...options,
    cache: "no-store",
    credentials: "omit",
    redirect: "error",
    headers,
  });

  const payload = (await response.json().catch(() => null)) as
    | { success: true; data: T }
    | { success: false; error?: { code?: string; message?: string } }
    | null;

  if (!response.ok || !payload || !payload.success) {
    const message = payload && "error" in payload ? payload.error?.message : undefined;
    const code = payload && "error" in payload ? payload.error?.code : undefined;
    throw new MessagingApiError(
      message ?? "Request failed. Please try again.",
      response.status,
      code
    );
  }
  return payload.data;
}

export function listConversations(
  filter: ConversationFilter = "all",
  q = "",
  page = 1
): Promise<InboxResponse> {
  const params = new URLSearchParams();
  params.set("filter", filter);
  if (q.trim()) params.set("q", q.trim());
  params.set("page", String(page));
  params.set("limit", "25");
  return messagingRequest<InboxResponse>(`/account/conversations?${params.toString()}`);
}

export function getUnreadCount(): Promise<UnreadCountResponse> {
  return messagingRequest<UnreadCountResponse>("/account/conversations/unread-count");
}

export function createDirectConversation(payload: {
  recipientUsername?: string;
  recipientId?: string;
  initialMessage?: string | null;
  clientMutationId?: string;
}): Promise<ConversationMeta> {
  return messagingRequest<ConversationMeta>("/conversations/direct", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function openExperienceConversation(experienceId: string): Promise<ConversationMeta> {
  return messagingRequest<ConversationMeta>(
    `/experiences/${encodeURIComponent(experienceId)}/conversation`,
    { method: "POST" }
  );
}

export function openCommunityConversation(communityId: string): Promise<ConversationMeta> {
  return messagingRequest<ConversationMeta>(
    `/communities/${encodeURIComponent(communityId)}/conversation`,
    { method: "POST" }
  );
}

export function getConversation(id: string): Promise<ConversationMeta> {
  return messagingRequest<ConversationMeta>(`/conversations/${encodeURIComponent(id)}`);
}

export function acceptDirectRequest(id: string): Promise<ConversationMeta> {
  return messagingRequest<ConversationMeta>(`/conversations/${encodeURIComponent(id)}/accept`, {
    method: "POST",
  });
}

export function declineDirectRequest(id: string): Promise<ConversationMeta> {
  return messagingRequest<ConversationMeta>(`/conversations/${encodeURIComponent(id)}/decline`, {
    method: "POST",
  });
}

export function listMessages(
  id: string,
  params: { beforeSeq?: number; afterSeq?: number; limit?: number } = {}
): Promise<MessagesPageResponse> {
  const query = new URLSearchParams();
  if (params.beforeSeq !== undefined) query.set("beforeSeq", String(params.beforeSeq));
  if (params.afterSeq !== undefined) query.set("afterSeq", String(params.afterSeq));
  query.set("limit", String(params.limit ?? 30));
  return messagingRequest<MessagesPageResponse>(
    `/conversations/${encodeURIComponent(id)}/messages?${query.toString()}`
  );
}

export function sendMessage(
  id: string,
  payload: {
    content?: string | null;
    replyToMessageId?: string | null;
    attachmentIds?: string[];
    clientMutationId: string;
  }
): Promise<MessageItem> {
  return messagingRequest<MessageItem>(`/conversations/${encodeURIComponent(id)}/messages`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function editMessage(
  id: string,
  messageId: string,
  content: string
): Promise<MessageItem> {
  return messagingRequest<MessageItem>(
    `/conversations/${encodeURIComponent(id)}/messages/${encodeURIComponent(messageId)}`,
    { method: "PATCH", body: JSON.stringify({ content }) }
  );
}

export function deleteMessage(id: string, messageId: string): Promise<MessageItem> {
  return messagingRequest<MessageItem>(
    `/conversations/${encodeURIComponent(id)}/messages/${encodeURIComponent(messageId)}`,
    { method: "DELETE" }
  );
}

export async function uploadMessageAttachment(
  id: string,
  file: File
): Promise<StagedAttachmentResult> {
  const token = await getBearerToken();
  const formData = new FormData();
  formData.append("image", file);

  const response = await fetch(
    `${apiBaseUrl}/conversations/${encodeURIComponent(id)}/attachments`,
    {
      method: "POST",
      cache: "no-store",
      credentials: "omit",
      headers: { Authorization: "Bearer " + token },
      body: formData,
    }
  );
  const payload = (await response.json().catch(() => null)) as
    | { success: true; data: StagedAttachmentResult }
    | { success: false; error?: { message?: string } }
    | null;
  if (!response.ok || !payload || !payload.success) {
    const message = payload && "error" in payload ? payload.error?.message : undefined;
    throw new MessagingApiError(message ?? "Attachment upload failed.", response.status);
  }
  return payload.data;
}

export function markConversationRead(
  id: string,
  lastReadSeq: number
): Promise<{ conversationId: string; lastReadSeq: number; lastMessageSeq: number }> {
  return messagingRequest(`/conversations/${encodeURIComponent(id)}/read`, {
    method: "POST",
    body: JSON.stringify({ lastReadSeq }),
  });
}

export function updateConversationPreferences(
  id: string,
  prefs: { muted?: boolean; archived?: boolean }
): Promise<{ conversationId: string; muted: boolean; archived: boolean }> {
  return messagingRequest(`/conversations/${encodeURIComponent(id)}/preferences`, {
    method: "PATCH",
    body: JSON.stringify(prefs),
  });
}

export function getConversationRealtime(
  id: string
): Promise<RealtimeDescriptor<{ id: string; lastMessageSeq: number; updatedAt: string }>> {
  return messagingRequest(`/conversations/${encodeURIComponent(id)}/realtime`);
}

export function getInboxRealtime(): Promise<
  RealtimeDescriptor<{
    conversationId: string;
    lastReadSeq: number;
    lastMessageSeq: number;
    updatedAt: string;
  }>
> {
  return messagingRequest("/account/realtime/inbox");
}

export function blockUser(
  userIdOrUsername: string
): Promise<{ blocked: boolean; user: { id: string; username: string | null } }> {
  return requestJson(
    `/users/${encodeURIComponent(userIdOrUsername)}/block`,
    { method: "POST" },
    "required"
  );
}

export function unblockUser(
  userIdOrUsername: string
): Promise<{ blocked: boolean; userId: string }> {
  return requestJson(
    `/users/${encodeURIComponent(userIdOrUsername)}/block`,
    { method: "DELETE" },
    "required"
  );
}

export function listBlockedUsers(): Promise<BlockedUserItem[]> {
  return messagingRequest<BlockedUserItem[]>("/account/blocked-users");
}
