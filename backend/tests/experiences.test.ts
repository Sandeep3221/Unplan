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
import { endOfRegionDay } from "../src/modules/experiences/experiences.service.ts";
import { saveProfile, syncIdentity } from "../src/modules/users/users.service.ts";
import { onboarding } from "../src/modules/users/validation.ts";

async function listen(server: Server) {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address === "object");
  return "http://127.0.0.1:" + address.port;
}

function createMemoryStorage() {
  const objects = new Map<string, StoredObject>();
  let failPut = false;
  let failDelete = false;

  const storage: ObjectStorage = {
    async putObject(key, body, mimeType) {
      if (failPut) throw new Error("Simulated storage write failure");
      objects.set(key, { body: Buffer.from(body), mimeType });
    },
    async getObject(key) {
      return objects.get(key) ?? null;
    },
    async deleteObject(key) {
      if (failDelete) throw new Error("Simulated storage delete failure");
      objects.delete(key);
    },
  };

  return {
    storage,
    objects,
    setFailPut(value: boolean) {
      failPut = value;
    },
    setFailDelete(value: boolean) {
      failDelete = value;
    },
  };
}

test("experience engine enforces onboarding, ownership, lifecycle, privacy, discovery, and storage", async () => {
  const pg = await PGlite.create();
  const socket = new PGLiteSocketServer({ db: pg, host: "127.0.0.1", port: 0 });
  await socket.start();
  const databaseUrl = "postgresql://postgres@" + socket.getServerConn() + "/postgres";
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: databaseUrl, max: 1 }) });

  const key = await generateKeyPair("EdDSA");
  const jwk = { ...(await exportJWK(key.publicKey)), alg: "EdDSA", kid: "exp-test" };
  const jwksServer = createServer((_req, res) => {
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify({ keys: [jwk] }));
  });
  const authOrigin = await listen(jwksServer);
  const authUrl = authOrigin + "/auth";

  const memStorage = createMemoryStorage();
  const app = createApp({
    db,
    authUrl,
    storage: memStorage.storage,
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

    assert.equal(await db.category.count(), 11);

    const signToken = (sub: string, email: string) =>
      new SignJWT({ email, emailVerified: true })
        .setSubject(sub)
        .setIssuer(authOrigin)
        .setAudience(authOrigin)
        .setExpirationTime("10 min")
        .setProtectedHeader({ alg: "EdDSA", kid: "exp-test" })
        .sign(key.privateKey);

    const hostToken = await signToken("host-sub-1", "host@example.test");
    const otherToken = await signToken("host-sub-2", "other@example.test");
    const unboardedToken = await signToken("new-sub-3", "new@example.test");

    // Seed two onboarded users and leave third unboarded
    const locations = await db.location.findMany({ orderBy: { name: "asc" } });
    const interests = await db.interest.findMany({ orderBy: { name: "asc" } });
    const categories = await db.category.findMany({ orderBy: { displayOrder: "asc" } });
    assert.ok(locations.length >= 2);
    assert.ok(categories.length >= 2);

    const hostUser = await syncIdentity(db, {
      sub: "host-sub-1",
      email: "host@example.test",
      emailVerified: true,
    });
    await saveProfile(
      db,
      hostUser.id,
      onboarding.parse({
        displayName: "Aarav Rai",
        username: "aarav_rai",
        locationId: locations[0].id,
        interestIds: [interests[0].id],
      }),
      true
    );

    const otherUser = await syncIdentity(db, {
      sub: "host-sub-2",
      email: "other@example.test",
      emailVerified: true,
    });
    await saveProfile(
      db,
      otherUser.id,
      onboarding.parse({
        displayName: "Maya Tamang",
        username: "maya_tamang",
        locationId: locations[1].id,
        interestIds: [interests[0].id],
      }),
      true
    );

    // 1. Public categories and locations endpoints
    const catRes = await fetch(apiBase + "/categories");
    assert.equal(catRes.status, 200);
    const catJson = (await catRes.json()) as { success: boolean; data: { slug: string }[] };
    assert.equal(catJson.data.length, 11);

    // 2. Onboarding enforcement
    const blockedCreate = await fetch(apiBase + "/experiences", {
      method: "POST",
      headers: {
        Authorization: "Bearer " + unboardedToken,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ title: "Blocked draft" }),
    });
    assert.equal(blockedCreate.status, 403);
    assert.equal(((await blockedCreate.json()) as { error: { code: string } }).error.code, "ONBOARDING_REQUIRED");

    // 3. Create incomplete draft
    const draftRes = await fetch(apiBase + "/experiences", {
      method: "POST",
      headers: {
        Authorization: "Bearer " + hostToken,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ title: "Sunrise Pine Ride" }),
    });
    assert.equal(draftRes.status, 201);
    const draft = ((await draftRes.json()) as { data: { id: string; slug: string; status: string } }).data;
    assert.equal(draft.status, "DRAFT");

    // 4. Drafts are hidden from public discovery & detail endpoints
    const publicListWhileDraft = await fetch(apiBase + "/experiences");
    assert.equal(((await publicListWhileDraft.json()) as { data: { items: unknown[] } }).data.items.length, 0);
    assert.equal((await fetch(apiBase + "/experiences/" + draft.slug)).status, 404);

    // 5. Ownership enforcement (other host cannot read/edit/delete/upload)
    const forbiddenRead = await fetch(apiBase + "/account/experiences/" + draft.id, {
      headers: { Authorization: "Bearer " + otherToken },
    });
    assert.equal(forbiddenRead.status, 403);

    // 6. Publishing incomplete draft fails
    const incompletePublish = await fetch(apiBase + `/experiences/${draft.id}/publish`, {
      method: "POST",
      headers: { Authorization: "Bearer " + hostToken },
    });
    assert.equal(incompletePublish.status, 400);

    // 7. Upload cover image validation + metadata stripping + draft private cover access
    const invalidUploadForm = new FormData();
    invalidUploadForm.append("cover", new Blob([Buffer.from("not-an-image")], { type: "image/jpeg" }), "fake.jpg");
    const invalidUploadRes = await fetch(apiBase + `/experiences/${draft.id}/cover`, {
      method: "PUT",
      headers: { Authorization: "Bearer " + hostToken },
      body: invalidUploadForm,
    });
    assert.equal(invalidUploadRes.status, 400);

    const pngBuf = await sharp({
      create: { width: 120, height: 90, channels: 3, background: { r: 200, g: 59, b: 38 } },
    })
      .png()
      .toBuffer();

    const validUploadForm = new FormData();
    validUploadForm.append("cover", new Blob([new Uint8Array(pngBuf)], { type: "image/png" }), "cover.png");
    const uploadRes = await fetch(apiBase + `/experiences/${draft.id}/cover`, {
      method: "PUT",
      headers: { Authorization: "Bearer " + hostToken },
      body: validUploadForm,
    });
    assert.equal(uploadRes.status, 200);
    // The cover is stored with a smaller card copy.
    assert.equal(memStorage.objects.size, 2);
    const firstKeys = [...memStorage.objects.keys()];

    // Draft cover is blocked publicly, allowed to owner
    assert.equal((await fetch(apiBase + `/experiences/${draft.id}/cover`)).status, 404);
    const ownerCoverRes = await fetch(apiBase + `/account/experiences/${draft.id}/cover`, {
      headers: { Authorization: "Bearer " + hostToken },
    });
    assert.equal(ownerCoverRes.status, 200);
    assert.equal((await fetch(apiBase + `/account/experiences/${draft.id}/cover`, {
      headers: { Authorization: "Bearer " + otherToken },
    })).status, 403);

    // Replace cover image -> old object removed only after new object stored
    const webpBuf = await sharp({
      create: { width: 140, height: 100, channels: 3, background: { r: 30, g: 80, b: 120 } },
    })
      .webp()
      .toBuffer();
    const replaceForm = new FormData();
    replaceForm.append("cover", new Blob([new Uint8Array(webpBuf)], { type: "image/webp" }), "cover2.webp");
    const replaceRes = await fetch(apiBase + `/experiences/${draft.id}/cover`, {
      method: "PUT",
      headers: { Authorization: "Bearer " + hostToken },
      body: replaceForm,
    });
    assert.equal(replaceRes.status, 200);
    assert.equal(memStorage.objects.size, 2);
    assert.ok(firstKeys.every((key) => !memStorage.objects.has(key)));

    // 8. Date & capacity validation + past start time check on publish
    const now = Date.now();
    const pastStart = new Date(now - 3_600_000).toISOString();
    const futureEnd = new Date(now + 7_200_000).toISOString();
    const badScheduleRes = await fetch(apiBase + `/experiences/${draft.id}`, {
      method: "PATCH",
      headers: { Authorization: "Bearer " + hostToken, "Content-Type": "application/json" },
      body: JSON.stringify({ startsAt: futureEnd, endsAt: pastStart }),
    });
    assert.equal(badScheduleRes.status, 400);

    // Save past start time into draft, then verify publish rejects past start time
    await fetch(apiBase + `/experiences/${draft.id}`, {
      method: "PATCH",
      headers: { Authorization: "Bearer " + hostToken, "Content-Type": "application/json" },
      body: JSON.stringify({
        description: "Morning ride along forest ridge with chai stop.",
        categoryId: categories[0].id,
        locationId: locations[0].id,
        meetingPoint: "Main Chowk Clock Tower",
        destination: "Pine Viewpoint",
        startsAt: pastStart,
        endsAt: futureEnd,
        maxCapacity: 8,
        joiningMethod: "INSTANT",
      }),
    });
    const pastPublishRes = await fetch(apiBase + `/experiences/${draft.id}/publish`, {
      method: "POST",
      headers: { Authorization: "Bearer " + hostToken },
    });
    assert.equal(pastPublishRes.status, 400);

    // Update to valid future start & publish
    const validStart = new Date(now + 86_400_000).toISOString();
    const validEnd = new Date(now + 90_000_000).toISOString();
    await fetch(apiBase + `/experiences/${draft.id}`, {
      method: "PATCH",
      headers: { Authorization: "Bearer " + hostToken, "Content-Type": "application/json" },
      body: JSON.stringify({ startsAt: validStart, endsAt: validEnd }),
    });

    const publishRes = await fetch(apiBase + `/experiences/${draft.id}/publish`, {
      method: "POST",
      headers: { Authorization: "Bearer " + hostToken },
    });
    assert.equal(publishRes.status, 200);
    const published = ((await publishRes.json()) as { data: { slug: string; status: string } }).data;
    assert.equal(published.status, "PUBLISHED");

    // Published cover is now publicly accessible
    const plainCover = await fetch(apiBase + `/experiences/${draft.id}/cover`);
    assert.equal(plainCover.status, 200);
    assert.match(plainCover.headers.get("cache-control") ?? "", /no-store/);

    // Only the current version of a public cover can be cached, and cards get the smaller copy
    const listedCover = ((await (await fetch(apiBase + `/experiences/${published.slug}`)).json()) as {
      data: { coverImage: { url: string } };
    }).data.coverImage.url;
    const coverUrl = new URL(listedCover, apiBase).href;
    assert.equal((await fetch(coverUrl)).headers.get("cache-control"), "private, max-age=86400");
    const cardRes = await fetch(coverUrl + "&size=card");
    assert.equal(cardRes.headers.get("cache-control"), "private, max-age=86400");
    assert.equal(cardRes.headers.get("content-type"), "image/webp");
    const staleCover = await fetch(apiBase + `/experiences/${draft.id}/cover?v=outdated&size=card`);
    assert.match(staleCover.headers.get("cache-control") ?? "", /no-store/);
    const cardKey = [...memStorage.objects.keys()].find((key) => key.endsWith(".card.webp"));
    assert.ok(cardKey);
    memStorage.objects.delete(cardKey);
    assert.equal((await fetch(coverUrl + "&size=card")).status, 200, "a missing card copy falls back to the cover");

    // Profile photos are uploaded, cropped, replaced and removed with their stored object
    const photoForm = () => {
      const form = new FormData();
      form.append("image", new Blob([new Uint8Array(pngBuf)], { type: "image/png" }), "me.png");
      return form;
    };
    const setPhoto = async (method: "PUT" | "DELETE", token: string) => {
      const res = await fetch(apiBase + "/account/avatar", {
        method, headers: { Authorization: "Bearer " + token }, ...(method === "PUT" ? { body: photoForm() } : {}),
      });
      assert.equal(res.status, 200);
      return ((await res.json()) as { data: { profileImageUrl: string | null } }).data.profileImageUrl;
    };
    assert.equal((await fetch(apiBase + "/account/avatar", { method: "PUT", body: photoForm() })).status, 401);
    const beforePhotos = memStorage.objects.size;
    const firstPhoto = await setPhoto("PUT", hostToken);
    assert.ok(firstPhoto);
    const photoRes = await fetch(new URL(firstPhoto, apiBase));
    assert.equal(photoRes.status, 200);
    const photoSize = await sharp(Buffer.from(await photoRes.arrayBuffer())).metadata();
    assert.deepEqual([photoSize.format, photoSize.width, photoSize.height], ["webp", 320, 320]);
    const secondPhoto = await setPhoto("PUT", hostToken);
    assert.ok(secondPhoto && secondPhoto !== firstPhoto);
    assert.equal((await fetch(new URL(firstPhoto, apiBase))).status, 404);
    assert.equal(memStorage.objects.size, beforePhotos + 1);
    assert.equal(await setPhoto("DELETE", hostToken), null);
    assert.equal((await fetch(new URL(secondPhoto, apiBase))).status, 404);
    assert.equal(memStorage.objects.size, beforePhotos);
    assert.equal((await fetch(apiBase + "/avatars/not-a-user/file.webp")).status, 404);

    // Towns and categories are the same for everyone and safe to cache briefly
    assert.match((await fetch(apiBase + "/categories")).headers.get("cache-control") ?? "", /^public, max-age=60/);

    // 9. Public detail protects private fields
    const publicDetailRes = await fetch(apiBase + `/experiences/${published.slug}`);
    assert.equal(publicDetailRes.status, 200);
    const publicDetail = ((await publicDetailRes.json()) as { data: Record<string, unknown> }).data;
    assert.equal("meetingPoint" in publicDetail, false);
    assert.equal("latitude" in publicDetail, false);
    assert.equal("email" in (publicDetail.host as Record<string, unknown>), false);

    // 10. Discovery filtering & pagination
    const listFiltered = await fetch(
      apiBase + `/experiences?locationId=${locations[0].id}&category=${categories[0].slug}&q=Pine`
    );
    assert.equal(listFiltered.status, 200);
    const listJson = (await listFiltered.json()) as {
      data: { items: { id: string }[]; pagination: { total: number } };
    };
    assert.equal(listJson.data.items.length, 1);
    assert.equal(listJson.data.pagination.total, 1);

    // 11. Published cannot be deleted; cancelling prevents republish and removes from upcoming discovery
    assert.equal(
      (
        await fetch(apiBase + `/experiences/${draft.id}`, {
          method: "DELETE",
          headers: { Authorization: "Bearer " + hostToken },
        })
      ).status,
      409
    );

    const cancelRes = await fetch(apiBase + `/experiences/${draft.id}/cancel`, {
      method: "POST",
      headers: { Authorization: "Bearer " + hostToken },
    });
    assert.equal(cancelRes.status, 200);

    assert.equal(
      (
        await fetch(apiBase + `/experiences/${draft.id}/publish`, {
          method: "POST",
          headers: { Authorization: "Bearer " + hostToken },
        })
      ).status,
      409
    );

    const listAfterCancel = await fetch(apiBase + `/experiences`);
    assert.equal(
      ((await listAfterCancel.json()) as { data: { items: unknown[] } }).data.items.length,
      0
    );

    // 12. Draft deletion cleans up storage object
    const draft2Res = await fetch(apiBase + "/experiences", {
      method: "POST",
      headers: { Authorization: "Bearer " + hostToken, "Content-Type": "application/json" },
      body: JSON.stringify({ title: "Deletable Draft" }),
    });
    const draft2 = ((await draft2Res.json()) as { data: { id: string } }).data;
    const upload2Form = new FormData();
    upload2Form.append("cover", new Blob([new Uint8Array(pngBuf)], { type: "image/png" }), "d2.png");
    await fetch(apiBase + `/experiences/${draft2.id}/cover`, {
      method: "PUT",
      headers: { Authorization: "Bearer " + hostToken },
      body: upload2Form,
    });
    assert.equal(memStorage.objects.size, 3);

    const delDraftRes = await fetch(apiBase + `/experiences/${draft2.id}`, {
      method: "DELETE",
      headers: { Authorization: "Bearer " + hostToken },
    });
    assert.equal(delDraftRes.status, 200);
    assert.equal(memStorage.objects.size, 1);

    // 13. Storage failure returns 503/500 cleanly without corrupting existing state
    const draft3Res = await fetch(apiBase + "/experiences", {
      method: "POST",
      headers: { Authorization: "Bearer " + hostToken, "Content-Type": "application/json" },
      body: JSON.stringify({ title: "Storage Failure Draft" }),
    });
    const draft3 = ((await draft3Res.json()) as { data: { id: string } }).data;
    memStorage.setFailPut(true);
    const failForm = new FormData();
    failForm.append("cover", new Blob([new Uint8Array(pngBuf)], { type: "image/png" }), "fail.png");
    const failUploadRes = await fetch(apiBase + `/experiences/${draft3.id}/cover`, {
      method: "PUT",
      headers: { Authorization: "Bearer " + hostToken },
      body: failForm,
    });
    assert.equal(failUploadRes.status, 500);
    assert.equal(await db.experienceMedia.count({ where: { experienceId: draft3.id } }), 0);
    memStorage.setFailPut(false);

    // Unconfigured storage returns 503 gracefully while non-storage routes still work
    const noStorageApp = createApp({
      db,
      authUrl,
      corsOrigins: ["http://localhost:3000"],
      logger: pino({ level: "silent" }),
      checkDatabase: async () => true,
    });
    const noStorageServer = createServer(noStorageApp);
    try {
      const noStorageBase = (await listen(noStorageServer)) + "/api/v1";
      assert.equal((await fetch(noStorageBase + "/categories")).status, 200);
      const unavailForm = new FormData();
      unavailForm.append("cover", new Blob([new Uint8Array(pngBuf)], { type: "image/png" }), "u.png");
      const unavailRes = await fetch(noStorageBase + `/experiences/${draft3.id}/cover`, {
        method: "PUT",
        headers: { Authorization: "Bearer " + hostToken },
        body: unavailForm,
      });
      assert.equal(unavailRes.status, 503);
    } finally {
      noStorageServer.closeAllConnections();
      noStorageServer.close();
    }
  } finally {
    apiServer.closeAllConnections();
    apiServer.close();
    jwksServer.closeAllConnections();
    jwksServer.close();
    await db.$disconnect();
    await socket.stop();
    await pg.close();
  }
});

test("today ends at midnight in India", () => {
  // 01:00 and 23:30 on 27 December in Kalimpong
  assert.equal(endOfRegionDay(new Date("2026-12-26T19:30:00Z")).toISOString(), "2026-12-27T18:29:59.999Z");
  assert.equal(endOfRegionDay(new Date("2026-12-27T18:00:00Z")).toISOString(), "2026-12-27T18:29:59.999Z");
});
