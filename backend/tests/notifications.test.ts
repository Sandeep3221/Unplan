import assert from "node:assert/strict";
import { once } from "node:events";
import { execFile } from "node:child_process";
import { readdir, readFile } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import { promisify } from "node:util";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import { PrismaPg } from "@prisma/adapter-pg";
import { exportJWK, generateKeyPair, SignJWT } from "jose";
import { pino } from "pino";
import { createApp } from "../src/app.ts";
import { PrismaClient } from "../src/generated/prisma/client.ts";
import { createNeonRealtimeService, type RealtimeService } from "../src/lib/realtime.ts";
import {
  processDueReminders,
  processPendingNotificationEvents,
} from "../src/modules/notifications/notifications.processor.ts";
import type {
  PushDeliveryService,
  SafePushPayload,
  StoredPushSubscription,
} from "../src/modules/notifications/notifications.push.ts";
import { saveProfile, syncIdentity } from "../src/modules/users/users.service.ts";
import { onboarding } from "../src/modules/users/validation.ts";

async function listen(server: Server) {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address === "object");
  return "http://127.0.0.1:" + address.port;
}

async function readData<T>(res: Response): Promise<T> {
  const json = (await res.json()) as { data: T };
  return json.data;
}

function createMockRealtime(): RealtimeService {
  return {
    url: "wss://realtime.mock.neon.test/v1",
    async sealConversationSignal(conversationId) {
      return {
        capability: `conv-${conversationId}`,
        queryFingerprint: `fp-conv-${conversationId}`,
        expiresAt: Date.now() + 60_000,
      } as unknown as ReturnType<RealtimeService["sealConversationSignal"]> extends Promise<infer R>
        ? R
        : never;
    },
    async sealInboxSignal(userId) {
      return {
        capability: `inbox-${userId}`,
        queryFingerprint: `fp-inbox-${userId}`,
        expiresAt: Date.now() + 60_000,
      } as unknown as ReturnType<RealtimeService["sealInboxSignal"]> extends Promise<infer R>
        ? R
        : never;
    },
    async sealNotificationSignal(userId) {
      return {
        capability: `notif-${userId}`,
        queryFingerprint: `fp-notif-${userId}`,
        expiresAt: Date.now() + 60_000,
      } as unknown as ReturnType<RealtimeService["sealNotificationSignal"]> extends Promise<infer R>
        ? R
        : never;
    },
  };
}

test("notifications engine enforces outbox idempotency, worker concurrency, retries, grouping, privacy, reminders, preferences, and push boundaries", async () => {
  const pg = await PGlite.create();
  const socket = new PGLiteSocketServer({ db: pg, host: "127.0.0.1", port: 0 });
  await socket.start();
  const databaseUrl = "postgresql://postgres@" + socket.getServerConn() + "/postgres";
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: databaseUrl, max: 1 }) });

  const key = await generateKeyPair("EdDSA");
  const jwk = { ...(await exportJWK(key.publicKey)), alg: "EdDSA", kid: "notif-test" };
  const jwksServer = createServer((_req, res) => {
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify({ keys: [jwk] }));
  });
  const authOrigin = await listen(jwksServer);
  const authUrl = authOrigin + "/auth";

  const sentPushes: Array<{ sub: StoredPushSubscription; payload: SafePushPayload }> = [];
  const expiredEndpoints = new Set<string>();
  const mockPush: PushDeliveryService = {
    isConfigured: true,
    publicKey: "BTestPublicVapidKeyValue1234567890",
    async send(sub, payload) {
      if (expiredEndpoints.has(sub.endpoint)) return "expired";
      sentPushes.push({ sub, payload });
      return "sent";
    },
  };

  const realtime = createMockRealtime();
  const app = createApp({
    db,
    authUrl,
    realtime,
    pushService: mockPush,
    corsOrigins: ["http://localhost:3000"],
    logger: pino({ level: "silent" }),
    checkDatabase: async () => true,
  });

  const appFallback = createApp({
    db,
    authUrl,
    corsOrigins: ["http://localhost:3000"],
    logger: pino({ level: "silent" }),
    checkDatabase: async () => true,
  });

  const apiServer = createServer(app);
  const fallbackServer = createServer(appFallback);

  try {
    const apiBase = (await listen(apiServer)) + "/api/v1";
    const fallbackBase = (await listen(fallbackServer)) + "/api/v1";

    const migrationsDir = new URL("../prisma/migrations/", import.meta.url);
    const entries = await readdir(migrationsDir, { withFileTypes: true });
    for (const dir of entries.filter((e) => e.isDirectory()).map((e) => e.name).sort()) {
      const sql = await readFile(new URL(`${dir}/migration.sql`, migrationsDir), "utf8");
      await pg.exec(sql);
    }
    await promisify(execFile)(process.execPath, ["prisma/seed.ts"], {
      env: { ...process.env, DATABASE_URL: databaseUrl },
    });

    const signToken = (sub: string, email: string) =>
      new SignJWT({ email, emailVerified: true })
        .setSubject(sub)
        .setIssuer(authOrigin)
        .setAudience(authOrigin)
        .setExpirationTime("10 min")
        .setProtectedHeader({ alg: "EdDSA", kid: "notif-test" })
        .sign(key.privateKey);

    const location = await db.location.findFirstOrThrow();
    const interest = await db.interest.findFirstOrThrow();
    const category = await db.category.findFirstOrThrow();

    async function createMember(sub: string, email: string, name: string, username: string) {
      const user = await syncIdentity(db, { sub, email, emailVerified: true });
      await saveProfile(
        db,
        user.id,
        onboarding.parse({
          displayName: name,
          username,
          locationId: location.id,
          interestIds: [interest.id],
        }),
        true
      );
      return { id: user.id, token: await signToken(sub, email), username };
    }

    const alice = await createMember("n-1", "alice@notif.test", "Alice Rai", "alice_notif");
    const bob = await createMember("n-2", "bob@notif.test", "Bob Sherpa", "bob_notif");
    const carol = await createMember("n-3", "carol@notif.test", "Carol Lepcha", "carol_notif");

    // 1. Transactional onboarding welcome event + concurrent worker claims (no duplicates!)
    const [w1, w2] = await Promise.all([
      processPendingNotificationEvents(db, { pushService: mockPush }),
      processPendingNotificationEvents(db, { pushService: mockPush }),
    ]);
    assert.equal(w1.claimed + w2.claimed, 3);
    assert.equal(w1.processed + w2.processed, 3);

    const aliceWelcome = await readData<{ items: Array<{ id: string; category: string; readAt: string | null }> }>(
      await fetch(`${apiBase}/account/notifications`, {
        headers: { Authorization: `Bearer ${alice.token}` },
      })
    );
    assert.equal(aliceWelcome.items.length, 1);
    assert.equal(aliceWelcome.items[0]?.category, "ACCOUNT");

    // 2. Push subscription SSRF check, ownership, expired cleanup & missing config fallback
    assert.equal(
      (await fetch(`${apiBase}/account/push-subscriptions`, {
        method: "POST",
        headers: { Authorization: `Bearer ${alice.token}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          endpoint: "http://127.0.0.1:8080/internal-admin",
          keys: { p256dh: "BTestKeyValueWith16PlusChars", auth: "AuthSecret123" },
        }),
      })).status,
      400
    );

    const validEndpoint = "https://fcm.googleapis.com/fcm/send/test-sub-alice-1";
    const subRes = await fetch(`${apiBase}/account/push-subscriptions`, {
      method: "POST",
      headers: { Authorization: `Bearer ${alice.token}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        endpoint: validEndpoint,
        keys: { p256dh: "BTestKeyValueWith16PlusChars", auth: "AuthSecret123" },
        deviceLabel: "Pixel Browser",
      }),
    });
    assert.equal(subRes.status, 201);
    const aliceSub = await readData<{ id: string }>(subRes);

    // Bob cannot delete Alice's push subscription
    assert.equal(
      (await fetch(`${apiBase}/account/push-subscriptions/${aliceSub.id}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${bob.token}` },
      })).status,
      404
    );

    // Fallback server without realtime/push returns disabled cleanly
    assert.equal(
      (await fetch(`${apiBase}/account/realtime/notifications`)).status,
      401
    );
    const rtDisabled = await readData<{ enabled: boolean; sealedQuery: null }>(
      await fetch(`${fallbackBase}/account/realtime/notifications`, {
        headers: { Authorization: `Bearer ${alice.token}` },
      })
    );
    assert.equal(rtDisabled.enabled, false);
    assert.equal(rtDisabled.sealedQuery, null);

    const prefsFallback = await readData<{ pushConfigured: boolean; vapidPublicKey: string | null }>(
      await fetch(`${fallbackBase}/account/notification-preferences`, {
        headers: { Authorization: `Bearer ${alice.token}` },
      })
    );
    assert.equal(prefsFallback.pushConfigured, false);
    assert.equal(prefsFallback.vapidPublicKey, null);

    // 3. Experience reminders: publish -> 24H & 1H scheduled, reschedule shifts them, cancel invalidates, removed user excluded
    const in30h = new Date(Date.now() + 30 * 3_600_000).toISOString();
    const in32h = new Date(Date.now() + 32 * 3_600_000).toISOString();
    const exp = await readData<{ id: string }>(
      await fetch(`${apiBase}/experiences`, {
        method: "POST",
        headers: { Authorization: `Bearer ${alice.token}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          title: "Sandakphu Sunrise Trek",
          description: "Early morning ridge walk.",
          categoryId: category.id,
          locationId: location.id,
          meetingPoint: "Secret Trailhead",
          startsAt: in30h,
          endsAt: in32h,
          maxCapacity: 6,
          joiningMethod: "APPROVAL_REQUIRED",
        }),
      })
    );
    await fetch(`${apiBase}/experiences/${exp.id}/publish`, {
      method: "POST",
      headers: { Authorization: `Bearer ${alice.token}` },
    });

    const initialReminders = await db.scheduledReminder.findMany({
      where: { experienceId: exp.id },
      orderBy: [{ reminderType: "asc" }],
    });
    assert.equal(initialReminders.length, 2);
    assert.ok(initialReminders.every((r) => r.status === "PENDING"));

    // Bob requests -> Alice approves -> Carol requests -> Alice rejects -> Bob confirmed, then Alice removes Carol? No, Bob confirmed & Carol rejected
    const bobJoin = await readData<{ participation: { id: string } }>(
      await fetch(`${apiBase}/experiences/${exp.id}/join`, {
        method: "POST",
        headers: { Authorization: `Bearer ${bob.token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ message: "Ready to hike!" }),
      })
    );
    await fetch(`${apiBase}/experiences/${exp.id}/participants/${bobJoin.participation.id}/approve`, {
      method: "POST",
      headers: { Authorization: `Bearer ${alice.token}` },
    });

    await processPendingNotificationEvents(db, { pushService: mockPush });
    // Verify Alice got push for PARTICIPATION_REQUESTED and payload did NOT contain meetingPoint
    assert.ok(sentPushes.some((p) => p.payload.title === "New join request"));
    assert.ok(sentPushes.every((p) => !JSON.stringify(p.payload).includes("Secret Trailhead")));

    // Reschedule experience -> reminder scheduledFor updates
    const in40h = new Date(Date.now() + 40 * 3_600_000).toISOString();
    const in42h = new Date(Date.now() + 42 * 3_600_000).toISOString();
    await fetch(`${apiBase}/experiences/${exp.id}`, {
      method: "PATCH",
      headers: { Authorization: `Bearer ${alice.token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ startsAt: in40h, endsAt: in42h }),
    });
    const shifted24h = await db.scheduledReminder.findUniqueOrThrow({
      where: { experienceId_reminderType: { experienceId: exp.id, reminderType: "REMINDER_24H" } },
    });
    assert.equal(
      shifted24h.scheduledFor.getTime(),
      new Date(in40h).getTime() - 24 * 3_600_000
    );

    // Remove Bob from experience, confirm Bob does NOT get reminder when 24H fires, then re-test with Carol confirmed
    await fetch(`${apiBase}/experiences/${exp.id}/participants/${bobJoin.participation.id}/remove`, {
      method: "POST",
      headers: { Authorization: `Bearer ${alice.token}` },
    });
    await processPendingNotificationEvents(db, { pushService: mockPush });

    const bobNotifsBeforeRem = await db.notification.count({ where: { recipientId: bob.id } });
    // Force 24H reminder due now
    await db.scheduledReminder.update({
      where: { id: shifted24h.id },
      data: { scheduledFor: new Date(Date.now() - 1000) },
    });
    await processDueReminders(db);
    await processPendingNotificationEvents(db, { pushService: mockPush });

    // Alice (host) receives 24H reminder, removed Bob does NOT!
    const aliceRem = await db.notification.findFirst({
      where: { recipientId: alice.id, type: "EXPERIENCE_REMINDER_24H" },
    });
    assert.ok(aliceRem);
    const bobNotifsAfterRem = await db.notification.count({ where: { recipientId: bob.id } });
    assert.equal(bobNotifsAfterRem, bobNotifsBeforeRem);

    // Overdue reminder after experience already started is SKIPPED
    await db.experience.update({
      where: { id: exp.id },
      data: { startsAt: new Date(Date.now() - 60_000) },
    });
    await db.scheduledReminder.update({
      where: { experienceId_reminderType: { experienceId: exp.id, reminderType: "REMINDER_1H" } },
      data: { scheduledFor: new Date(Date.now() - 3_600_000) },
    });
    const dueLate = await processDueReminders(db);
    assert.equal(dueLate.skipped, 1);
    assert.equal(dueLate.enqueued, 0);

    // Cancel experience -> invalidates any pending reminders & notifies confirmed
    await fetch(`${apiBase}/experiences/${exp.id}/cancel`, {
      method: "POST",
      headers: { Authorization: `Bearer ${alice.token}` },
    });
    const remStatuses = await db.scheduledReminder.findMany({
      where: { experienceId: exp.id },
      select: { status: true },
    });
    assert.ok(remStatuses.every((r) => r.status !== "PENDING"));

    // 4. Preferences enforcement (ACCOUNT inApp cannot be disabled, SOCIAL can be disabled)
    const prefUpdate = await readData<{
      categories: Array<{ category: string; inAppEnabled: boolean; pushEnabled: boolean }>;
    }>(
      await fetch(`${apiBase}/account/notification-preferences`, {
        method: "PATCH",
        headers: { Authorization: `Bearer ${alice.token}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          preferences: [
            { category: "ACCOUNT", inAppEnabled: false },
            { category: "SOCIAL", inAppEnabled: false, pushEnabled: false },
          ],
        }),
      })
    );
    assert.equal(
      prefUpdate.categories.find((c) => c.category === "ACCOUNT")?.inAppEnabled,
      true
    );
    assert.equal(
      prefUpdate.categories.find((c) => c.category === "SOCIAL")?.inAppEnabled,
      false
    );

    // 5. Private community: post grouping (likes + comments), group chat coalescing + mute + privacy masking after removal!
    const privClub = await readData<{ id: string; slug: string }>(
      await fetch(`${apiBase}/communities`, {
        method: "POST",
        headers: { Authorization: `Bearer ${alice.token}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "Secret Kalimpong Photographers",
          description: "Private photo walks.",
          categoryId: category.id,
          locationId: location.id,
          visibility: "PRIVATE",
        }),
      })
    );
    const bobClubReq = await readData<{ membership: { id: string } }>(
      await fetch(`${apiBase}/communities/${privClub.id}/join`, {
        method: "POST",
        headers: { Authorization: `Bearer ${bob.token}` },
      })
    );
    await fetch(`${apiBase}/communities/${privClub.id}/members/${bobClubReq.membership.id}/approve`, {
      method: "POST",
      headers: { Authorization: `Bearer ${alice.token}` },
    });
    const carolClubReq = await readData<{ membership: { id: string } }>(
      await fetch(`${apiBase}/communities/${privClub.id}/join`, {
        method: "POST",
        headers: { Authorization: `Bearer ${carol.token}` },
      })
    );
    await fetch(`${apiBase}/communities/${privClub.id}/members/${carolClubReq.membership.id}/approve`, {
      method: "POST",
      headers: { Authorization: `Bearer ${alice.token}` },
    });

    // Bob creates a post -> Alice and Carol comment -> grouped into 1 unread POST_COMMENTED row for Bob!
    const bobPost = await readData<{ id: string }>(
      await fetch(`${apiBase}/communities/${privClub.id}/posts`, {
        method: "POST",
        headers: { Authorization: `Bearer ${bob.token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ content: "Dawn over Deolo hill!", type: "DISCUSSION" }),
      })
    );
    await fetch(`${apiBase}/communities/${privClub.id}/posts/${bobPost.id}/comments`, {
      method: "POST",
      headers: { Authorization: `Bearer ${alice.token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ content: "Great light!" }),
    });
    await fetch(`${apiBase}/communities/${privClub.id}/posts/${bobPost.id}/comments`, {
      method: "POST",
      headers: { Authorization: `Bearer ${carol.token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ content: "Amazing shot!" }),
    });
    // Alice likes twice (unlike + like) -> deduplicated hourly
    await fetch(`${apiBase}/communities/${privClub.id}/posts/${bobPost.id}/like`, {
      method: "POST",
      headers: { Authorization: `Bearer ${alice.token}` },
    });
    await fetch(`${apiBase}/communities/${privClub.id}/posts/${bobPost.id}/like`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${alice.token}` },
    });
    await fetch(`${apiBase}/communities/${privClub.id}/posts/${bobPost.id}/like`, {
      method: "POST",
      headers: { Authorization: `Bearer ${alice.token}` },
    });

    await processPendingNotificationEvents(db, { pushService: mockPush });

    const bobCommentRows = await db.notification.findMany({
      where: { recipientId: bob.id, type: "POST_COMMENTED", postId: bobPost.id },
    });
    assert.equal(bobCommentRows.length, 1);
    assert.equal((bobCommentRows[0]?.metadata as { actorCount?: number }).actorCount, 2);

    const bobLikeRows = await db.notification.findMany({
      where: { recipientId: bob.id, type: "POST_LIKED", postId: bobPost.id },
    });
    assert.equal(bobLikeRows.length, 1);

    // Group chat coalescing + mute enforcement + markConversationRead synchronization
    const clubChat = await readData<{ id: string }>(
      await fetch(`${apiBase}/communities/${privClub.id}/conversation`, {
        method: "POST",
        headers: { Authorization: `Bearer ${alice.token}` },
      })
    );
    // Carol mutes the club chat
    await fetch(`${apiBase}/conversations/${clubChat.id}/preferences`, {
      method: "PATCH",
      headers: { Authorization: `Bearer ${carol.token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ muted: true }),
    });
    // Alice sends 3 messages in club chat
    for (let i = 1; i <= 3; i++) {
      await fetch(`${apiBase}/conversations/${clubChat.id}/messages`, {
        method: "POST",
        headers: { Authorization: `Bearer ${alice.token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ content: `Club msg ${i}`, clientMutationId: `cmsg-${i}` }),
      });
    }
    await processPendingNotificationEvents(db, { pushService: mockPush });

    const bobChatNotifs = await db.notification.findMany({
      where: { recipientId: bob.id, conversationId: clubChat.id, type: "NEW_COMMUNITY_MESSAGE" },
    });
    assert.equal(bobChatNotifs.length, 1);
    assert.equal((bobChatNotifs[0]?.metadata as { messageCount?: number }).messageCount, 3);

    const carolChatNotifs = await db.notification.findMany({
      where: { recipientId: carol.id, conversationId: clubChat.id, type: "NEW_COMMUNITY_MESSAGE" },
    });
    assert.equal(carolChatNotifs.length, 0);

    // Bob reads the conversation -> grouped chat notification becomes read automatically
    await fetch(`${apiBase}/conversations/${clubChat.id}/read`, {
      method: "POST",
      headers: { Authorization: `Bearer ${bob.token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ lastReadSeq: 3 }),
    });
    const bobChatNotifAfterRead = await db.notification.findFirstOrThrow({
      where: { id: bobChatNotifs[0].id },
    });
    assert.ok(bobChatNotifAfterRead.readAt);

    // Remove Bob from private community -> historical notifications MUST mask protected club name & targetHref!
    await fetch(`${apiBase}/communities/${privClub.id}/members/${bobClubReq.membership.id}/remove`, {
      method: "POST",
      headers: { Authorization: `Bearer ${alice.token}` },
    });
    await processPendingNotificationEvents(db, { pushService: mockPush });

    const bobNotifsMasked = await readData<{
      items: Array<{
        id: string;
        type: string;
        title: string;
        body: string;
        targetHref: string | null;
        isResourceAccessible: boolean;
        createdAt: string;
      }>;
    }>(
      await fetch(`${apiBase}/account/notifications`, {
        headers: { Authorization: `Bearer ${bob.token}` },
      })
    );
    for (const item of bobNotifsMasked.items) {
      assert.ok(!item.title.includes("Secret Kalimpong Photographers"));
      assert.ok(!item.body.includes("Secret Kalimpong Photographers"));
      if (item.type === "POST_COMMENTED") {
        assert.equal(item.isResourceAccessible, false);
        assert.equal(item.targetHref, null);
      }
    }

    // 6. Recipient-only access, markAllRead cutoff, and retry/expired push cleanup
    const bobFirstNotif = bobNotifsMasked.items[0];
    assert.ok(bobFirstNotif);
    assert.equal(
      (await fetch(`${apiBase}/account/notifications/${bobFirstNotif.id}/read`, {
        method: "PATCH",
        headers: { Authorization: `Bearer ${carol.token}` },
      })).status,
      404
    );
    assert.equal(
      (await fetch(`${apiBase}/account/notifications/${bobFirstNotif.id}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${carol.token}` },
      })).status,
      404
    );

    const cutoff = bobFirstNotif.createdAt;
    await fetch(`${apiBase}/account/notifications/read-all`, {
      method: "PATCH",
      headers: { Authorization: `Bearer ${bob.token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ before: cutoff }),
    });
    const bobUnread = await readData<{ unreadCount: number }>(
      await fetch(`${apiBase}/account/notifications/unread-count`, {
        headers: { Authorization: `Bearer ${bob.token}` },
      })
    );
    assert.equal(bobUnread.unreadCount, 0);

    // Failed event retry + expired lease recovery + bounded FAILED state
    const badEvent = await db.notificationEvent.create({
      data: {
        eventType: "ACCOUNT_ESSENTIAL_NOTICE",
        payload: { invalidField: true },
        dedupKey: "bad-retry-test-1",
        status: "PROCESSING",
        leaseExpiresAt: new Date(Date.now() - 5000), // expired lease!
        attemptCount: 4,
      },
    });
    const retryRun = await processPendingNotificationEvents(db);
    assert.equal(retryRun.claimed, 1);
    assert.equal(retryRun.failed, 1);
    const badAfter = await db.notificationEvent.findUniqueOrThrow({ where: { id: badEvent.id } });
    assert.equal(badAfter.status, "FAILED");
    assert.equal(badAfter.attemptCount, 5);

    const pushFailureEvent = await db.notificationEvent.create({
      data: {
        eventType: "ACCOUNT_ESSENTIAL_NOTICE",
        payload: { recipientId: alice.id, noticeKey: "push-transport-failure" },
        dedupKey: "push-transport-failure",
      },
    });
    const pushFailure = await processPendingNotificationEvents(db, {
      pushService: { ...mockPush, async send() { throw Error("Transport failed"); } },
    });
    assert.equal(pushFailure.processed, 1);
    assert.equal(pushFailure.failed, 0);
    const finishedEvent = await db.notificationEvent.findUniqueOrThrow({ where: { id: pushFailureEvent.id } });
    assert.equal(finishedEvent.status, "PROCESSED");
    assert.equal(await db.notification.count({ where: { dedupKey: `${pushFailureEvent.dedupKey}:${alice.id}` } }), 1);

    // Expired push subscription cleanup on 410/404
    expiredEndpoints.add(validEndpoint);
    await db.notificationEvent.create({
      data: {
        eventType: "ACCOUNT_ESSENTIAL_NOTICE",
        payload: { recipientId: alice.id, noticeKey: "push-expire-check" },
        dedupKey: "push-expire-test-1",
      },
    });
    await processPendingNotificationEvents(db, { pushService: mockPush });
    const remainingSubs = await db.pushSubscription.count({ where: { id: aliceSub.id } });
    assert.equal(remainingSubs, 0);
  } finally {
    apiServer.closeAllConnections();
    fallbackServer.closeAllConnections();
    jwksServer.closeAllConnections();
    apiServer.close();
    fallbackServer.close();
    jwksServer.close();
    await db.$disconnect();
    await socket.stop();
    await pg.close();
  }
});

test("Neon Realtime server service seals notification signal capability", async () => {
  const testSecret = "nrt_live_1" + Buffer.alloc(32, 9).toString("base64url");
  const service = createNeonRealtimeService({
    url: "wss://realtime.example.neon.tech/v1",
    secret: testSecret,
    db: "neondb",
  });

  const userId = "33333333-3333-4333-8333-333333333333";
  const sealed = await service.sealNotificationSignal(userId);
  assert.ok(typeof sealed.capability === "string" && sealed.capability.length > 20);
  assert.ok(typeof sealed.queryFingerprint === "string" && sealed.queryFingerprint.length > 0);
  assert.ok(sealed.expiresAt > Date.now());
});
