import assert from "node:assert/strict";
import { once } from "node:events";
import { execFile } from "node:child_process";
import { readdir, readFile } from "node:fs/promises";
import { promisify } from "node:util";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import { pino } from "pino";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client.ts";
import { createApp } from "../src/app.ts";
import { onboarding, profileUpdate } from "../src/modules/users/validation.ts";
import { readProfile, saveProfile, syncIdentity } from "../src/modules/users/users.service.ts";

test("health and private HTTP boundaries without a session", async () => {
  let databaseReady = false;
  const app = createApp({ corsOrigins: [], logger: pino({level:"silent"}), checkDatabase: async () => databaseReady });
  const server = app.listen(0, "127.0.0.1");
  try {
    await once(server, "listening");
    const address = server.address();
    assert.ok(address && typeof address === "object");
    const api = "http://127.0.0.1:" + address.port + "/api/v1";
    assert.equal((await fetch(api + "/health")).status, 200);
    assert.equal((await fetch(api + "/ready")).status, 503);
    databaseReady = true;
    assert.equal((await fetch(api + "/ready")).status, 200);
    for (const authorization of ["", "Bearer invalid"]) {
      const res = await fetch(api + "/account/me", {headers: { authorization }});
      assert.equal(res.status, 401);
      assert.match(res.headers.get("cache-control") ?? "", /no-store/);
      assert.match(res.headers.get("vary") ?? "", /Authorization/i);
      assert.deepEqual(await res.json(), {success: false, error: {code: "UNAUTHORIZED", message: "Sign in to continue."}});
    }
  } finally { server.closeAllConnections(); server.close(); }
});

test("client rate limit, preflight caching and unexpected error logs", async () => {
  const lines: string[] = [];
  const failingDb = { category: { findMany: async () => { throw new Error("secret connection text"); } } };
  const app = createApp({
    corsOrigins: ["https://app.example.test"],
    logger: pino({ level: "error" }, { write: (line: string) => void lines.push(line) }),
    checkDatabase: async () => true,
    db: failingDb as unknown as PrismaClient,
  });
  const server = app.listen(0, "127.0.0.1");
  try {
    await once(server, "listening");
    const address = server.address();
    assert.ok(address && typeof address === "object");
    const api = "http://127.0.0.1:" + address.port + "/api/v1";

    assert.equal((await fetch(api + "/categories")).status, 500);
    const entry = JSON.parse(lines.find((line) => line.includes("Unhandled request error")) ?? "{}");
    assert.equal(entry.errorName, "Error");
    assert.equal(entry.route, "/categories");
    assert.ok(entry.stack.length > 0);
    assert.equal(lines.join("").includes("secret connection text"), false);

    const preflight = await fetch(api + "/account/me", {
      method: "OPTIONS",
      headers: { Origin: "https://app.example.test", "Access-Control-Request-Method": "GET" },
    });
    assert.equal(preflight.headers.get("access-control-max-age"), "7200");

    const visit = (ip?: string) => fetch(api + "/missing", { headers: ip ? { "CF-Connecting-IP": ip } : {} });
    for (let batch = 0; batch < 12; batch++) {
      await Promise.all(Array.from({ length: 50 }, async () => (await visit("203.0.113.1")).arrayBuffer()));
    }
    assert.equal((await visit("203.0.113.1")).status, 429);
    assert.equal((await visit("203.0.113.2")).status, 404);
    assert.equal((await visit()).status, 404, "visitors behind an unidentified proxy are not limited together");
  } finally { server.closeAllConnections(); server.close(); }
});

test("profile inputs reject privileged fields and incomplete onboarding", () => {
  for (const key of ["role", "status", "neonIdentityId", "onboardingComplete", "email"]) {
    assert.equal(profileUpdate.safeParse({ bio: "Hello", [key]: "someone else" }).success, false);
  }
  assert.equal(onboarding.safeParse({ displayName: "Sam", username: "sam", interestIds: [] }).success, false);
});

test("migration, repeatable seed, identity uniqueness and atomic onboarding", async () => {
  const pg = await PGlite.create();
  const socket = new PGLiteSocketServer({ db: pg, host: "127.0.0.1", port: 0 });
  await socket.start();
  const databaseUrl = "postgresql://postgres@" + socket.getServerConn() + "/postgres";
  // The embedded database exposes one PostgreSQL session.
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: databaseUrl, max: 1 }) });
  try {
    const migrationsDir = new URL("../prisma/migrations/", import.meta.url);
    const entries = await readdir(migrationsDir, { withFileTypes: true });
    const migrationDirs = entries.filter((entry) => entry.isDirectory()).map((entry) => entry.name).sort();
    for (const dir of migrationDirs) {
      const sql = await readFile(new URL(`${dir}/migration.sql`, migrationsDir), "utf8");
      await pg.exec(sql);
    }
    for (let i = 0; i < 2; i++) {
      await promisify(execFile)(process.execPath, ["prisma/seed.ts"], {env: {...process.env, DATABASE_URL: databaseUrl}});
    }
    assert.equal(await db.location.count(), 5);
    assert.equal(await db.interest.count(), 12);
    assert.equal(await db.category.count(), 11);
    const identity = { sub: "test-one", email: "one@example.test", emailVerified: true };
    const [first, repeated] = await Promise.all([syncIdentity(db, identity), syncIdentity(db, identity)]);
    assert.equal(repeated.id, first.id);
    assert.equal(await db.user.count(), 1);
    const second = await syncIdentity(db, { ...identity, sub: "test-two" });
    const location = await db.location.findFirstOrThrow();
    const interest = await db.interest.findFirstOrThrow();
    const fields = onboarding.parse({ displayName: "Hill Walker", username: "Trail_Walker",
      locationId: location.id, interestIds: [interest.id] });
    const profile = await saveProfile(db, first.id, fields, true);
    assert.equal(profile.username, "trail_walker");
    assert.equal(profile.onboardingComplete, true);
    assert.equal(profile.interests.length, 1);
    assert.deepEqual(await readProfile(db, first.id), profile);
    await assert.rejects(saveProfile(db, second.id, fields, true), { code: "P2002" });
    const persisted = await pg.query<{ onboardingComplete: boolean }>(
      'SELECT "onboardingComplete" FROM "User" WHERE id = $1', [second.id]);
    assert.equal(persisted.rows[0].onboardingComplete, false);
  } finally { await db.$disconnect(); await socket.stop(); await pg.close(); }
});
