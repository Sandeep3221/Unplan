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

test("communities engine enforces membership roles, private isolation, feed permissions, storage, archive, and experience visibility", async () => {
  const pg = await PGlite.create();
  const socket = new PGLiteSocketServer({ db: pg, host: "127.0.0.1", port: 0 });
  await socket.start();
  const databaseUrl = "postgresql://postgres@" + socket.getServerConn() + "/postgres";
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: databaseUrl, max: 1 }) });

  const key = await generateKeyPair("EdDSA");
  const jwk = { ...(await exportJWK(key.publicKey)), alg: "EdDSA", kid: "comm-test" };
  const jwksServer = createServer((_req, res) => {
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify({ keys: [jwk] }));
  });
  const authOrigin = await listen(jwksServer);
  const authUrl = authOrigin + "/auth";

  const { storage, map: storageMap } = createMemoryStorage();
  const app = createApp({
    db,
    authUrl,
    storage,
    corsOrigins: ["http://localhost:3000"],
    logger: pino({ level: "silent" }),
    checkDatabase: async () => true,
  });
  const apiServer = createServer(app);

  try {
    const apiBase = (await listen(apiServer)) + "/api/v1";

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
        .setProtectedHeader({ alg: "EdDSA", kid: "comm-test" })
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

    const owner = await createOnboardedMember("c-o", "owner@test.local", "Owner Tara", "owner_tara");
    const mod = await createOnboardedMember("c-m", "mod@test.local", "Mod Kiran", "mod_kiran");
    const member = await createOnboardedMember("c-u1", "mem@test.local", "Member Nima", "member_nima");
    const outsider = await createOnboardedMember("c-u2", "out@test.local", "Outsider Pemba", "outsider_pemba");

    // 1. Create PUBLIC community -> atomic OWNER membership
    const pubRes = await fetch(`${apiBase}/communities`, {
      method: "POST",
      headers: { Authorization: `Bearer ${owner.token}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Kalimpong Trail Riders",
        description: "Weekend cycling and dirt track rides around Kalimpong.",
        categoryId: category.id,
        locationId: location.id,
        visibility: "PUBLIC",
        guidelines: "Wear a helmet and carry water.",
      }),
    });
    assert.equal(pubRes.status, 201);
    const pubComm = await readData<{
      id: string;
      slug: string;
      myRole: string;
      myMembershipStatus: string;
      activeMemberCount: number;
    }>(pubRes);
    assert.equal(pubComm.myRole, "OWNER");
    assert.equal(pubComm.myMembershipStatus, "ACTIVE");
    assert.equal(pubComm.activeMemberCount, 1);

    // Owner cannot leave
    const ownerLeave = await fetch(`${apiBase}/communities/${pubComm.id}/leave`, {
      method: "POST",
      headers: { Authorization: `Bearer ${owner.token}` },
    });
    assert.equal(ownerLeave.status, 409);

    // Member joins public community instantly, leaves, and rejoins
    const mJoin1 = await fetch(`${apiBase}/communities/${pubComm.id}/join`, {
      method: "POST",
      headers: { Authorization: `Bearer ${member.token}` },
    });
    assert.equal(mJoin1.status, 200);
    assert.equal((await readData<{ membership: { status: string } }>(mJoin1)).membership.status, "ACTIVE");

    const mLeave = await fetch(`${apiBase}/communities/${pubComm.id}/leave`, {
      method: "POST",
      headers: { Authorization: `Bearer ${member.token}` },
    });
    assert.equal(mLeave.status, 200);

    const mRejoin = await fetch(`${apiBase}/communities/${pubComm.id}/join`, {
      method: "POST",
      headers: { Authorization: `Bearer ${member.token}` },
    });
    assert.equal(mRejoin.status, 200);

    // 2. Create PRIVATE community & test privacy isolation + approval flow + role hierarchy
    const privRes = await fetch(`${apiBase}/communities`, {
      method: "POST",
      headers: { Authorization: `Bearer ${owner.token}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Secret Acoustic Circle",
        description: "Intimate acoustic jam sessions in Darjeeling hills.",
        categoryId: category.id,
        locationId: location.id,
        visibility: "PRIVATE",
        guidelines: "Private indoor studio location shared after approval.",
      }),
    });
    assert.equal(privRes.status, 201);
    const privComm = await readData<{ id: string; slug: string }>(privRes);

    // Non-member sees limited preview only; posts/members are 403
    const outsiderPreview = await fetch(`${apiBase}/communities/${privComm.slug}`, {
      headers: { Authorization: `Bearer ${outsider.token}` },
    });
    assert.equal(outsiderPreview.status, 200);
    const previewJson = await readData<{ isPreviewOnly: boolean; guidelines: string | null; owner: unknown }>(
      outsiderPreview
    );
    assert.equal(previewJson.isPreviewOnly, true);
    assert.equal(previewJson.guidelines, null);
    assert.equal(previewJson.owner, null);

    assert.equal(
      (await fetch(`${apiBase}/communities/${privComm.id}/posts`, {
        headers: { Authorization: `Bearer ${outsider.token}` },
      })).status,
      403
    );
    assert.equal(
      (await fetch(`${apiBase}/communities/${privComm.id}/members`, {
        headers: { Authorization: `Bearer ${outsider.token}` },
      })).status,
      403
    );

    // Mod requests to join private club -> PENDING -> still cannot read posts/members
    const modReq = await fetch(`${apiBase}/communities/${privComm.id}/join`, {
      method: "POST",
      headers: { Authorization: `Bearer ${mod.token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ message: "I play acoustic guitar!" }),
    });
    assert.equal(modReq.status, 200);
    const modMembershipId = (await readData<{ membership: { id: string; status: string } }>(modReq)).membership.id;
    assert.equal(
      (await fetch(`${apiBase}/communities/${privComm.id}/posts`, {
        headers: { Authorization: `Bearer ${mod.token}` },
      })).status,
      403
    );

    // Outsider cannot approve requests
    assert.equal(
      (await fetch(`${apiBase}/communities/${privComm.id}/members/${modMembershipId}/approve`, {
        method: "POST",
        headers: { Authorization: `Bearer ${outsider.token}` },
      })).status,
      403
    );

    // Owner approves mod and promotes to MODERATOR; mod cannot promote self to OWNER
    assert.equal(
      (await fetch(`${apiBase}/communities/${privComm.id}/members/${modMembershipId}/approve`, {
        method: "POST",
        headers: { Authorization: `Bearer ${owner.token}` },
      })).status,
      200
    );
    assert.equal(
      (await fetch(`${apiBase}/communities/${privComm.id}/members/${modMembershipId}/role`, {
        method: "PATCH",
        headers: { Authorization: `Bearer ${owner.token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ role: "MODERATOR" }),
      })).status,
      200
    );
    // Privilege escalation blocked
    assert.equal(
      (await fetch(`${apiBase}/communities/${privComm.id}/members/${modMembershipId}/role`, {
        method: "PATCH",
        headers: { Authorization: `Bearer ${mod.token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ role: "MEMBER" }),
      })).status,
      403
    );

    // Member joins private club -> Moderator approves -> Member is ACTIVE
    const memReq = await fetch(`${apiBase}/communities/${privComm.id}/join`, {
      method: "POST",
      headers: { Authorization: `Bearer ${member.token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ message: "Vocalist here." }),
    });
    const memMembershipId = (await readData<{ membership: { id: string } }>(memReq)).membership.id;
    assert.equal(
      (await fetch(`${apiBase}/communities/${privComm.id}/members/${memMembershipId}/approve`, {
        method: "POST",
        headers: { Authorization: `Bearer ${mod.token}` },
      })).status,
      200
    );

    // Outsider requests and is REJECTED -> cannot rejoin
    const outReq = await fetch(`${apiBase}/communities/${privComm.id}/join`, {
      method: "POST",
      headers: { Authorization: `Bearer ${outsider.token}` },
    });
    const outMembershipId = (await readData<{ membership: { id: string } }>(outReq)).membership.id;
    assert.equal(
      (await fetch(`${apiBase}/communities/${privComm.id}/members/${outMembershipId}/reject`, {
        method: "POST",
        headers: { Authorization: `Bearer ${mod.token}` },
      })).status,
      200
    );
    assert.equal(
      (await fetch(`${apiBase}/communities/${privComm.id}/join`, {
        method: "POST",
        headers: { Authorization: `Bearer ${outsider.token}` },
      })).status,
      403
    );

    // 3. Feed permissions, photo upload isolation, likes deduplication, and moderation hierarchy
    // Ordinary member CANNOT create announcement or pin post
    assert.equal(
      (await fetch(`${apiBase}/communities/${privComm.id}/posts`, {
        method: "POST",
        headers: { Authorization: `Bearer ${member.token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ content: "Fake announcement", type: "ANNOUNCEMENT", isPinned: true }),
      })).status,
      403
    );

    // Owner publishes pinned announcement
    const ownerPostRes = await fetch(`${apiBase}/communities/${privComm.id}/posts`, {
      method: "POST",
      headers: { Authorization: `Bearer ${owner.token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ content: "Welcome to our studio!", type: "ANNOUNCEMENT", isPinned: true }),
    });
    assert.equal(ownerPostRes.status, 201);
    const ownerPost = await readData<{ id: string }>(ownerPostRes);

    // Moderator CANNOT delete Owner's post
    assert.equal(
      (await fetch(`${apiBase}/communities/${privComm.id}/posts/${ownerPost.id}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${mod.token}` },
      })).status,
      403
    );

    // Member creates discussion post + uploads photo to private club
    const memPostRes = await fetch(`${apiBase}/communities/${privComm.id}/posts`, {
      method: "POST",
      headers: { Authorization: `Bearer ${member.token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ content: "Acoustic guitar tuned up." }),
    });
    assert.equal(memPostRes.status, 201);
    const memPost = await readData<{ id: string }>(memPostRes);

    const pngBuf = await sharp({
      create: { width: 64, height: 64, channels: 3, background: { r: 200, g: 60, b: 40 } },
    })
      .png()
      .toBuffer();
    const form = new FormData();
    form.append("image", new Blob([new Uint8Array(pngBuf)], { type: "image/png" }), "jam.png");
    const mediaUpload = await fetch(`${apiBase}/communities/${privComm.id}/posts/${memPost.id}/media`, {
      method: "PUT",
      headers: { Authorization: `Bearer ${member.token}` },
      body: form,
    });
    assert.equal(mediaUpload.status, 200);
    assert.ok(storageMap.size >= 1);

    // Private post image blocked for outsider, allowed for active member
    assert.equal(
      (await fetch(`${apiBase}/communities/${privComm.id}/posts/${memPost.id}/media`)).status,
      403
    );
    assert.equal(
      (await fetch(`${apiBase}/communities/${privComm.id}/posts/${memPost.id}/media`, {
        headers: { Authorization: `Bearer ${outsider.token}` },
      })).status,
      403
    );
    assert.equal(
      (await fetch(`${apiBase}/communities/${privComm.id}/posts/${memPost.id}/media`, {
        headers: { Authorization: `Bearer ${mod.token}` },
      })).status,
      200
    );

    // Duplicate likes prevented
    const like1 = await readData<{ likeCount: number }>(
      await fetch(`${apiBase}/communities/${privComm.id}/posts/${memPost.id}/like`, {
        method: "POST",
        headers: { Authorization: `Bearer ${mod.token}` },
      })
    );
    const like2 = await readData<{ likeCount: number }>(
      await fetch(`${apiBase}/communities/${privComm.id}/posts/${memPost.id}/like`, {
        method: "POST",
        headers: { Authorization: `Bearer ${mod.token}` },
      })
    );
    assert.equal(like1.likeCount, 1);
    assert.equal(like2.likeCount, 1);

    // Comment created & moderator deletes ordinary member post -> storage object cleaned up
    const commentRes = await fetch(`${apiBase}/communities/${privComm.id}/posts/${memPost.id}/comments`, {
      method: "POST",
      headers: { Authorization: `Bearer ${mod.token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ content: "See you Saturday!" }),
    });
    assert.equal(commentRes.status, 201);
    const storageBeforeDelete = storageMap.size;
    assert.equal(
      (await fetch(`${apiBase}/communities/${privComm.id}/posts/${memPost.id}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${mod.token}` },
      })).status,
      200
    );
    assert.equal(storageMap.size, storageBeforeDelete - 1);

    // 4. Community Experience Engine isolation + independent regression
    const futureStart = new Date(Date.now() + 86_400_000).toISOString();
    const futureEnd = new Date(Date.now() + 90_000_000).toISOString();

    const clubCoverUrl = `${apiBase}/communities/${privComm.id}/cover`;
    const clubCover = new FormData();
    clubCover.append("image", new Blob([new Uint8Array(pngBuf)], { type: "image/png" }), "cover.png");
    const uploadedClubCover = await fetch(clubCoverUrl, {
      method: "PUT",
      headers: { Authorization: `Bearer ${owner.token}` },
      body: clubCover,
    });
    assert.equal(uploadedClubCover.status, 200);
    assert.equal((await fetch(clubCoverUrl)).status, 404);
    const memberClubCover = await fetch(clubCoverUrl, { headers: { Authorization: `Bearer ${member.token}` } });
    assert.equal(memberClubCover.status, 200);
    assert.match(memberClubCover.headers.get("cache-control") ?? "", /no-store/);

    // Ordinary member CANNOT host an experience for a community
    assert.equal(
      (await fetch(`${apiBase}/experiences`, {
        method: "POST",
        headers: { Authorization: `Bearer ${member.token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ title: "Unauthorized club event", communityId: privComm.id }),
      })).status,
      403
    );

    // Moderator hosts & publishes a PRIVATE community experience with cover photo
    const privExpDraft = await readData<{ id: string; slug: string }>(
      await fetch(`${apiBase}/experiences`, {
        method: "POST",
        headers: { Authorization: `Bearer ${mod.token}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          title: "Private Rooftop Jam",
          description: "Private session for approved members only.",
          categoryId: category.id,
          locationId: location.id,
          communityId: privComm.id,
          meetingPoint: "Top Floor Acoustic Studio",
          startsAt: futureStart,
          endsAt: futureEnd,
          maxCapacity: 8,
          joiningMethod: "INSTANT",
        }),
      })
    );

    const expCoverForm = new FormData();
    expCoverForm.append("cover", new Blob([new Uint8Array(pngBuf)], { type: "image/png" }), "cover.png");
    assert.equal(
      (await fetch(`${apiBase}/experiences/${privExpDraft.id}/cover`, {
        method: "PUT",
        headers: { Authorization: `Bearer ${mod.token}` },
        body: expCoverForm,
      })).status,
      200
    );
    assert.equal(
      (await fetch(`${apiBase}/experiences/${privExpDraft.id}/publish`, {
        method: "POST",
        headers: { Authorization: `Bearer ${mod.token}` },
      })).status,
      200
    );

    // Independent public experience works as before
    const indExp = await readData<{ id: string; slug: string }>(
      await fetch(`${apiBase}/experiences`, {
        method: "POST",
        headers: { Authorization: `Bearer ${mod.token}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          title: "Public Sunrise Walk",
          description: "Open walk along Observatory Hill.",
          categoryId: category.id,
          locationId: location.id,
          meetingPoint: "Mall Road Gate",
          startsAt: futureStart,
          endsAt: futureEnd,
          maxCapacity: 15,
          joiningMethod: "INSTANT",
        }),
      })
    );
    assert.equal(
      (await fetch(`${apiBase}/experiences/${indExp.id}/publish`, {
        method: "POST",
        headers: { Authorization: `Bearer ${mod.token}` },
      })).status,
      200
    );

    // Private community experience hidden from outsider across detail, cover, discovery, join, save, and host profile
    assert.equal(
      (await fetch(`${apiBase}/experiences/${privExpDraft.slug}`, {
        headers: { Authorization: `Bearer ${outsider.token}` },
      })).status,
      404
    );
    assert.equal(
      (await fetch(`${apiBase}/experiences/${privExpDraft.id}/cover`, {
        headers: { Authorization: `Bearer ${outsider.token}` },
      })).status,
      404
    );
    assert.equal(
      (await fetch(`${apiBase}/experiences/${privExpDraft.id}/join`, {
        method: "POST",
        headers: { Authorization: `Bearer ${outsider.token}` },
      })).status,
      404
    );
    assert.equal(
      (await fetch(`${apiBase}/experiences/${privExpDraft.id}/save`, {
        method: "POST",
        headers: { Authorization: `Bearer ${outsider.token}` },
      })).status,
      404
    );

    const anonList = await readData<{ items: { id: string }[] }>(await fetch(`${apiBase}/experiences`));
    assert.equal(anonList.items.some((e) => e.id === privExpDraft.id), false);
    assert.equal(anonList.items.some((e) => e.id === indExp.id), true);

    const modPublicProfile = await readData<{
      hostedExperiences: { id: string }[];
      publicCommunities: { id: string }[];
    }>(await fetch(`${apiBase}/users/${mod.username}`));
    assert.equal(modPublicProfile.hostedExperiences.some((e) => e.id === privExpDraft.id), false);
    assert.equal(modPublicProfile.hostedExperiences.some((e) => e.id === indExp.id), true);
    assert.equal(modPublicProfile.publicCommunities.some((c) => c.id === privComm.id), false);

    // Member (ACTIVE in private club) CAN view, cover, discover, and join private club experience
    assert.equal(
      (await fetch(`${apiBase}/experiences/${privExpDraft.slug}`, {
        headers: { Authorization: `Bearer ${member.token}` },
      })).status,
      200
    );
    assert.equal(
      (await fetch(`${apiBase}/experiences/${privExpDraft.id}/cover`, {
        headers: { Authorization: `Bearer ${member.token}` },
      })).status,
      200
    );
    assert.equal(
      (await fetch(`${apiBase}/experiences/${privExpDraft.id}/join`, {
        method: "POST",
        headers: { Authorization: `Bearer ${member.token}` },
      })).status,
      200
    );

    const memberRow = await db.communityMember.findUniqueOrThrow({
      where: { communityId_userId: { communityId: privComm.id, userId: member.id } },
    });
    const removed = await fetch(`${apiBase}/communities/${privComm.id}/members/${memberRow.id}/remove`, {
      method: "POST", headers: { Authorization: `Bearer ${owner.token}` },
    });
    assert.equal(removed.status, 200);
    assert.equal((await fetch(clubCoverUrl, { headers: { Authorization: `Bearer ${member.token}` } })).status, 404);

    // 5. Archiving blocks mutations while preserving historical reads
    assert.equal(
      (await fetch(`${apiBase}/communities/${privComm.id}/archive`, {
        method: "POST",
        headers: { Authorization: `Bearer ${owner.token}` },
      })).status,
      200
    );
    assert.equal(
      (await fetch(`${apiBase}/communities/${privComm.id}/posts`, {
        method: "POST",
        headers: { Authorization: `Bearer ${owner.token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ content: "Post after archive" }),
      })).status,
      409
    );
    assert.equal(
      (await fetch(`${apiBase}/experiences`, {
        method: "POST",
        headers: { Authorization: `Bearer ${owner.token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ title: "Event after archive", communityId: privComm.id }),
      })).status,
      409
    );
    // Authorized member can still read archived feed & details
    assert.equal(
      (await fetch(`${apiBase}/communities/${privComm.id}/posts`, {
        headers: { Authorization: `Bearer ${owner.token}` },
      })).status,
      200
    );
  } finally {
    apiServer.close();
    jwksServer.close();
    await db.$disconnect();
    await socket.stop();
    await pg.close();
  }
});
