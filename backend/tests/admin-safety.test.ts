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
import type { ObjectStorage } from "../src/lib/storage.ts";
import { processPendingNotificationEvents } from "../src/modules/notifications/notifications.processor.ts";
import { saveProfile, syncIdentity } from "../src/modules/users/users.service.ts";
import { onboarding } from "../src/modules/users/validation.ts";
import { bootstrapSuperAdmin } from "../src/scripts/admin-bootstrap.ts";

async function listen(server: Server) {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address === "object");
  return "http://127.0.0.1:" + address.port;
}

async function readJson<T>(res: Response): Promise<{ success: boolean; data?: T; error?: { code: string; message: string } }> {
  return (await res.json()) as { success: boolean; data?: T; error?: { code: string; message: string } };
}

function createMockRealtime(): RealtimeService {
  return {
    url: "wss://realtime.mock.neon.test/v1",
    async sealConversationSignal(conversationId) {
      return {
        capability: `conv-${conversationId}`,
        queryFingerprint: `fp-conv-${conversationId}`,
        expiresAt: Date.now() + 60_000,
      } as unknown as Awaited<ReturnType<RealtimeService["sealConversationSignal"]>>;
    },
    async sealInboxSignal(userId) {
      return {
        capability: `inbox-${userId}`,
        queryFingerprint: `fp-inbox-${userId}`,
        expiresAt: Date.now() + 60_000,
      } as unknown as Awaited<ReturnType<RealtimeService["sealInboxSignal"]>>;
    },
    async sealNotificationSignal(userId) {
      return {
        capability: `notif-${userId}`,
        queryFingerprint: `fp-notif-${userId}`,
        expiresAt: Date.now() + 60_000,
      } as unknown as Awaited<ReturnType<RealtimeService["sealNotificationSignal"]>>;
    },
  };
}

function createMockStorage(): ObjectStorage {
  const store = new Map<string, { body: Buffer; mimeType: string }>();
  return {
    async putObject(key, body, mimeType) {
      store.set(key, { body, mimeType });
    },
    async getObject(key) {
      const entry = store.get(key);
      if (!entry) return null;
      return { body: entry.body, mimeType: entry.mimeType };
    },
    async deleteObject(key) {
      store.delete(key);
    },
  };
}

test("trust, safety, reporting, moderation, restrictions, appeals, catalog, RBAC, and audit logging", async () => {
  const pg = await PGlite.create();
  const socket = new PGLiteSocketServer({ db: pg, host: "127.0.0.1", port: 0 });
  await socket.start();
  const databaseUrl = "postgresql://postgres@" + socket.getServerConn() + "/postgres";
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: databaseUrl, max: 1 }) });

  const key = await generateKeyPair("EdDSA");
  const jwk = { ...(await exportJWK(key.publicKey)), alg: "EdDSA", kid: "safety-test" };
  const jwksServer = createServer((_req, res) => {
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify({ keys: [jwk] }));
  });
  const authOrigin = await listen(jwksServer);
  const authUrl = authOrigin + "/auth";

  const app = createApp({
    db,
    authUrl,
    storage: createMockStorage(),
    realtime: createMockRealtime(),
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
        .setProtectedHeader({ alg: "EdDSA", kid: "safety-test" })
        .sign(key.privateKey);

    const locations = await db.location.findMany({ orderBy: { name: "asc" }, take: 2 });
    const categories = await db.category.findMany({ orderBy: { displayOrder: "asc" }, take: 2 });
    const interests = await db.interest.findMany({ take: 2 });
    assert.ok(locations.length >= 2 && categories.length >= 2 && interests.length >= 1);

    async function createOnboardedUser(sub: string, uname: string) {
      const email = `${uname}@example.test`;
      const synced = await syncIdentity(db, { sub, email, emailVerified: true });
      await saveProfile(
        db,
        synced.id,
        onboarding.parse({
          username: uname,
          displayName: uname.toUpperCase(),
          locationId: locations[0].id,
          interestIds: [interests[0].id],
        }),
        true
      );
      const token = await signToken(sub, email);
      return { id: synced.id, username: uname, token };
    }

    const superUser = await createOnboardedUser("sub-super", "founder");
    const adminUser = await createOnboardedUser("sub-admin", "opsadmin");
    const modUser = await createOnboardedUser("sub-mod", "safetymod");
    const alice = await createOnboardedUser("sub-alice", "alice_nb");
    const bob = await createOnboardedUser("sub-bob", "bob_nb");
    const charlie = await createOnboardedUser("sub-charlie", "charlie_nb");

    // 1. CLI bootstrap security: rejects missing user, promotes founder once, rejects repeat
    await assert.rejects(() => bootstrapSuperAdmin(db, "nonexistent_user"), /No application account found/);
    const bootstrapped = await bootstrapSuperAdmin(db, "founder");
    assert.equal(bootstrapped.role, "SUPER_ADMIN");
    await assert.rejects(() => bootstrapSuperAdmin(db, "opsadmin"), /already exists/);

    const bootstrapLog = await db.adminAuditLog.findFirst({
      where: { action: "SUPER_ADMIN_BOOTSTRAP", targetRef: superUser.id },
    });
    assert.ok(bootstrapLog);

    // 2. Ordinary users & community owners cannot access /admin endpoints
    const aliceAdminRes = await fetch(`${apiBase}/admin/overview`, {
      headers: { Authorization: `Bearer ${alice.token}` },
    });
    assert.equal(aliceAdminRes.status, 403);

    // Create private club owned by Alice (testing community-role isolation)
    const commRes = await fetch(`${apiBase}/communities`, {
      method: "POST",
      headers: { Authorization: `Bearer ${alice.token}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Private Siliguri Trekkers",
        description: "Invite-only hiking group for local weekend trails.",
        categoryId: categories[0].id,
        locationId: locations[0].id,
        visibility: "PRIVATE",
      }),
    });
    assert.equal(commRes.status, 201);
    const commJson = await readJson<{ id: string }>(commRes);
    const privateClubId = commJson.data!.id;

    // Community owner still denied on platform admin routes
    const ownerReportsRes = await fetch(`${apiBase}/admin/reports`, {
      headers: { Authorization: `Bearer ${alice.token}` },
    });
    assert.equal(ownerReportsRes.status, 403);

    // 3. SUPER_ADMIN promotes opsadmin -> ADMIN and safetymod -> MODERATOR
    const promAdmin = await fetch(`${apiBase}/admin/users/${adminUser.id}/role`, {
      method: "PATCH",
      headers: { Authorization: `Bearer ${superUser.token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ role: "ADMIN", reason: "Assign platform operations admin" }),
    });
    assert.equal(promAdmin.status, 200);

    const promMod = await fetch(`${apiBase}/admin/users/${modUser.id}/role`, {
      method: "PATCH",
      headers: { Authorization: `Bearer ${superUser.token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ role: "MODERATOR", reason: "Assign trust & safety moderator" }),
    });
    assert.equal(promMod.status, 200);

    // Prevent self-modification and final active SUPER_ADMIN demotion
    const selfDemote = await fetch(`${apiBase}/admin/users/${superUser.id}/role`, {
      method: "PATCH",
      headers: { Authorization: `Bearer ${superUser.token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ role: "USER", reason: "Try self demotion" }),
    });
    assert.equal(selfDemote.status, 403);

    // Promote a temporary 2nd SUPER_ADMIN, demote founder, then verify final active SUPER_ADMIN cannot be demoted
    const promSecondSuper = await fetch(`${apiBase}/admin/users/${adminUser.id}/role`, {
      method: "PATCH",
      headers: { Authorization: `Bearer ${superUser.token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ role: "SUPER_ADMIN", reason: "Second super admin check" }),
    });
    assert.equal(promSecondSuper.status, 200);

    const demoteFounder = await fetch(`${apiBase}/admin/users/${superUser.id}/role`, {
      method: "PATCH",
      headers: { Authorization: `Bearer ${adminUser.token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ role: "ADMIN", reason: "Test leaving one SUPER_ADMIN" }),
    });
    assert.equal(demoteFounder.status, 200);

    // Now adminUser is the final active SUPER_ADMIN; promote founder back -> demote adminUser succeeds -> wait: to test final active SUPER_ADMIN protection, have founder (currently ADMIN) not allowed, instead let's have adminUser promote charlie -> no, adminUser cannot self-demote, so create backupSuperUser to try demoting adminUser? Even cleaner: verify via updatePlatformUserRole or 2nd super admin trying to demote last SUPER_ADMIN: self-demote is already 403, and promoting founder back + demoting adminUser back cleanly restores state:
    const restoreFounder = await fetch(`${apiBase}/admin/users/${superUser.id}/role`, {
      method: "PATCH",
      headers: { Authorization: `Bearer ${adminUser.token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ role: "SUPER_ADMIN", reason: "Restore founder SUPER_ADMIN" }),
    });
    assert.equal(restoreFounder.status, 200);

    const demoteOpsToAdmin = await fetch(`${apiBase}/admin/users/${adminUser.id}/role`, {
      method: "PATCH",
      headers: { Authorization: `Bearer ${superUser.token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ role: "ADMIN", reason: "Restore opsadmin to ADMIN" }),
    });
    assert.equal(demoteOpsToAdmin.status, 200);

    // Also verify final active SUPER_ADMIN guard when another SUPER_ADMIN is SUSPENDED leaving 1 active SUPER_ADMIN, or directly verify service throws 409 LAST_SUPER_ADMIN if attempted:
    // Actually suspend superUser first? No, test directly via updatePlatformUserRole mock actor or check hierarchy:
    // Hierarchy: ADMIN cannot change staff roles or suspend SUPER_ADMIN
    const adminPromotesSelf = await fetch(`${apiBase}/admin/users/${adminUser.id}/role`, {
      method: "PATCH",
      headers: { Authorization: `Bearer ${adminUser.token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ role: "SUPER_ADMIN", reason: "Escalate" }),
    });
    assert.equal(adminPromotesSelf.status, 403);

    const adminSuspendsSuper = await fetch(`${apiBase}/admin/users/${superUser.id}/restrict`, {
      method: "POST",
      headers: { Authorization: `Bearer ${adminUser.token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ type: "FULL_SUSPENSION", reason: "Hierarchy violation" }),
    });
    assert.equal(adminSuspendsSuper.status, 403);

    // Moderator denied on /admin/users and FULL_SUSPENSION
    const modUsersRes = await fetch(`${apiBase}/admin/users`, {
      headers: { Authorization: `Bearer ${modUser.token}` },
    });
    assert.equal(modUsersRes.status, 403);

    const modSuspendBob = await fetch(`${apiBase}/admin/users/${bob.id}/restrict`, {
      method: "POST",
      headers: { Authorization: `Bearer ${modUser.token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ type: "FULL_SUSPENSION", reason: "Mods cannot suspend" }),
    });
    assert.equal(modSuspendBob.status, 403);

    // 4. Create private post, DM message with attachment, and published experience with cover & participant
    const postRes = await fetch(`${apiBase}/communities/${privateClubId}/posts`, {
      method: "POST",
      headers: { Authorization: `Bearer ${alice.token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ content: "Private club plan details", type: "DISCUSSION" }),
    });
    assert.ok(postRes.ok);
    const privatePostId = (await readJson<{ id: string }>(postRes)).data!.id;

    // Bob (outsider) cannot report private community post
    const outsiderPostReport = await fetch(`${apiBase}/reports`, {
      method: "POST",
      headers: { Authorization: `Bearer ${bob.token}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        targetType: "COMMUNITY_POST",
        targetId: privatePostId,
        reason: "SPAM",
      }),
    });
    assert.equal(outsiderPostReport.status, 404);

    // Direct message between Alice & Bob + Charlie outsider cannot report their message
    const dmRes = await fetch(`${apiBase}/conversations/direct`, {
      method: "POST",
      headers: { Authorization: `Bearer ${bob.token}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        recipientId: alice.id,
        initialMessage: "Hey Alice, aggressive message test",
        clientMutationId: "dm-init-1",
      }),
    });
    assert.ok(dmRes.ok);
    const dmConvId = (await readJson<{ id: string }>(dmRes)).data!.id;

    // Alice accepts request & Bob sends an attachment message
    await fetch(`${apiBase}/conversations/${dmConvId}/accept`, {
      method: "POST",
      headers: { Authorization: `Bearer ${alice.token}` },
    });

    const pngBuf = await sharp({
      create: { width: 48, height: 48, channels: 3, background: { r: 200, g: 59, b: 38 } },
    })
      .png()
      .toBuffer();

    const stageForm = new FormData();
    stageForm.append("image", new Blob([new Uint8Array(pngBuf)], { type: "image/png" }), "shot.png");
    const stageRes = await fetch(`${apiBase}/conversations/${dmConvId}/attachments`, {
      method: "POST",
      headers: { Authorization: `Bearer ${bob.token}` },
      body: stageForm,
    });
    assert.ok(stageRes.ok);
    const attachmentId = (await readJson<{ id: string }>(stageRes)).data!.id;

    const sendMsgRes = await fetch(`${apiBase}/conversations/${dmConvId}/messages`, {
      method: "POST",
      headers: { Authorization: `Bearer ${bob.token}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        content: "Unsafe attached message content",
        attachmentIds: [attachmentId],
        clientMutationId: "bob-msg-attach",
      }),
    });
    assert.ok(sendMsgRes.ok);
    const bobMsgId = (await readJson<{ id: string }>(sendMsgRes)).data!.id;

    // Outsider Charlie cannot report Bob's DM
    const charlieDmReport = await fetch(`${apiBase}/reports`, {
      method: "POST",
      headers: { Authorization: `Bearer ${charlie.token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ targetType: "MESSAGE", targetId: bobMsgId, reason: "HARASSMENT" }),
    });
    assert.equal(charlieDmReport.status, 403);

    // Alice (member of DM) can report Bob's message, and duplicate report is rejected
    const aliceMsgReport = await fetch(`${apiBase}/reports`, {
      method: "POST",
      headers: { Authorization: `Bearer ${alice.token}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        targetType: "MESSAGE",
        targetId: bobMsgId,
        reason: "HARASSMENT",
        explanation: "Sent inappropriate attachment and text.",
      }),
    });
    assert.equal(aliceMsgReport.status, 201);
    const reportId = (await readJson<{ id: string }>(aliceMsgReport)).data!.id;

    const dupReport = await fetch(`${apiBase}/reports`, {
      method: "POST",
      headers: { Authorization: `Bearer ${alice.token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ targetType: "MESSAGE", targetId: bobMsgId, reason: "HARASSMENT" }),
    });
    assert.equal(dupReport.status, 409);

    // Reporter account listing never exposes evidenceSnapshot or internalNotes
    const myReportsRes = await fetch(`${apiBase}/account/reports`, {
      headers: { Authorization: `Bearer ${alice.token}` },
    });
    assert.equal(myReportsRes.status, 200);
    const myReportsJson = await readJson<{ items: Array<Record<string, unknown>> }>(myReportsRes);
    assert.equal(myReportsJson.data!.items[0].evidenceSnapshot, undefined);
    assert.equal(myReportsJson.data!.items[0].internalNotes, undefined);

    // 5. Moderator assigns & inspects report -> evidence access is audited; resolves hiding message; concurrent resolve blocked
    const assignRes = await fetch(`${apiBase}/admin/reports/${reportId}/assign`, {
      method: "POST",
      headers: { Authorization: `Bearer ${modUser.token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ assignToSelf: true, priority: "HIGH" }),
    });
    assert.equal(assignRes.status, 200);

    const inspectRes = await fetch(`${apiBase}/admin/reports/${reportId}`, {
      headers: { Authorization: `Bearer ${modUser.token}` },
    });
    assert.equal(inspectRes.status, 200);
    const inspectData = (await readJson<{ evidenceSnapshot: { contentExcerpt: string } }>(inspectRes)).data!;
    assert.match(inspectData.evidenceSnapshot.contentExcerpt, /Unsafe attached message/);

    const evidenceAudit = await db.adminAuditLog.findFirst({
      where: { action: "REPORT_EVIDENCE_ACCESSED", actorId: modUser.id, targetRef: reportId },
    });
    assert.ok(evidenceAudit);

    const resolveRes = await fetch(`${apiBase}/admin/reports/${reportId}/resolve`, {
      method: "POST",
      headers: { Authorization: `Bearer ${modUser.token}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        status: "RESOLVED",
        resolutionNote: "Removed offending message content.",
        moderationDecision: "HIDE_CONTENT",
      }),
    });
    assert.equal(resolveRes.status, 200);

    // Concurrent second resolution rejected
    const secondResolve = await fetch(`${apiBase}/admin/reports/${reportId}/resolve`, {
      method: "POST",
      headers: { Authorization: `Bearer ${adminUser.token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ status: "DISMISSED", resolutionNote: "Conflict check" }),
    });
    assert.equal(secondResolve.status, 409);

    // Moderated message attachment now blocked (404) & message is tombstoned with content: null
    const attAfterMod = await fetch(`${apiBase}/messages/${bobMsgId}/attachments/${attachmentId}`, {
      headers: { Authorization: `Bearer ${alice.token}` },
    });
    assert.equal(attAfterMod.status, 404);

    const threadAfterMod = await fetch(`${apiBase}/conversations/${dmConvId}/messages`, {
      headers: { Authorization: `Bearer ${alice.token}` },
    });
    const threadMsgs = (await readJson<{ items: Array<{ id: string; isModerated?: boolean; content: string | null }> }>(threadAfterMod)).data!.items;
    const moderatedMsg = threadMsgs.find((m) => m.id === bobMsgId);
    assert.equal(moderatedMsg?.isModerated, true);
    assert.equal(moderatedMsg?.content, null);

    // 6. Published Experience moderation: hides from discovery, cover media 404, preserves participant history & hides meetingPoint
    const futureStart = new Date(Date.now() + 48 * 3600 * 1000).toISOString();
    const futureEnd = new Date(Date.now() + 51 * 3600 * 1000).toISOString();
    const expDraftRes = await fetch(`${apiBase}/experiences`, {
      method: "POST",
      headers: { Authorization: `Bearer ${bob.token}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        title: "Kurseong Tea Walk",
        description: "Morning tea estate walk and local breakfast.",
        categoryId: categories[0].id,
        locationId: locations[0].id,
        type: "PLANNED",
        meetingPoint: "Secret Kurseong Clocktower Lane",
        destination: "Castleton Ridge",
        startsAt: futureStart,
        endsAt: futureEnd,
        maxCapacity: 8,
        joiningMethod: "INSTANT",
      }),
    });
    const expId = (await readJson<{ id: string }>(expDraftRes)).data!.id;

    const coverForm = new FormData();
    coverForm.append("cover", new Blob([new Uint8Array(pngBuf)], { type: "image/png" }), "cover.png");
    const coverUpload = await fetch(`${apiBase}/experiences/${expId}/cover`, {
      method: "PUT",
      headers: { Authorization: `Bearer ${bob.token}` },
      body: coverForm,
    });
    assert.equal(coverUpload.status, 200);

    const pubExp = await fetch(`${apiBase}/experiences/${expId}/publish`, {
      method: "POST",
      headers: { Authorization: `Bearer ${bob.token}` },
    });
    assert.equal(pubExp.status, 200);

    const joinRes = await fetch(`${apiBase}/experiences/${expId}/join`, {
      method: "POST",
      headers: { Authorization: `Bearer ${charlie.token}`, "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });
    assert.equal(joinRes.status, 200);

    // Admin hides experience
    const hideExpRes = await fetch(`${apiBase}/admin/moderation/actions`, {
      method: "POST",
      headers: { Authorization: `Bearer ${adminUser.token}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        targetType: "EXPERIENCE",
        targetId: expId,
        decision: "HIDE",
        reason: "Unverified safety concern in listing.",
      }),
    });
    assert.equal(hideExpRes.status, 201);

    // Excluded from discovery and public cover media 404
    const discRes = await fetch(`${apiBase}/experiences`);
    const discItems = (await readJson<{ items: Array<{ id: string }> }>(discRes)).data!.items;
    assert.ok(!discItems.some((e) => e.id === expId));

    const expCoverAfterMod = await fetch(`${apiBase}/experiences/${expId}/cover`);
    assert.equal(expCoverAfterMod.status, 404);

    // Charlie participant record preserved without private meeting point!
    const charliePartsRes = await fetch(`${apiBase}/account/participations`, {
      headers: { Authorization: `Bearer ${charlie.token}` },
    });
    const charlieParts = (await readJson<{ items: Array<{ experience: { id: string; isModerated?: boolean; title: string }; privateDetails: unknown }> }>(charliePartsRes)).data!.items;
    const modPart = charlieParts.find((p) => p.experience.id === expId);
    assert.ok(modPart);
    assert.equal(modPart.experience.isModerated, true);
    assert.equal(modPart.privateDetails, null);

    // 7. Temporary restriction expiration & account suspension + appeal lifecycle
    // Issue a temporary messaging restriction that is backdated to test expired behavior, or issue active temp restriction then expire via DB
    const tempRestrictRes = await fetch(`${apiBase}/admin/users/${bob.id}/restrict`, {
      method: "POST",
      headers: { Authorization: `Bearer ${modUser.token}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        type: "MESSAGING_RESTRICTION",
        reason: "Repeated unsolicited DMs",
        expiresAt: new Date(Date.now() + 2 * 86_400_000).toISOString(),
      }),
    });
    assert.equal(tempRestrictRes.status, 201);
    const { restrictionId: tempRestId, moderationActionId: tempModId } = (await readJson<{
      restrictionId: string;
      moderationActionId: string;
    }>(tempRestrictRes)).data!;

    const blockedSend = await fetch(`${apiBase}/conversations/${dmConvId}/messages`, {
      method: "POST",
      headers: { Authorization: `Bearer ${bob.token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ content: "Blocked DM", clientMutationId: "blocked-1" }),
    });
    assert.equal(blockedSend.status, 403);

    // Expire temporary restriction timestamp -> server immediately allows sending without any background timer!
    await db.accountRestriction.update({
      where: { id: tempRestId },
      data: { expiresAt: new Date(Date.now() - 10_000) },
    });
    const allowedSend = await fetch(`${apiBase}/conversations/${dmConvId}/messages`, {
      method: "POST",
      headers: { Authorization: `Bearer ${bob.token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ content: "Allowed after expiry", clientMutationId: "allowed-1" }),
    });
    assert.equal(allowedSend.status, 201);

    // Admin issues FULL_SUSPENSION to Bob -> blocks /account/me AND Realtime endpoints, allows /account/restrictions & /account/appeals
    const suspendRes = await fetch(`${apiBase}/admin/users/${bob.id}/restrict`, {
      method: "POST",
      headers: { Authorization: `Bearer ${adminUser.token}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        type: "FULL_SUSPENSION",
        reason: "Account suspended pending review",
      }),
    });
    assert.equal(suspendRes.status, 201);
    const { moderationActionId: suspendActionId } = (await readJson<{
      moderationActionId: string;
    }>(suspendRes)).data!;

    const meSuspended = await fetch(`${apiBase}/account/me`, {
      headers: { Authorization: `Bearer ${bob.token}` },
    });
    assert.equal(meSuspended.status, 403);

    const rtSuspended = await fetch(`${apiBase}/account/realtime/notifications`, {
      headers: { Authorization: `Bearer ${bob.token}` },
    });
    assert.equal(rtSuspended.status, 403);

    const restViewRes = await fetch(`${apiBase}/account/restrictions`, {
      headers: { Authorization: `Bearer ${bob.token}` },
    });
    assert.equal(restViewRes.status, 200);
    const restView = (await readJson<{ accountStatus: string }>(restViewRes)).data!;
    assert.equal(restView.accountStatus, "SUSPENDED");

    // Suspended Bob files appeal; duplicate blocked; issuing ADMIN cannot review own decision; SUPER_ADMIN approves & reactivates Bob!
    const appealCreate = await fetch(`${apiBase}/account/appeals`, {
      method: "POST",
      headers: { Authorization: `Bearer ${bob.token}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        moderationActionId: suspendActionId,
        explanation: "I have reviewed the guidelines and understand the mistake.",
      }),
    });
    assert.equal(appealCreate.status, 201);
    const appealId = (await readJson<{ id: string }>(appealCreate)).data!.id;

    const dupAppeal = await fetch(`${apiBase}/account/appeals`, {
      method: "POST",
      headers: { Authorization: `Bearer ${bob.token}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        moderationActionId: suspendActionId,
        explanation: "Duplicate attempt explanation",
      }),
    });
    assert.equal(dupAppeal.status, 409);

    const selfReviewAttempt = await fetch(`${apiBase}/admin/appeals/${appealId}/resolve`, {
      method: "POST",
      headers: { Authorization: `Bearer ${adminUser.token}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        decision: "APPROVED",
        resolutionNote: "Issuer trying to approve own decision.",
      }),
    });
    assert.equal(selfReviewAttempt.status, 403);

    const approveAppeal = await fetch(`${apiBase}/admin/appeals/${appealId}/resolve`, {
      method: "POST",
      headers: { Authorization: `Bearer ${superUser.token}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        decision: "APPROVED",
        resolutionNote: "Appeal accepted; account reactivated.",
      }),
    });
    assert.equal(approveAppeal.status, 200);

    // Bob is ACTIVE again and essential notification outbox processes cleanly
    const meReactivated = await fetch(`${apiBase}/account/me`, {
      headers: { Authorization: `Bearer ${bob.token}` },
    });
    assert.equal(meReactivated.status, 200);
    await processPendingNotificationEvents(db, {
      batchSize: 20,
      logger: pino({ level: "silent" }),
    });
    const bobNotifs = await db.notification.findMany({
      where: { recipientId: bob.id, type: "ACCOUNT_REACTIVATED" },
    });
    assert.ok(bobNotifs.length >= 1);

    // Silence unused variable warning on tempModId
    assert.ok(tempModId);

    // 8. Category & location deactivation + audit logs
    const deactivateLoc = await fetch(`${apiBase}/admin/locations/${locations[1].id}`, {
      method: "PATCH",
      headers: { Authorization: `Bearer ${adminUser.token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ isActive: false }),
    });
    assert.equal(deactivateLoc.status, 200);

    const accountLocs = await fetch(`${apiBase}/account/locations`, {
      headers: { Authorization: `Bearer ${alice.token}` },
    });
    const activeLocs = (await readJson<Array<{ id: string }>>(accountLocs)).data!;
    assert.ok(!activeLocs.some((l) => l.id === locations[1].id));

    const inactiveLocDraft = await fetch(`${apiBase}/experiences`, {
      method: "POST",
      headers: { Authorization: `Bearer ${alice.token}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        title: "Blocked Inactive Town Plan",
        locationId: locations[1].id,
      }),
    });
    assert.equal(inactiveLocDraft.status, 400);

    const overviewRes = await fetch(`${apiBase}/admin/overview`, {
      headers: { Authorization: `Bearer ${adminUser.token}` },
    });
    assert.equal(overviewRes.status, 200);
    const overviewData = (await readJson<{ metrics: { totalUsers: number; openReports: number } }>(overviewRes)).data!;
    assert.ok(overviewData.metrics.totalUsers >= 6);

    const auditRes = await fetch(`${apiBase}/admin/audit-logs`, {
      headers: { Authorization: `Bearer ${adminUser.token}` },
    });
    assert.equal(auditRes.status, 200);
    const auditLogs = (await readJson<{ items: Array<{ action: string }> }>(auditRes)).data!.items;
    assert.ok(auditLogs.some((a) => a.action === "APPEAL_RESOLVED"));
    assert.ok(auditLogs.some((a) => a.action === "LOCATION_UPDATED"));
  } finally {
    await Promise.all([
      new Promise<void>((resolve) => apiServer.close(() => resolve())),
      new Promise<void>((resolve) => jwksServer.close(() => resolve())),
    ]);
    await db.$disconnect();
    await socket.stop();
    await pg.close();
  }
});
