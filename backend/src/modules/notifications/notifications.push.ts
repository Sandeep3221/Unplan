import { sendNotification, setVapidDetails } from "web-push";
import type { PushConfig } from "../../config/env.ts";
import type { NotificationCategory, NotificationType } from "../../generated/prisma/client.ts";
import { AppError } from "../../lib/http-error.ts";

const ALLOWED_PUSH_EXACT_HOSTS = new Set([
  "fcm.googleapis.com",
  "android.googleapis.com",
  "updates.push.services.mozilla.com",
  "push.services.mozilla.com",
  "push.apple.com",
]);

const ALLOWED_PUSH_HOST_SUFFIXES = [
  ".push.services.mozilla.com",
  ".push.apple.com",
  ".notify.windows.com",
  ".mozaws.net",
  ".push.samsung.com",
];

function isIpLiteral(hostname: string): boolean {
  if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(hostname)) return true;
  return hostname.includes(":");
}

export function validatePushEndpoint(rawUrl: string): string {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new AppError(400, "INVALID_PUSH_ENDPOINT", "Invalid Web Push subscription endpoint.");
  }

  if (parsed.protocol !== "https:") {
    throw new AppError(400, "INVALID_PUSH_ENDPOINT", "Push endpoint must use HTTPS.");
  }
  if (parsed.username || parsed.password || (parsed.port && parsed.port !== "443")) {
    throw new AppError(400, "INVALID_PUSH_ENDPOINT", "Unsupported Web Push endpoint format.");
  }

  const host = parsed.hostname.toLowerCase();
  if (!host || host === "localhost" || isIpLiteral(host)) {
    throw new AppError(400, "INVALID_PUSH_ENDPOINT", "Unsupported Web Push endpoint host.");
  }

  const allowed =
    ALLOWED_PUSH_EXACT_HOSTS.has(host) ||
    ALLOWED_PUSH_HOST_SUFFIXES.some((suffix) => host.endsWith(suffix) && host.length > suffix.length);

  if (!allowed) {
    throw new AppError(
      400,
      "UNSUPPORTED_PUSH_PROVIDER",
      "Web Push endpoint host is not a supported browser push service."
    );
  }

  return parsed.toString();
}

export interface SafePushPayload {
  title: string;
  body: string;
  url: string;
  tag: string;
  category: NotificationCategory;
}

export function buildSafePushPayload(input: {
  type: NotificationType;
  category: NotificationCategory;
  experienceSlug?: string | null;
  communitySlug?: string | null;
  conversationId?: string | null;
  isPrivateContext?: boolean;
}): SafePushPayload {
  // Never include message text, private meeting points, or restricted club names on lock screens.
  switch (input.type) {
    case "EXPERIENCE_CANCELLED":
      return {
        title: "Experience cancelled",
        body: "An activity on your schedule was cancelled.",
        url: input.experienceSlug && !input.isPrivateContext ? `/experiences/${input.experienceSlug}` : "/notifications",
        tag: `exp-cancel-${input.experienceSlug ?? "notice"}`,
        category: input.category,
      };
    case "EXPERIENCE_UPDATED":
      return {
        title: "Experience updated",
        body: "Details changed for an upcoming experience.",
        url: input.experienceSlug && !input.isPrivateContext ? `/experiences/${input.experienceSlug}` : "/notifications",
        tag: `exp-upd-${input.experienceSlug ?? "notice"}`,
        category: input.category,
      };
    case "EXPERIENCE_REMINDER_24H":
      return {
        title: "Starting tomorrow",
        body: "You have an upcoming Unplan experience in 24 hours.",
        url: input.experienceSlug && !input.isPrivateContext ? `/experiences/${input.experienceSlug}` : "/home/my-activities",
        tag: `exp-rem-24h-${input.experienceSlug ?? "notice"}`,
        category: input.category,
      };
    case "EXPERIENCE_REMINDER_1H":
      return {
        title: "Starting in 1 hour",
        body: "Your upcoming Unplan experience begins soon.",
        url: input.experienceSlug && !input.isPrivateContext ? `/experiences/${input.experienceSlug}` : "/home/my-activities",
        tag: `exp-rem-1h-${input.experienceSlug ?? "notice"}`,
        category: input.category,
      };
    case "PARTICIPATION_REQUESTED":
      return {
        title: "New join request",
        body: "Someone requested to join your experience.",
        url: "/home/my-activities",
        tag: "part-req",
        category: input.category,
      };
    case "PARTICIPATION_APPROVED":
      return {
        title: "Spot confirmed",
        body: "Your request to join an experience was approved.",
        url: input.experienceSlug && !input.isPrivateContext ? `/experiences/${input.experienceSlug}` : "/home/my-activities",
        tag: "part-approved",
        category: input.category,
      };
    case "PARTICIPATION_REJECTED":
    case "PARTICIPATION_REMOVED":
      return {
        title: "Participation update",
        body: "Your status for an experience changed.",
        url: "/notifications",
        tag: "part-update",
        category: input.category,
      };
    case "PARTICIPATION_WITHDRAWN":
      return {
        title: "Participant update",
        body: "A confirmed participant left your experience.",
        url: "/home/my-activities",
        tag: "part-withdrawn",
        category: input.category,
      };
    case "COMMUNITY_JOIN_REQUESTED":
      return {
        title: "Club membership request",
        body: "Someone requested to join your club.",
        url: input.communitySlug && !input.isPrivateContext ? `/communities/${input.communitySlug}` : "/notifications",
        tag: "club-req",
        category: input.category,
      };
    case "COMMUNITY_JOIN_APPROVED":
    case "COMMUNITY_JOIN_REJECTED":
    case "COMMUNITY_MEMBER_REMOVED":
    case "COMMUNITY_ROLE_CHANGED":
    case "COMMUNITY_ARCHIVED":
      return {
        title: "Club update",
        body: "There is an update in one of your local clubs.",
        url: "/notifications",
        tag: "club-update",
        category: input.category,
      };
    case "COMMUNITY_ANNOUNCEMENT":
      return {
        title: "New club announcement",
        body: "A club organizer posted a new announcement.",
        url: input.communitySlug && !input.isPrivateContext ? `/communities/${input.communitySlug}` : "/notifications",
        tag: "club-announce",
        category: input.category,
      };
    case "POST_LIKED":
    case "POST_COMMENTED":
      return {
        title: "Club activity",
        body:
          input.type === "POST_LIKED"
            ? "Someone liked your post."
            : "Someone commented on your post.",
        url: input.communitySlug && !input.isPrivateContext ? `/communities/${input.communitySlug}` : "/notifications",
        tag: `social-${input.type.toLowerCase()}`,
        category: input.category,
      };
    case "DIRECT_MESSAGE_REQUESTED":
      return {
        title: "New message request",
        body: "Someone wants to start a conversation with you.",
        url: input.conversationId ? `/messages/${input.conversationId}` : "/messages",
        tag: `dm-req-${input.conversationId ?? "inbox"}`,
        category: input.category,
      };
    case "DIRECT_MESSAGE_ACCEPTED":
      return {
        title: "Message request accepted",
        body: "Your direct message request was accepted.",
        url: input.conversationId ? `/messages/${input.conversationId}` : "/messages",
        tag: `dm-acc-${input.conversationId ?? "inbox"}`,
        category: input.category,
      };
    case "NEW_DIRECT_MESSAGE":
    case "NEW_EXPERIENCE_MESSAGE":
    case "NEW_COMMUNITY_MESSAGE":
      return {
        title: "New message",
        body: "You have unread messages on Unplan.",
        url: input.conversationId ? `/messages/${input.conversationId}` : "/messages",
        tag: `msg-${input.conversationId ?? "inbox"}`,
        category: input.category,
      };
    case "ACCOUNT_RESTRICTED":
      return {
        title: "Account update",
        body: "An important account restriction notice is available.",
        url: "/safety",
        tag: "account-restricted",
        category: input.category,
      };
    case "ACCOUNT_REACTIVATED":
      return {
        title: "Account update",
        body: "Your Unplan account restriction status has been updated.",
        url: "/safety",
        tag: "account-reactivated",
        category: input.category,
      };
    case "CONTENT_MODERATED":
      return {
        title: "Safety & moderation notice",
        body: "Review an important moderation update in your safety centre.",
        url: "/safety",
        tag: "content-moderated",
        category: input.category,
      };
    case "APPEAL_UPDATED":
      return {
        title: "Appeal update",
        body: "There is an update on your moderation appeal.",
        url: "/safety",
        tag: "appeal-updated",
        category: input.category,
      };
    default:
      return {
        title: "Unplan notice",
        body: "You have a new account update.",
        url: "/notifications",
        tag: "account-notice",
        category: input.category,
      };
  }
}

export interface StoredPushSubscription {
  id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
}

export type PushDeliveryOutcome = "sent" | "expired" | "failed";

export interface PushDeliveryService {
  readonly isConfigured: boolean;
  readonly publicKey: string | null;
  send(sub: StoredPushSubscription, payload: SafePushPayload): Promise<PushDeliveryOutcome>;
}

export function createWebPushService(config?: PushConfig): PushDeliveryService {
  if (!config) {
    return {
      isConfigured: false,
      publicKey: null,
      async send() {
        return "failed";
      },
    };
  }

  setVapidDetails(config.subject, config.publicKey, config.privateKey);

  return {
    isConfigured: true,
    publicKey: config.publicKey,
    async send(sub, payload) {
      try {
        validatePushEndpoint(sub.endpoint);
        await sendNotification(
          {
            endpoint: sub.endpoint,
            keys: { p256dh: sub.p256dh, auth: sub.auth },
          },
          JSON.stringify(payload),
          { TTL: 3600 }
        );
        return "sent";
      } catch (error) {
        const statusCode =
          error && typeof error === "object" && "statusCode" in error
            ? Number((error as { statusCode?: unknown }).statusCode)
            : undefined;
        if (statusCode === 404 || statusCode === 410) {
          return "expired";
        }
        return "failed";
      }
    },
  };
}
