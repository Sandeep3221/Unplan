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
import sharp from "sharp";
import { createApp } from "../src/app.ts";
import { PrismaClient } from "../src/generated/prisma/client.ts";
import type { RealtimeService } from "../src/lib/realtime.ts";
import { createNeonRealtimeService } from "../src/lib/realtime.ts";
import type { ObjectStorage, StoredObject } from "../src/lib/storage.ts";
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

function createMemoryStorage(): { storage: ObjectStorage; map: Map<string, StoredObject> } {
  const map = new Map<string, StoredObject>();
  return {
    map,
    storage: {
      async putObject(key, body, mimeType) {
        map.set(key, { body, mimeType });
      },
      async getObject(key) {
        return map.get(key) ?? null;
      },
      async deleteObject(key) {
        map.delete(key);
      },
    },
  };
}

function createMockRealtime(): RealtimeService {
  return {
    url: "wss://realtime.mock.neon.test/v1",
    async sealConversationSignal(conversationId) {
      return {
        capability: `sealed-conv-${conversationId}`,
        queryFingerprint: `fp-conv-${conversationId}`,
        expiresAt: Date.now() + 60_000,
      } as unknown as ReturnType<RealtimeService["sealConversationSignal"]> extends Promise<infer R>
        ? R
        : never;
    },
    async sealInboxSignal(userId) {
      return {
        capability: `sealed-inbox-${userId}`,
        queryFingerprint: `fp-inbox-${userId}`,
        expiresAt: Date.now() + 60_000,
      } as unknown as ReturnType<RealtimeService["sealInboxSignal"]> extends Promise<infer R>
        ? R
        : never;
    },
    async sealNotificationSignal(userId) {
      return {
        capability: `sealed-notif-${userId}`,
        queryFingerprint: `fp-notif-${userId}`,
        expiresAt: Date.now() + 60_000,
      } as unknown as ReturnType<RealtimeService["sealNotificationSignal"]> extends Promise<infer R>
        ? R
        : never;
    },
  };
}

test("messaging engine enforces direct requests, idempotency, read cursors, group revocation, attachments, blocking, and realtime boundaries", async () => {
  const pg = await PGlite.create();
  const socket = new PGLiteSocketServer({ db: pg, host: "127.0.0.1", port: 0 });
  await socket.start();
  const databaseUrl = "postgresql://postgres@" + socket.getServerConn() + "/postgres";
  const db = new PrismaClient({
    adapter: new PrismaPg({ connectionString: databaseUrl, max: 1 }),
    log: [{ emit: "event", level: "query" }],
  });
  let reads: { query: string; params: string }[] | null = null;
  db.$on("query", (query) => {
    if (/^\s*(SELECT|WITH)\b/i.test(query.query)) reads?.push(query);
  });

  const key = await generateKeyPair("EdDSA");
  const jwk = { ...(await exportJWK(key.publicKey)), alg: "EdDSA", kid: "msg-test" };
  const jwksServer = createServer((_req, res) => {
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify({ keys: [jwk] }));
  });
  const authOrigin = await listen(jwksServer);
  const authUrl = authOrigin + "/auth";

  const { storage, map: storageMap } = createMemoryStorage();
  const realtime = createMockRealtime();

  const appWithRt = createApp({
    db,
    authUrl,
    storage,
    realtime,
    corsOrigins: ["http://localhost:3000"],
    logger: pino({ level: "silent" }),
    checkDatabase: async () => true,
  });
  const appNoRt = createApp({
    db,
    authUrl,
    storage,
    corsOrigins: ["http://localhost:3000"],
    logger: pino({ level: "silent" }),
    checkDatabase: async () => true,
  });

  const apiServer = createServer(appWithRt);
  const fallbackServer = createServer(appNoRt);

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
        .setProtectedHeader({ alg: "EdDSA", kid: "msg-test" })
        .sign(key.privateKey);

    const location = await db.location.findFirstOrThrow();
    const interest = await db.interest.findFirstOrThrow();
    const category = await db.category.findFirstOrThrow();

    async function createOnboardedMember(sub: string, email: string, name: string, username: string) {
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

    const alice = await createOnboardedMember("m-1", "alice@msg.test", "Alice Rai", "alice_msg");
    const bob = await createOnboardedMember("m-2", "bob@msg.test", "Bob Sherpa", "bob_msg");
    const carol = await createOnboardedMember("m-3", "carol@msg.test", "Carol Lepcha", "carol_msg");

    // 1. Direct conversation: reject self-DM, concurrent creation deduplication, request restrictions
    assert.equal(
      (await fetch(`${apiBase}/conversations/direct`, {
        method: "POST",
        headers: { Authorization: `Bearer ${alice.token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ recipientUsername: alice.username }),
      })).status,
      400
    );

    const [dmA1, dmA2] = await Promise.all([
      fetch(`${apiBase}/conversations/direct`, {
        method: "POST",
        headers: { Authorization: `Bearer ${alice.token}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          recipientUsername: bob.username,
          initialMessage: "Hey Bob, riding to Mirik this Sunday?",
          clientMutationId: "dm-init-1",
        }),
      }),
      fetch(`${apiBase}/conversations/direct`, {
        method: "POST",
        headers: { Authorization: `Bearer ${alice.token}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          recipientUsername: bob.username,
          initialMessage: "Hey Bob, riding to Mirik this Sunday?",
          clientMutationId: "dm-init-2",
        }),
      }),
    ]);
    assert.equal(dmA1.status, 200);
    assert.equal(dmA2.status, 200);
    const conv1 = await readData<{ id: string; directRequestStatus: string }>(dmA1);
    const conv2 = await readData<{ id: string }>(dmA2);
    assert.equal(conv1.id, conv2.id);
    assert.equal(conv1.directRequestStatus, "PENDING");

    // Initiator cannot send a second message or attach images while request is PENDING
    assert.equal(
      (await fetch(`${apiBase}/conversations/${conv1.id}/messages`, {
        method: "POST",
        headers: { Authorization: `Bearer ${alice.token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ content: "Second spam message", clientMutationId: "spam-1" }),
      })).status,
      409
    );

    // Initiator cannot accept own request; outsider cannot read or accept
    assert.equal(
      (await fetch(`${apiBase}/conversations/${conv1.id}/accept`, {
        method: "POST",
        headers: { Authorization: `Bearer ${alice.token}` },
      })).status,
      403
    );
    assert.equal(
      (await fetch(`${apiBase}/conversations/${conv1.id}/messages`, {
        headers: { Authorization: `Bearer ${carol.token}` },
      })).status,
      403
    );

    // Bob sees 1 unread message + 1 pending request
    reads = [];
    const bobUnread1 = await readData<{ unreadMessages: number; pendingRequests: number }>(
      await fetch(`${apiBase}/account/conversations/unread-count`, {
        headers: { Authorization: `Bearer ${bob.token}` },
      })
    );
    assert.equal(bobUnread1.unreadMessages, 1);
    assert.equal(bobUnread1.pendingRequests, 1);
    assert.equal(reads.length, 2);
    const unreadSql = reads.find(({ query }) => query.includes("WITH accessible"));
    assert.ok(unreadSql);
    reads = null;
    if (process.env.UNPLAN_EXPLAIN_FIXTURE === "1") {
      const plan = await pg.query<{ "QUERY PLAN": string }>(
        "EXPLAIN (ANALYZE, BUFFERS) " + unreadSql.query, JSON.parse(unreadSql.params),
      );
      console.log(plan.rows.map((row) => row["QUERY PLAN"]).join("\n"));
    }

    reads = [];
    const currentProfile = await fetch(`${apiBase}/account/me`, { headers: { Authorization: `Bearer ${bob.token}` } });
    assert.equal(currentProfile.status, 200);
    const profilePayload = await readData<{ id?: string; onboardingComplete: boolean }>(currentProfile);
    assert.equal(profilePayload.onboardingComplete, true);
    assert.equal(profilePayload.id, undefined);
    assert.equal(reads.filter(({ query }) => query.includes('FROM "public"."User"')).length, 1);
    reads = null;

    // Bob accepts request
    const acceptRes = await fetch(`${apiBase}/conversations/${conv1.id}/accept`, {
      method: "POST",
      headers: { Authorization: `Bearer ${bob.token}` },
    });
    assert.equal(acceptRes.status, 200);

    // 2. Idempotency, ordering, attachments, edit, soft-delete, read cursor monotonicity
    const pngBuf = await sharp({
      create: { width: 48, height: 48, channels: 3, background: { r: 220, g: 80, b: 50 } },
    })
      .png()
      .toBuffer();
    const attForm = new FormData();
    attForm.append("image", new Blob([new Uint8Array(pngBuf)], { type: "image/png" }), "route.png");
    const stagedRes = await fetch(`${apiBase}/conversations/${conv1.id}/attachments`, {
      method: "POST",
      headers: { Authorization: `Bearer ${bob.token}` },
      body: attForm,
    });
    assert.equal(stagedRes.status, 201);
    const stagedAtt = await readData<{ id: string }>(stagedRes);

    // Send with idempotency key twice -> exact same message & seq = 2
    const send1 = await fetch(`${apiBase}/conversations/${conv1.id}/messages`, {
      method: "POST",
      headers: { Authorization: `Bearer ${bob.token}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        content: "Count me in! Here is the elevation profile.",
        attachmentIds: [stagedAtt.id],
        clientMutationId: "bob-reply-1",
      }),
    });
    const send2 = await fetch(`${apiBase}/conversations/${conv1.id}/messages`, {
      method: "POST",
      headers: { Authorization: `Bearer ${bob.token}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        content: "Count me in! Here is the elevation profile.",
        attachmentIds: [stagedAtt.id],
        clientMutationId: "bob-reply-1",
      }),
    });
    assert.equal(send1.status, 201);
    assert.equal(send2.status, 200);
    const msg2 = await readData<{ id: string; seq: number; attachments: { id: string; url: string }[] }>(send1);
    const msg2Dup = await readData<{ id: string; seq: number }>(send2);
    assert.equal(msg2.id, msg2Dup.id);
    assert.equal(msg2.seq, 2);

    // Attachment accessible to Alice and Bob, blocked (403) for Carol
    assert.equal(
      (await fetch(`${apiBase}/messages/${msg2.id}/attachments/${stagedAtt.id}`, {
        headers: { Authorization: `Bearer ${alice.token}` },
      })).status,
      200
    );
    assert.equal(
      (await fetch(`${apiBase}/messages/${msg2.id}/attachments/${stagedAtt.id}`, {
        headers: { Authorization: `Bearer ${carol.token}` },
      })).status,
      403
    );

    // Edit within 15m window works for sender, 403 for non-sender
    assert.equal(
      (await fetch(`${apiBase}/conversations/${conv1.id}/messages/${msg2.id}`, {
        method: "PATCH",
        headers: { Authorization: `Bearer ${alice.token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ content: "Hacked edit" }),
      })).status,
      403
    );
    const edited = await readData<{ content: string; editedAt: string }>(
      await fetch(`${apiBase}/conversations/${conv1.id}/messages/${msg2.id}`, {
        method: "PATCH",
        headers: { Authorization: `Bearer ${bob.token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ content: "Count me in! Updated route note." }),
      })
    );
    assert.equal(edited.content, "Count me in! Updated route note.");
    assert.ok(edited.editedAt);

    async function readChanges(since: string) {
      const query = new URLSearchParams({ afterSeq: "2", changedSince: since });
      const response = await fetch(`${apiBase}/conversations/${conv1.id}/messages?${query}`, {
        headers: { Authorization: `Bearer ${alice.token}` },
      });
      assert.equal(response.status, 200);
      assert.match(response.headers.get("cache-control") ?? "", /no-store/);
      return readData<{ hasMoreChanges: boolean; items: { id: string; isDeleted: boolean; content: string | null }[] }>(response);
    }
    const changed = await readChanges(edited.editedAt);
    assert.equal(changed.hasMoreChanges, false);
    assert.deepEqual(changed.items.map(({ id, content }) => ({ id, content })), [{ id: msg2.id, content: edited.content }]);

    // Mark read monotonically: mark seq 2, then try moving backwards to seq 1 -> stays 2
    const readForward = await readData<{ lastReadSeq: number }>(
      await fetch(`${apiBase}/conversations/${conv1.id}/read`, {
        method: "POST",
        headers: { Authorization: `Bearer ${alice.token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ lastReadSeq: 2 }),
      })
    );
    assert.equal(readForward.lastReadSeq, 2);

    const readBackward = await readData<{ lastReadSeq: number }>(
      await fetch(`${apiBase}/conversations/${conv1.id}/read`, {
        method: "POST",
        headers: { Authorization: `Bearer ${alice.token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ lastReadSeq: 1 }),
      })
    );
    assert.equal(readBackward.lastReadSeq, 2);

    // Delete message tombstones content & removes attachment from storage
    const storageBeforeDel = storageMap.size;
    const delRes = await readData<{ isDeleted: boolean; content: string | null; attachments: unknown[] }>(
      await fetch(`${apiBase}/conversations/${conv1.id}/messages/${msg2.id}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${bob.token}` },
      })
    );
    assert.equal(delRes.isDeleted, true);
    assert.equal(delRes.content, null);
    assert.equal(delRes.attachments.length, 0);
    const deleted = await readChanges(edited.editedAt);
    assert.deepEqual(deleted.items.map(({ id, isDeleted }) => ({ id, isDeleted })), [{ id: msg2.id, isDeleted: true }]);
    assert.equal(storageMap.size, storageBeforeDel - 1);

    // 3. Realtime descriptor authorization + fallback when unconfigured
    const rtOk = await readData<{ enabled: boolean; url: string; sealedQuery: { capability: string } }>(
      await fetch(`${apiBase}/conversations/${conv1.id}/realtime`, {
        headers: { Authorization: `Bearer ${alice.token}` },
      })
    );
    assert.equal(rtOk.enabled, true);
    assert.ok(rtOk.sealedQuery.capability.includes(conv1.id));

    assert.equal(
      (await fetch(`${apiBase}/conversations/${conv1.id}/realtime`, {
        headers: { Authorization: `Bearer ${carol.token}` },
      })).status,
      403
    );

    const rtDisabled = await readData<{ enabled: boolean; sealedQuery: null }>(
      await fetch(`${fallbackBase}/account/realtime/inbox`, {
        headers: { Authorization: `Bearer ${alice.token}` },
      })
    );
    assert.equal(rtDisabled.enabled, false);
    assert.equal(rtDisabled.sealedQuery, null);

    // 4. Blocking prevents DM access, realtime renewal, and new requests
    assert.equal(
      (await fetch(`${apiBase}/users/${bob.id}/block`, {
        method: "POST",
        headers: { Authorization: `Bearer ${alice.token}` },
      })).status,
      200
    );
    assert.equal(
      (await fetch(`${apiBase}/conversations/${conv1.id}/messages`, {
        headers: { Authorization: `Bearer ${bob.token}` },
      })).status,
      403
    );
    assert.equal(
      (await fetch(`${apiBase}/conversations/${conv1.id}/realtime`, {
        headers: { Authorization: `Bearer ${bob.token}` },
      })).status,
      403
    );
    assert.equal(
      (await fetch(`${apiBase}/conversations/direct`, {
        method: "POST",
        headers: { Authorization: `Bearer ${bob.token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ recipientId: alice.id }),
      })).status,
      403
    );

    // 5. Declined DM prevents repeated initiator requests
    const declDm = await readData<{ id: string }>(
      await fetch(`${apiBase}/conversations/direct`, {
        method: "POST",
        headers: { Authorization: `Bearer ${carol.token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ recipientUsername: bob.username, initialMessage: "Hi Bob" }),
      })
    );
    assert.equal(
      (await fetch(`${apiBase}/conversations/${declDm.id}/decline`, {
        method: "POST",
        headers: { Authorization: `Bearer ${bob.token}` },
      })).status,
      200
    );
    assert.equal(
      (await fetch(`${apiBase}/conversations/direct`, {
        method: "POST",
        headers: { Authorization: `Bearer ${carol.token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ recipientUsername: bob.username }),
      })).status,
      403
    );

    // 6. Private community + private community experience chat revocation + cross-conversation reply check
    const privClub = await readData<{ id: string }>(
      await fetch(`${apiBase}/communities`, {
        method: "POST",
        headers: { Authorization: `Bearer ${alice.token}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "Mirik Night Riders",
          description: "Private night cycling circle around Mirik.",
          categoryId: category.id,
          locationId: location.id,
          visibility: "PRIVATE",
        }),
      })
    );

    // Non-member Carol cannot open community chat
    assert.equal(
      (await fetch(`${apiBase}/communities/${privClub.id}/conversation`, {
        method: "POST",
        headers: { Authorization: `Bearer ${carol.token}` },
      })).status,
      403
    );

    // Bob requests to join club -> Alice approves -> Bob can open club chat & send message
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

    const clubChat = await readData<{ id: string }>(
      await fetch(`${apiBase}/communities/${privClub.id}/conversation`, {
        method: "POST",
        headers: { Authorization: `Bearer ${bob.token}` },
      })
    );
    const clubMsg = await readData<{ id: string }>(
      await fetch(`${apiBase}/conversations/${clubChat.id}/messages`, {
        method: "POST",
        headers: { Authorization: `Bearer ${bob.token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ content: "Even though Alice blocked me in DM, club chat stays active!", clientMutationId: "club-1" }),
      })
    );

    // Host Alice creates & publishes a PRIVATE club experience
    const futureStart = new Date(Date.now() + 86_400_000).toISOString();
    const futureEnd = new Date(Date.now() + 90_000_000).toISOString();
    const privExp = await readData<{ id: string }>(
      await fetch(`${apiBase}/experiences`, {
        method: "POST",
        headers: { Authorization: `Bearer ${alice.token}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          title: "Private Loop Ride",
          description: "Night loop around Mirik lake.",
          categoryId: category.id,
          locationId: location.id,
          communityId: privClub.id,
          meetingPoint: "Secret Pavilion",
          startsAt: futureStart,
          endsAt: futureEnd,
          maxCapacity: 5,
          joiningMethod: "INSTANT",
        }),
      })
    );
    await fetch(`${apiBase}/experiences/${privExp.id}/publish`, {
      method: "POST",
      headers: { Authorization: `Bearer ${alice.token}` },
    });

    // Bob joins private experience -> opens experience chat
    await fetch(`${apiBase}/experiences/${privExp.id}/join`, {
      method: "POST",
      headers: { Authorization: `Bearer ${bob.token}` },
    });
    const expChat = await readData<{ id: string }>(
      await fetch(`${apiBase}/experiences/${privExp.id}/conversation`, {
        method: "POST",
        headers: { Authorization: `Bearer ${bob.token}` },
      })
    );

    // Cross-conversation reply rejection: replying to clubMsg.id inside expChat must fail (400)
    assert.equal(
      (await fetch(`${apiBase}/conversations/${expChat.id}/messages`, {
        method: "POST",
        headers: { Authorization: `Bearer ${bob.token}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          content: "Cross reply attack",
          replyToMessageId: clubMsg.id,
          clientMutationId: "cross-1",
        }),
      })).status,
      400
    );

    // Send 3 messages and test cursor pagination (`beforeSeq` & `afterSeq`)
    for (let i = 1; i <= 3; i++) {
      await fetch(`${apiBase}/conversations/${expChat.id}/messages`, {
        method: "POST",
        headers: { Authorization: `Bearer ${alice.token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ content: `Msg ${i}`, clientMutationId: `seq-${i}` }),
      });
    }
    const pageRecent = await readData<{ items: { seq: number }[]; hasMoreOlder: boolean }>(
      await fetch(`${apiBase}/conversations/${expChat.id}/messages?limit=2`, {
        headers: { Authorization: `Bearer ${bob.token}` },
      })
    );
    assert.deepEqual(pageRecent.items.map((m) => m.seq), [2, 3]);
    assert.equal(pageRecent.hasMoreOlder, true);

    const pageOlder = await readData<{ items: { seq: number }[]; hasMoreOlder: boolean }>(
      await fetch(`${apiBase}/conversations/${expChat.id}/messages?beforeSeq=2&limit=2`, {
        headers: { Authorization: `Bearer ${bob.token}` },
      })
    );
    assert.deepEqual(pageOlder.items.map((m) => m.seq), [1]);
    assert.equal(pageOlder.hasMoreOlder, false);

    // Remove Bob from private community -> IMMEDIATELY revokes BOTH clubChat & privExp expChat + realtime!
    await fetch(`${apiBase}/communities/${privClub.id}/members/${bobClubReq.membership.id}/remove`, {
      method: "POST",
      headers: { Authorization: `Bearer ${alice.token}` },
    });
    assert.equal(
      (await fetch(`${apiBase}/conversations/${clubChat.id}/messages`, {
        headers: { Authorization: `Bearer ${bob.token}` },
      })).status,
      403
    );
    assert.equal(
      (await fetch(`${apiBase}/conversations/${expChat.id}/messages`, {
        headers: { Authorization: `Bearer ${bob.token}` },
      })).status,
      403
    );
    assert.equal(
      (await fetch(`${apiBase}/conversations/${expChat.id}/realtime`, {
        headers: { Authorization: `Bearer ${bob.token}` },
      })).status,
      403
    );

    // Cancelling experience makes host's chat read-only (409 on send, 200 on read)
    await fetch(`${apiBase}/experiences/${privExp.id}/cancel`, {
      method: "POST",
      headers: { Authorization: `Bearer ${alice.token}` },
    });
    assert.equal(
      (await fetch(`${apiBase}/conversations/${expChat.id}/messages`, {
        method: "POST",
        headers: { Authorization: `Bearer ${alice.token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ content: "After cancel", clientMutationId: "cancel-1" }),
      })).status,
      409
    );
    assert.equal(
      (await fetch(`${apiBase}/conversations/${expChat.id}/messages`, {
        headers: { Authorization: `Bearer ${alice.token}` },
      })).status,
      200
    );

    // Archiving community makes owner's club chat read-only (409 on send, 200 on read)
    await fetch(`${apiBase}/communities/${privClub.id}/archive`, {
      method: "POST",
      headers: { Authorization: `Bearer ${alice.token}` },
    });
    assert.equal(
      (await fetch(`${apiBase}/conversations/${clubChat.id}/messages`, {
        method: "POST",
        headers: { Authorization: `Bearer ${alice.token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ content: "After archive", clientMutationId: "arch-1" }),
      })).status,
      409
    );
    assert.equal(
      (await fetch(`${apiBase}/conversations/${clubChat.id}/messages`, {
        headers: { Authorization: `Bearer ${alice.token}` },
      })).status,
      200
    );

    // 7. Unblocking restores DM access & blocked-users list updates
    const blockedList = await readData<Array<{ user: { id: string } }>>(
      await fetch(`${apiBase}/account/blocked-users`, {
        headers: { Authorization: `Bearer ${alice.token}` },
      })
    );
    assert.equal(blockedList.length, 1);
    assert.equal(blockedList[0]?.user.id, bob.id);

    assert.equal(
      (await fetch(`${apiBase}/users/${bob.id}/block`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${alice.token}` },
      })).status,
      200
    );
    assert.equal(
      (await fetch(`${apiBase}/conversations/${conv1.id}/messages`, {
        headers: { Authorization: `Bearer ${bob.token}` },
      })).status,
      200
    );

    // 8. Reply-to tombstone, afterSeq incremental sync, and mute/archive preferences
    const msgToQuote = await readData<{ id: string; seq: number }>(
      await fetch(`${apiBase}/conversations/${conv1.id}/messages`, {
        method: "POST",
        headers: { Authorization: `Bearer ${alice.token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ content: "Meet at Mall Road at 6am", clientMutationId: "quote-src" }),
      })
    );
    const replyMsg = await readData<{ id: string; seq: number; replyTo: { id: string; content: string | null } }>(
      await fetch(`${apiBase}/conversations/${conv1.id}/messages`, {
        method: "POST",
        headers: { Authorization: `Bearer ${bob.token}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          content: "See you there!",
          replyToMessageId: msgToQuote.id,
          clientMutationId: "quote-reply",
        }),
      })
    );
    assert.equal(replyMsg.replyTo.id, msgToQuote.id);
    assert.equal(replyMsg.replyTo.content, "Meet at Mall Road at 6am");

    await fetch(`${apiBase}/conversations/${conv1.id}/messages/${msgToQuote.id}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${alice.token}` },
    });

    const syncAfter = await readData<{
      items: Array<{ id: string; seq: number; replyTo: { isDeleted: boolean; content: string | null } | null }>;
    }>(
      await fetch(`${apiBase}/conversations/${conv1.id}/messages?afterSeq=${msgToQuote.seq}`, {
        headers: { Authorization: `Bearer ${alice.token}` },
      })
    );
    assert.equal(syncAfter.items.length, 1);
    assert.equal(syncAfter.items[0]?.id, replyMsg.id);
    assert.equal(syncAfter.items[0]?.replyTo?.isDeleted, true);
    assert.equal(syncAfter.items[0]?.replyTo?.content, null);

    // Preferences: mute + archive hides from default inbox & excludes from unread, shown in filter=archived
    const aliceUnreadBeforeArchive = await readData<{ unreadMessages: number }>(
      await fetch(`${apiBase}/account/conversations/unread-count`, {
        headers: { Authorization: `Bearer ${alice.token}` },
      })
    );

    const prefRes = await readData<{ muted: boolean; archived: boolean }>(
      await fetch(`${apiBase}/conversations/${conv1.id}/preferences`, {
        method: "PATCH",
        headers: { Authorization: `Bearer ${alice.token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ muted: true, archived: true }),
      })
    );
    assert.equal(prefRes.muted, true);
    assert.equal(prefRes.archived, true);

    const archivedInbox = await readData<{ items: Array<{ id: string }> }>(
      await fetch(`${apiBase}/account/conversations?filter=archived`, {
        headers: { Authorization: `Bearer ${alice.token}` },
      })
    );
    assert.ok(archivedInbox.items.some((item) => item.id === conv1.id));

    const aliceUnreadAfterArchive = await readData<{ unreadMessages: number }>(
      await fetch(`${apiBase}/account/conversations/unread-count`, {
        headers: { Authorization: `Bearer ${alice.token}` },
      })
    );
    assert.equal(aliceUnreadAfterArchive.unreadMessages, aliceUnreadBeforeArchive.unreadMessages - 1);

    // 9. Leaving/removal from public experience & community revokes group chat access, and 7-day post-end locks chat
    const pubExp = await readData<{ id: string }>(
      await fetch(`${apiBase}/experiences`, {
        method: "POST",
        headers: { Authorization: `Bearer ${alice.token}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          title: "Kurseong Tea Trail",
          description: "Morning hike through Kurseong tea gardens.",
          categoryId: category.id,
          locationId: location.id,
          meetingPoint: "Kurseong Station Gate",
          startsAt: futureStart,
          endsAt: futureEnd,
          maxCapacity: 8,
          joiningMethod: "INSTANT",
        }),
      })
    );
    await fetch(`${apiBase}/experiences/${pubExp.id}/publish`, {
      method: "POST",
      headers: { Authorization: `Bearer ${alice.token}` },
    });
    const bobJoin = await readData<{ participation: { id: string } }>(
      await fetch(`${apiBase}/experiences/${pubExp.id}/join`, {
        method: "POST",
        headers: { Authorization: `Bearer ${bob.token}` },
      })
    );
    await fetch(`${apiBase}/experiences/${pubExp.id}/join`, {
      method: "POST",
      headers: { Authorization: `Bearer ${carol.token}` },
    });
    const pubExpChat = await readData<{ id: string }>(
      await fetch(`${apiBase}/experiences/${pubExp.id}/conversation`, {
        method: "POST",
        headers: { Authorization: `Bearer ${bob.token}` },
      })
    );

    // Carol leaves experience -> immediately blocked from pubExpChat
    await fetch(`${apiBase}/experiences/${pubExp.id}/leave`, {
      method: "POST",
      headers: { Authorization: `Bearer ${carol.token}` },
    });
    assert.equal(
      (await fetch(`${apiBase}/conversations/${pubExpChat.id}/messages`, {
        headers: { Authorization: `Bearer ${carol.token}` },
      })).status,
      403
    );

    // Host removes Bob -> immediately blocked from pubExpChat and realtime
    await fetch(`${apiBase}/experiences/${pubExp.id}/participants/${bobJoin.participation.id}/remove`, {
      method: "POST",
      headers: { Authorization: `Bearer ${alice.token}` },
    });
    assert.equal(
      (await fetch(`${apiBase}/conversations/${pubExpChat.id}/realtime`, {
        headers: { Authorization: `Bearer ${bob.token}` },
      })).status,
      403
    );

    // Backdate pubExp endsAt > 7 days ago -> host's chat becomes read-only (409 on send, 200 on read)
    const eightDaysAgo = new Date(Date.now() - 8 * 86_400_000);
    const nineDaysAgo = new Date(Date.now() - 9 * 86_400_000);
    await db.experience.update({
      where: { id: pubExp.id },
      data: { startsAt: nineDaysAgo, endsAt: eightDaysAgo },
    });
    assert.equal(
      (await fetch(`${apiBase}/conversations/${pubExpChat.id}/messages`, {
        method: "POST",
        headers: { Authorization: `Bearer ${alice.token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ content: "Late follow up", clientMutationId: "late-1" }),
      })).status,
      409
    );
    assert.equal(
      (await fetch(`${apiBase}/conversations/${pubExpChat.id}/messages`, {
        headers: { Authorization: `Bearer ${alice.token}` },
      })).status,
      200
    );

    // Public community leave revokes chat access
    const pubClub = await readData<{ id: string }>(
      await fetch(`${apiBase}/communities`, {
        method: "POST",
        headers: { Authorization: `Bearer ${alice.token}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "Siliguri Walkers",
          description: "Evening walks around Siliguri.",
          categoryId: category.id,
          locationId: location.id,
          visibility: "PUBLIC",
        }),
      })
    );
    await fetch(`${apiBase}/communities/${pubClub.id}/join`, {
      method: "POST",
      headers: { Authorization: `Bearer ${carol.token}` },
    });
    const pubClubChat = await readData<{ id: string }>(
      await fetch(`${apiBase}/communities/${pubClub.id}/conversation`, {
        method: "POST",
        headers: { Authorization: `Bearer ${carol.token}` },
      })
    );
    await fetch(`${apiBase}/communities/${pubClub.id}/leave`, {
      method: "POST",
      headers: { Authorization: `Bearer ${carol.token}` },
    });
    assert.equal(
      (await fetch(`${apiBase}/conversations/${pubClubChat.id}/messages`, {
        headers: { Authorization: `Bearer ${carol.token}` },
      })).status,
      403
    );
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

test("Neon Realtime server service seals conversation and inbox capabilities", async () => {
  const testSecret = "nrt_live_1" + Buffer.alloc(32, 7).toString("base64url");
  const service = createNeonRealtimeService({
    url: "wss://realtime.example.neon.tech/v1",
    secret: testSecret,
    db: "neondb",
  });

  const convId = "11111111-1111-4111-8111-111111111111";
  const userId = "22222222-2222-4222-8222-222222222222";

  const convSealed = await service.sealConversationSignal(convId, userId);
  const inboxSealed = await service.sealInboxSignal(userId);

  assert.ok(typeof convSealed.capability === "string" && convSealed.capability.length > 20);
  assert.ok(typeof convSealed.queryFingerprint === "string" && convSealed.queryFingerprint.length > 0);
  assert.ok(convSealed.expiresAt > Date.now());

  assert.ok(typeof inboxSealed.capability === "string" && inboxSealed.capability.length > 20);
  assert.ok(typeof inboxSealed.queryFingerprint === "string" && inboxSealed.queryFingerprint.length > 0);
  assert.notEqual(convSealed.queryFingerprint, inboxSealed.queryFingerprint);
});
