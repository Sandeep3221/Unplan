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
  sealConversationSignal(conversationId: string, userId: string): Promise<SealedLiveQuery<ConversationSignalRow>>;
  sealInboxSignal(userId: string): Promise<SealedLiveQuery<InboxSignalRow>>;
  sealNotificationSignal(userId: string): Promise<SealedLiveQuery<NotificationSignalRow>>;
}

// Include live authorization rows so an issued capability loses its matching rows on revocation.
export const conversationAccessJoins = `
  FROM "public"."ConversationMember" cm
  JOIN "public"."User" viewer ON viewer.id = cm."userId"
  JOIN "public"."Conversation" c ON c.id = cm."conversationId"
  LEFT JOIN "public"."ConversationMember" peer ON peer."conversationId" = c.id AND peer."userId" <> viewer.id AND c.type = 'DIRECT'
  LEFT JOIN "public"."UserBlock" outgoing ON outgoing."blockerId" = viewer.id AND outgoing."blockedId" = peer."userId"
  LEFT JOIN "public"."UserBlock" incoming ON incoming."blockedId" = viewer.id AND incoming."blockerId" = peer."userId"
  LEFT JOIN "public"."Experience" e ON e.id = c."experienceId"
  LEFT JOIN "public"."ExperienceParticipant" ep ON ep."experienceId" = e.id AND ep."userId" = viewer.id
  LEFT JOIN "public"."Community" club ON club.id = COALESCE(c."communityId", e."communityId")
  LEFT JOIN "public"."CommunityMember" membership ON membership."communityId" = club.id AND membership."userId" = viewer.id`;

export const conversationAccessConditions = `viewer.status = 'ACTIVE' AND viewer."onboardingComplete"
    AND (
      (c.type = 'DIRECT' AND outgoing."blockerId" IS NULL AND incoming."blockerId" IS NULL)
      OR (c.type = 'COMMUNITY' AND club."moderationStatus" = 'VISIBLE' AND membership.status = 'ACTIVE')
      OR (c.type = 'EXPERIENCE' AND e.status <> 'DRAFT' AND e."moderationStatus" = 'VISIBLE'
        AND (e."hostId" = viewer.id OR ep.status = 'CONFIRMED')
        AND (club.id IS NULL OR (club."moderationStatus" = 'VISIBLE'
          AND (club.visibility = 'PUBLIC' OR membership.status = 'ACTIVE'))))
    )`;

const conversationAccess = `${conversationAccessJoins} WHERE cm."userId" = $1 AND ${conversationAccessConditions}`;

export function createNeonRealtimeService(config: RealtimeConfig): RealtimeService {
  const sdk = createRealtime({
    secret: config.secret,
    db: config.db,
    debugMode: false,
  });

  return {
    url: config.url,

    async sealConversationSignal(conversationId, userId) {
      const query = rawSql<ConversationSignalRow>(
        `SELECT c.id, c."lastMessageSeq", c."updatedAt" ${conversationAccess} AND c.id = $2`,
        [pgParam.text("uuid", userId), pgParam.text("uuid", conversationId)]
      );
      return sdk.seal({ query });
    },

    async sealInboxSignal(userId: string) {
      const query = rawSql<InboxSignalRow>(
        `SELECT cm."conversationId", cm."lastReadSeq", c."lastMessageSeq", c."updatedAt" ${conversationAccess}`,
        [pgParam.text("uuid", userId)]
      );
      return sdk.seal({ query });
    },

    async sealNotificationSignal(userId: string) {
      const query = rawSql<NotificationSignalRow>(
        `SELECT n.id, n."readAt", n."updatedAt" FROM "public"."Notification" n
          JOIN "public"."User" u ON u.id = n."recipientId"
          WHERE n."recipientId" = $1 AND u.status = 'ACTIVE'`,
        [pgParam.text("uuid", userId)]
      );
      return sdk.seal({ query });
    },
  };
}
