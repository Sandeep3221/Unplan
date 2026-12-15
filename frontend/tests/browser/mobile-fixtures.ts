import { resolve } from "node:path";
import type { Page } from "@playwright/test";
import { categories, club, clubChat, collection, conversation, direct, draft, experiences, first, incoming, messages, notices, post, preferences, profile, publicProfile, secondTown, staffDetail, staffOverview, staffUser, start, town } from "../visual-app/data";

export async function installMobileFixtures(page: Page, state: "populated" | "empty" | "error" | "loading" = "populated", {
  origin = "http://127.0.0.1:3132", apiOrigin = origin, delayMs = 0,
} = {}) {
  const expiry = Math.floor(Date.now() / 1000) + 3_600;
  const token = `fixture.${Buffer.from(JSON.stringify({ exp: expiry, sub: "mira" })).toString("base64url")}.visual`;
  await page.route(/127\.0\.0\.1:3132\/(?:_next\/image\?|images\/)/, async (route) => {
    const url = new URL(route.request().url());
    const path = url.searchParams.get("url") ?? url.pathname;
    const asset = path.match(/^\/(?:images\/|_next\/static\/media\/)([a-z-]+)(?:\.[a-z0-9]+)?\.jpg$/)?.[1];
    if (asset) await route.fulfill({ path: resolve("public/images", asset + ".jpg") });
    else await route.abort();
  });
  if (apiOrigin !== origin) await page.route(apiOrigin + "/images/*", async (route) => {
    const asset = new URL(route.request().url()).pathname.match(/^\/images\/([a-z-]+\.jpg)$/)?.[1];
    if (asset) await route.fulfill({ path: resolve("public/images", asset), headers: { "cache-control": "no-store" } });
    else await route.abort();
  });
  await page.route(origin + "/api/auth/**", async (route) => {
    const authPath = new URL(route.request().url()).pathname;
    if (authPath.endsWith("/get-session")) {
      await route.fulfill({ headers: { "set-auth-jwt": token }, json: {
        session: { id: "session-mira", userId: "mira", token, expiresAt: new Date(expiry * 1000).toISOString() },
        user: { id: "mira", name: profile.displayName, email: profile.email, emailVerified: true },
      } });
    } else if (authPath.endsWith("/sign-out")) {
      await page.context().clearCookies();
      await route.fulfill({ json: { success: true } });
    } else {
      await route.fulfill({ json: { token } });
    }
  });
  await page.route(apiOrigin + "/api/v1/**", async (route) => {
    if (route.request().method() === "OPTIONS") {
      await route.fulfill({ status: 204, headers: {
        "access-control-allow-origin": origin,
        "access-control-allow-headers": "authorization, content-type",
        "access-control-allow-methods": "GET, POST, PATCH, PUT, DELETE",
      } });
      return;
    }
    if (delayMs) await new Promise((resolve) => setTimeout(resolve, delayMs));
    const url = new URL(route.request().url());
    const path = url.pathname.slice("/api/v1".length);
    const lookup: Record<string, unknown> = {
      "/account/me": { ...profile, onboardingComplete: route.request().headers().referer?.endsWith("/onboarding") !== true },
      "/locations": [town, secondTown],
      "/account/locations": [town, secondTown],
      "/categories": categories,
      "/account/interests": categories,
      "/account/conversations/unread-count": { unreadMessages: 1002, pendingRequests: 3, unreadConversations: 1 },
      "/account/notifications/unread-count": { unreadCount: 303 },
      "/account/conversations": {
        ...collection((url.searchParams.get("filter") === "requests" ? [incoming] : [conversation, direct, clubChat])
          .map((item) => ({ ...item, unreadCount: 12, latestMessage: messages[0] }))),
        pendingRequestCount: 3,
      },
      "/conversations/foothills": conversation,
      "/conversations/foothills/messages": { conversation, items: messages, hasMoreOlder: false, latestSeq: 4 },
      "/account/experiences": [draft],
      "/account/experiences/draft-1": draft,
      "/account/participations": collection([]),
      "/account/saved-experiences": collection([]),
      "/account/communities": [club],
      "/account/blocked-users": [],
      "/account/blocks": [],
      "/account/notifications": { items: notices, nextCursor: null, hasMore: false },
      "/account/notification-preferences": preferences,
      "/account/restrictions": { accountStatus: "ACTIVE", activeRestrictions: [], restrictionHistory: [], appealableDecisions: [
        { id: "decision-1", targetType: "EXPERIENCE", targetRef: first.id, actionType: "HIDE", reason: "The previous meeting details were under review.", restrictionExpiresAt: null,
          createdAt: start, canAppeal: true, openAppealId: null, latestAppealStatus: null },
      ] },
      "/account/appeals": [],
      "/account/reports": collection([]),
      "/admin/overview": staffOverview,
      "/admin/users": collection([staffUser]),
      "/admin/users/ananya": staffDetail,
      "/communities": collection([club]),
      "/communities/foothills-cycling": club,
      "/communities/club/posts": collection([post]),
      "/communities/club/posts/post-1/comments": collection([{ id: "comment-1", content: "I'll meet you there.", author: staffUser, canDelete: true, createdAt: start }]),
      "/communities/club/members": { ...collection([{ id: "member-1", role: "MEMBER", status: "ACTIVE", user: staffUser, joinedAt: start, requestedAt: start }]), activeCount: 22 },
      "/experiences/forest-ride": first,
      "/experiences/forest-ride/participation": { isHost: false, isSaved: false, participation: null, confirmedCount: 8, maxCapacity: 12, remainingSpots: 4, privateDetails: null },
      "/users/ananya": publicProfile,
    };
    if (path === "/fixture-media/hero-trail") {
      await route.fulfill({ path: resolve("public/images/hero-trail.jpg") });
    } else if (path.startsWith("/account/realtime/") || path.endsWith("/realtime")) {
      await route.fulfill({ json: { success: true, data: { enabled: false, url: null, sealedQuery: null } } });
    } else if (path === "/experiences" && route.request().method() === "POST") {
      const { title, description } = route.request().postDataJSON();
      await route.fulfill({ json: { success: true, data: { ...draft, title, description } } });
    } else if (path === "/experiences" && state === "error") {
      await route.fulfill({ status: 503, json: { error: { message: "Unable to load plans right now." } } });
    } else if (state === "loading" && (path === "/experiences" || path === "/account/notifications")) {
      await new Promise<void>((done) => page.once("close", () => done()));
    } else if (path === "/experiences") {
      await route.fulfill({ json: { success: true, data: collection(state === "empty" ? [] : experiences) } });
    } else if (path.endsWith("/messages") && path.startsWith("/conversations/")) {
      const chat = [direct, incoming, clubChat].find((item) => item.id === path.split("/")[2]);
      await route.fulfill({ json: { success: true, data: { conversation: chat ?? conversation, items: messages, hasMoreOlder: false, latestSeq: 4 } } });
    } else if (path.endsWith("/save")) {
      await route.fulfill({ json: { success: true, data: { saved: route.request().method() === "POST", experienceId: first.id } } });
    } else if (path.endsWith("/read") && route.request().method() !== "GET") {
      await route.fulfill({ json: { success: true, data: { id: "fixture-read", readAt: start } } });
    } else if (path in lookup) {
      await route.fulfill({ json: { success: true, data: lookup[path] } });
    } else {
      await route.fulfill({ status: 404, json: { error: { message: "No response defined for this fixture." } } });
    }
  });
}
