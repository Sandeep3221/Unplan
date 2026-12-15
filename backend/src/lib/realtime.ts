import { createRealtime, pgParam, rawSql, type SealedLiveQuery } from "@neon/realtime/server";
import type { RealtimeConfig } from "../config/env.ts";

export interface ConversationSignalRow {
  id: string;
  lastMessageSeq: number;
  updatedAt: string;
}

export interface InboxSignalRow {
  conversationId: string;
  lastReadSeq: number;
  lastMessageSeq: number;
  updatedAt: string;
}

export interface NotificationSignalRow {
  id: string;
  readAt: string | null;
  updatedAt: string;
}

export interface RealtimeService {
  readonly url: string;
  sealConversationSignal(conversationId: string): Promise<SealedLiveQuery<ConversationSignalRow>>;
  sealInboxSignal(userId: string): Promise<SealedLiveQuery<InboxSignalRow>>;
  sealNotificationSignal(userId: string): Promise<SealedLiveQuery<NotificationSignalRow>>;
}

export function createNeonRealtimeService(config: RealtimeConfig): RealtimeService {
  const sdk = createRealtime({
    secret: config.secret,
    db: config.db,
    debugMode: false,
  });

  return {
    url: config.url,

    async sealConversationSignal(conversationId: string) {
      const query = rawSql<ConversationSignalRow>(
        'SELECT id, "lastMessageSeq", "updatedAt" FROM "public"."Conversation" WHERE id = $1',
        [pgParam.text("uuid", conversationId)]
      );
      return sdk.seal({ query });
    },

    async sealInboxSignal(userId: string) {
      const query = rawSql<InboxSignalRow>(
        'SELECT cm."conversationId", cm."lastReadSeq", c."lastMessageSeq", c."updatedAt" FROM "public"."ConversationMember" cm JOIN "public"."Conversation" c ON c.id = cm."conversationId" WHERE cm."userId" = $1',
        [pgParam.text("uuid", userId)]
      );
      return sdk.seal({ query });
    },

    async sealNotificationSignal(userId: string) {
      const query = rawSql<NotificationSignalRow>(
        'SELECT id, "readAt", "updatedAt" FROM "public"."Notification" WHERE "recipientId" = $1',
        [pgParam.text("uuid", userId)]
      );
      return sdk.seal({ query });
    },
  };
}
