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

test("participation engine enforces capacity locking, privacy, lifecycles, bookmarks, and public profiles", async () => {
  const pg = await PGlite.create();
  const socket = new PGLiteSocketServer({ db: pg, host: "127.0.0.1", port: 0 });
  await socket.start();
  const databaseUrl = "postgresql://postgres@" + socket.getServerConn() + "/postgres";
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: databaseUrl, max: 1 }) });

  const key = await generateKeyPair("EdDSA");
  const jwk = { ...(await exportJWK(key.publicKey)), alg: "EdDSA", kid: "part-test" };
  const jwksServer = createServer((_req, res) => {
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify({ keys: [jwk] }));
  });
  const authOrigin = await listen(jwksServer);
  const authUrl = authOrigin + "/auth";

  const app = createApp({
    db,
    authUrl,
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
        .setProtectedHeader({ alg: "EdDSA", kid: "part-test" })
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

    const host = await createOnboardedMember("h-1", "host@secret.test", "Host Maya", "host_maya");
    const alice = await createOnboardedMember("a-1", "alice@secret.test", "Alice Rai", "alice_rai");
    const bob = await createOnboardedMember("b-1", "bob@secret.test", "Bob Sherpa", "bob_sherpa");
    const carol = await createOnboardedMember("c-1", "carol@secret.test", "Carol Lepcha", "carol_lepcha");
    const suspended = await createOnboardedMember("s-1", "susp@secret.test", "Susp User", "susp_user");
    await db.user.update({ where: { id: suspended.id }, data: { status: "SUSPENDED" } });

    const futureStart = new Date(Date.now() + 86_400_000).toISOString();
    const futureEnd = new Date(Date.now() + 90_000_000).toISOString();

    // Create & publish an INSTANT experience with capacity = 1
    const instantRes = await fetch(apiBase + "/experiences", {
      method: "POST",
      headers: { Authorization: "Bearer " + host.token, "Content-Type": "application/json" },
      body: JSON.stringify({
        title: "Solo Spot Instant Walk",
        description: "Quick sunrise walk along the upper ridge road.",
        categoryId: category.id,
        locationId: location.id,
        meetingPoint: "Secret Ridge Gate 4",
        destination: "Lookout Point",
        startsAt: futureStart,
        endsAt: futureEnd,
        maxCapacity: 1,
        joiningMethod: "INSTANT",
      }),
    });
    const instantExp = await readData<{ id: string; slug: string }>(instantRes);

    // 1. Unauthenticated participation request returns 401
    assert.equal(
      (await fetch(apiBase + `/experiences/${instantExp.id}/join`, { method: "POST" })).status,
      401
    );

    // Cannot join unpublished draft
    assert.equal(
      (
        await fetch(apiBase + `/experiences/${instantExp.id}/join`, {
          method: "POST",
          headers: { Authorization: "Bearer " + alice.token },
        })
      ).status,
      404
    );

    await fetch(apiBase + `/experiences/${instantExp.id}/publish`, {
      method: "POST",
      headers: { Authorization: "Bearer " + host.token },
    });

    // Host cannot join own experience
    assert.equal(
      (
        await fetch(apiBase + `/experiences/${instantExp.id}/join`, {
          method: "POST",
          headers: { Authorization: "Bearer " + host.token },
        })
      ).status,
      409
    );

    // 2. Concurrent attempts to claim the final available spot (capacity = 1)
    const [joinAlice, joinBob] = await Promise.all([
      fetch(apiBase + `/experiences/${instantExp.id}/join`, {
        method: "POST",
        headers: { Authorization: "Bearer " + alice.token, "Content-Type": "application/json" },
        body: JSON.stringify({}),
      }),
      fetch(apiBase + `/experiences/${instantExp.id}/join`, {
        method: "POST",
        headers: { Authorization: "Bearer " + bob.token, "Content-Type": "application/json" },
        body: JSON.stringify({}),
      }),
    ]);

    const statuses = [joinAlice.status, joinBob.status].sort();
    assert.deepEqual(statuses, [200, 409]);

    const winner = joinAlice.status === 200 ? alice : bob;
    const loser = joinAlice.status === 200 ? bob : alice;

    // Duplicate joining returns 409
    assert.equal(
      (
        await fetch(apiBase + `/experiences/${instantExp.id}/join`, {
          method: "POST",
          headers: { Authorization: "Bearer " + winner.token },
        })
      ).status,
      409
    );

    // Private meeting point visible ONLY to confirmed participant & host, NOT loser or public
    const winnerPart = await readData<{ privateDetails: { meetingPoint: string } | null }>(
      await fetch(apiBase + `/experiences/${instantExp.id}/participation`, {
        headers: { Authorization: "Bearer " + winner.token },
      })
    );
    assert.equal(winnerPart.privateDetails?.meetingPoint, "Secret Ridge Gate 4");

    const loserPart = await readData<{ privateDetails: unknown }>(
      await fetch(apiBase + `/experiences/${instantExp.id}/participation`, {
        headers: { Authorization: "Bearer " + loser.token },
      })
    );
    assert.equal(loserPart.privateDetails, null);

    // Winner leaves -> WITHDRAWN -> spot freed -> rejoin succeeds
    const leaveWinner = await fetch(apiBase + `/experiences/${instantExp.id}/leave`, {
      method: "POST",
      headers: { Authorization: "Bearer " + winner.token },
    });
    assert.equal(leaveWinner.status, 200);

    // After leaving, winner no longer sees private meeting point
    const afterLeavePart = await readData<{
      privateDetails: unknown;
      participation: { status: string };
    }>(
      await fetch(apiBase + `/experiences/${instantExp.id}/participation`, {
        headers: { Authorization: "Bearer " + winner.token },
      })
    );
    assert.equal(afterLeavePart.participation.status, "WITHDRAWN");
    assert.equal(afterLeavePart.privateDetails, null);

    // Withdrawn user can rejoin eligible experience
    const rejoinRes = await fetch(apiBase + `/experiences/${instantExp.id}/join`, {
      method: "POST",
      headers: { Authorization: "Bearer " + winner.token },
    });
    assert.equal(rejoinRes.status, 200);

    // 3. Approval-based joining, concurrent approvals, rejection, and removal
    const approvalRes = await fetch(apiBase + "/experiences", {
      method: "POST",
      headers: { Authorization: "Bearer " + host.token, "Content-Type": "application/json" },
      body: JSON.stringify({
        title: "Tea Estate Photo Walk",
        description: "Morning photography session with host approval.",
        categoryId: category.id,
        locationId: location.id,
        meetingPoint: "Private Tea Gate B",
        startsAt: futureStart,
        endsAt: futureEnd,
        maxCapacity: 2,
        joiningMethod: "APPROVAL_REQUIRED",
      }),
    });
    const approvalExp = await readData<{ id: string }>(approvalRes);
    await fetch(apiBase + `/experiences/${approvalExp.id}/publish`, {
      method: "POST",
      headers: { Authorization: "Bearer " + host.token },
    });

    // Alice, Bob, Carol all submit PENDING requests (pending requests do not consume capacity)
    await fetch(apiBase + `/experiences/${approvalExp.id}/join`, {
      method: "POST",
      headers: { Authorization: "Bearer " + alice.token, "Content-Type": "application/json" },
      body: JSON.stringify({ message: "Bringing my 35mm camera!" }),
    });
    await fetch(apiBase + `/experiences/${approvalExp.id}/join`, {
      method: "POST",
      headers: { Authorization: "Bearer " + bob.token, "Content-Type": "application/json" },
      body: JSON.stringify({ message: "Excited to join." }),
    });
    await fetch(apiBase + `/experiences/${approvalExp.id}/join`, {
      method: "POST",
      headers: { Authorization: "Bearer " + carol.token, "Content-Type": "application/json" },
      body: JSON.stringify({ message: "Hope there is room." }),
    });

    // Pending participant does not get private meetingPoint
    const alicePending = await readData<{ privateDetails: unknown; confirmedCount: number }>(
      await fetch(apiBase + `/experiences/${approvalExp.id}/participation`, {
        headers: { Authorization: "Bearer " + alice.token },
      })
    );
    assert.equal(alicePending.privateDetails, null);
    assert.equal(alicePending.confirmedCount, 0);

    // Non-host cannot list participants or approve
    assert.equal(
      (
        await fetch(apiBase + `/experiences/${approvalExp.id}/participants`, {
          headers: { Authorization: "Bearer " + alice.token },
        })
      ).status,
      403
    );

    const participantsList = await readData<{
      items: { id: string; user: { username: string; email?: string }; message: string }[];
    }>(
      await fetch(apiBase + `/experiences/${approvalExp.id}/participants`, {
        headers: { Authorization: "Bearer " + host.token },
      })
    );
    assert.equal(participantsList.items.length, 3);
    assert.equal("email" in participantsList.items[0].user, false);

    const pAlice = participantsList.items.find((p) => p.user.username === "alice_rai")!;
    const pBob = participantsList.items.find((p) => p.user.username === "bob_sherpa")!;
    const pCarol = participantsList.items.find((p) => p.user.username === "carol_lepcha")!;

    // Approve Alice (capacity now 1/2)
    assert.equal(
      (
        await fetch(
          apiBase + `/experiences/${approvalExp.id}/participants/${pAlice.id}/approve`,
          { method: "POST", headers: { Authorization: "Bearer " + host.token } }
        )
      ).status,
      200
    );

    // Concurrent host approvals for the final remaining spot (Bob vs Carol)
    const [appBob, appCarol] = await Promise.all([
      fetch(apiBase + `/experiences/${approvalExp.id}/participants/${pBob.id}/approve`, {
        method: "POST",
        headers: { Authorization: "Bearer " + host.token },
      }),
      fetch(apiBase + `/experiences/${approvalExp.id}/participants/${pCarol.id}/approve`, {
        method: "POST",
        headers: { Authorization: "Bearer " + host.token },
      }),
    ]);
    assert.deepEqual([appBob.status, appCarol.status].sort(), [200, 409]);

    const approvedSecond =
      appBob.status === 200 ? { user: bob, p: pBob } : { user: carol, p: pCarol };
    const remainingPending =
      appBob.status === 200 ? { user: carol, p: pCarol } : { user: bob, p: pBob };

    // Capacity reduction below confirmed count (2 -> 1) is rejected
    assert.equal(
      (
        await fetch(apiBase + `/experiences/${approvalExp.id}`, {
          method: "PATCH",
          headers: { Authorization: "Bearer " + host.token, "Content-Type": "application/json" },
          body: JSON.stringify({ maxCapacity: 1 }),
        })
      ).status,
      409
    );

    // Reject remaining pending request -> cannot rejoin
    assert.equal(
      (
        await fetch(
          apiBase +
            `/experiences/${approvalExp.id}/participants/${remainingPending.p.id}/reject`,
          { method: "POST", headers: { Authorization: "Bearer " + host.token } }
        )
      ).status,
      200
    );
    assert.equal(
      (
        await fetch(apiBase + `/experiences/${approvalExp.id}/join`, {
          method: "POST",
          headers: { Authorization: "Bearer " + remainingPending.user.token },
        })
      ).status,
      403
    );

    // Remove confirmed participant -> cannot rejoin, spot becomes available
    assert.equal(
      (
        await fetch(
          apiBase +
            `/experiences/${approvalExp.id}/participants/${approvedSecond.p.id}/remove`,
          { method: "POST", headers: { Authorization: "Bearer " + host.token } }
        )
      ).status,
      200
    );
    assert.equal(
      (
        await fetch(apiBase + `/experiences/${approvalExp.id}/join`, {
          method: "POST",
          headers: { Authorization: "Bearer " + approvedSecond.user.token },
        })
      ).status,
      403
    );

    // 4. Bookmarks uniqueness & saved list
    assert.equal(
      (
        await fetch(apiBase + `/experiences/${approvalExp.id}/save`, {
          method: "POST",
          headers: { Authorization: "Bearer " + alice.token },
        })
      ).status,
      200
    );
    assert.equal(
      (
        await fetch(apiBase + `/experiences/${approvalExp.id}/save`, {
          method: "POST",
          headers: { Authorization: "Bearer " + alice.token },
        })
      ).status,
      200
    );
    assert.equal(await db.savedExperience.count({ where: { userId: alice.id } }), 1);

    const savedList = await readData<{
      items: { experience: { id: string; isSaved: boolean } }[];
    }>(
      await fetch(apiBase + "/account/saved-experiences", {
        headers: { Authorization: "Bearer " + alice.token },
      })
    );
    assert.equal(savedList.items.length, 1);
    assert.equal(savedList.items[0].experience.isSaved, true);

    assert.equal(
      (
        await fetch(apiBase + `/experiences/${approvalExp.id}/save`, {
          method: "DELETE",
          headers: { Authorization: "Bearer " + alice.token },
        })
      ).status,
      200
    );
    assert.equal(await db.savedExperience.count({ where: { userId: alice.id } }), 0);

    // 5. Public profile privacy & suspended account exclusion
    const pubProfile = await readData<Record<string, unknown>>(
      await fetch(apiBase + `/users/${host.username}`)
    );
    assert.equal(pubProfile.username, host.username);
    assert.equal("email" in pubProfile, false);
    assert.equal("neonIdentityId" in pubProfile, false);
    assert.ok(Array.isArray(pubProfile.hostedExperiences));

    // Suspended account returns 404
    assert.equal((await fetch(apiBase + `/users/${suspended.username}`)).status, 404);

    // 6. Cancelling an experience preserves records and prevents further joining
    assert.equal(
      (
        await fetch(apiBase + `/experiences/${approvalExp.id}/cancel`, {
          method: "POST",
          headers: { Authorization: "Bearer " + host.token },
        })
      ).status,
      200
    );
    assert.equal(
      (
        await fetch(apiBase + `/experiences/${approvalExp.id}/join`, {
          method: "POST",
          headers: { Authorization: "Bearer " + host.token },
        })
      ).status,
      409
    );

    const aliceHistory = await readData<{
      items: { experience: { id: string; temporalState: string } }[];
    }>(
      await fetch(apiBase + "/account/participations?view=going", {
        headers: { Authorization: "Bearer " + alice.token },
      })
    );
    const cancelledRecord = aliceHistory.items.find((i) => i.experience.id === approvalExp.id);
    assert.ok(cancelledRecord);
    assert.equal(cancelledRecord.experience.temporalState, "CANCELLED");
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
