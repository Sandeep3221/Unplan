import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";
import { QueryObserver } from "@tanstack/react-query";

const require = createRequire(import.meta.url);

function load(path, mocks = {}, globals = {}) {
  const source = readFileSync(path, "utf8");
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  }).outputText;
  const exports = {};
  vm.runInNewContext(compiled, {
    exports, Error, Headers, FormData, AbortController, atob, Response, Event, CustomEvent,
    require(name) { return name in mocks ? mocks[name] : require(name); },
    ...globals,
  });
  return exports;
}

const startedAt = 1_800_000_000_000;

function jwt(sub, validFor = 60, suffix = "fixture") {
  const payload = Buffer.from(JSON.stringify({ sub, exp: startedAt / 1000 + validFor })).toString("base64url");
  return `header.${payload}.${suffix}`;
}

function loadTokens(token) {
  let now = startedAt;
  class FixtureDate extends Date {
    static now() { return now; }
  }
  const manager = load("src/lib/auth/token.ts", { "./client": { authClient: { token } } }, { Date: FixtureDate });
  manager.setBearerIdentity("member-a");
  return { manager, advance(ms) { now += ms; } };
}

test("concurrent API calls share a JWT and refresh before its actual expiration", async () => {
  let fetched = 0;
  const { manager, advance } = loadTokens(async () => {
    fetched++;
    await new Promise((resolve) => setImmediate(resolve));
    return { data: { token: jwt("member-a", 60 * fetched) } };
  });
  const initial = await Promise.all(Array.from({ length: 20 }, () => manager.getBearerToken()));
  assert.deepEqual(new Set(initial), new Set([jwt("member-a")]));
  advance(44_000);
  assert.equal(await manager.getBearerToken(), jwt("member-a"));
  advance(2_000);
  assert.equal(await manager.getBearerToken(), jwt("member-a", 120));
  assert.equal(fetched, 2);
});

test("expired and opaque tokens are never used, and failed refreshes back off", async () => {
  for (const value of [jwt("member-a", -1), "opaque-session", jwt("member-b")]) {
    let fetched = 0;
    const { manager, advance } = loadTokens(async () => {
      fetched++;
      return { data: { token: value } };
    });
    await assert.rejects(manager.getBearerToken(), /Your session is unavailable/);
    await assert.rejects(manager.getBearerToken(), /Your session is unavailable/);
    assert.equal(fetched, 1);
    advance(3_001);
    await assert.rejects(manager.getBearerToken(), /Your session is unavailable/);
    assert.equal(fetched, 2);
  }
});

test("clearing auth drops in-flight tokens and an identity change cannot reuse the previous JWT", async () => {
  let resolve;
  let calls = 0;
  const { manager } = loadTokens(() => {
    if (++calls === 1) return new Promise((done) => { resolve = done; });
    return Promise.resolve({ data: { token: jwt("member-b") } });
  });
  const former = manager.getBearerToken();
  await new Promise((started) => setImmediate(started));
  manager.clearBearerToken();
  manager.setBearerIdentity("member-b");
  resolve({ data: { token: jwt("member-a") } });
  await assert.rejects(former, /Your session is unavailable/);
  assert.equal(await manager.getBearerToken(), jwt("member-b"));
  assert.equal(calls, 2);
});

test("an unauthorized read can renew once while a mutation is never replayed", async () => {
  for (const method of ["GET", "POST"]) {
    let reads = 0;
    const requests = [];
    const { manager } = loadTokens(async () => ({ data: { token: jwt("member-a", 60, `token${++reads}`) } }));
    const { apiFetch } = load("src/lib/api-client.ts", { "@/lib/auth/token": manager }, {
      async fetch(url, options) {
        requests.push({ url, ...options, headers: new Headers(options.headers) });
        return new Response(null, { status: requests.length === 1 ? 401 : 200 });
      },
    });
    const response = await apiFetch("https://api.example.test/api/v1/account/me", { method });
    const canRetry = method === "GET";
    assert.equal(requests.length, canRetry ? 2 : 1);
    assert.equal(reads, canRetry ? 2 : 1);
    assert.equal(response.status, canRetry ? 200 : 401);
    assert.equal(requests[0].headers.get("authorization"), "Bearer " + jwt("member-a", 60, "token1"));
    assert.equal(requests[0].cache, "no-store");
    assert.equal(requests[0].credentials, "omit");
  }
});

test("account profiles retain the incomplete onboarding payload and report inactive accounts", async () => {
  const profile = { onboardingComplete: false, username: null };
  const accessEvents = [];
  let inactive = false;
  const { account } = load("src/services/account.ts", {
    "@/lib/api": { apiBaseUrl: "https://api.example.test/api/v1" },
    "@/lib/auth/token": { SessionUnavailableError: class extends Error {} },
    "@/lib/api-client": {
      async apiFetch(url) {
        assert.equal(url, "https://api.example.test/api/v1/account/me");
        return inactive
          ? Response.json({ success: false, error: { code: "ACCOUNT_INACTIVE" } }, { status: 403 })
          : Response.json({ success: true, data: profile });
      },
      notifyAccountAccessLost: (code) => accessEvents.push(code),
    },
  });
  assert.deepEqual(await account("/me"), profile);
  inactive = true;
  await assert.rejects(account("/me"), { code: "ACCOUNT_INACTIVE" });
  assert.deepEqual(accessEvents, ["ACCOUNT_INACTIVE"]);
});

test("member cache keys isolate users and private discovery records are removed when the last observer leaves", () => {
  const { createMemberQueryClient, memberKey } = load("src/hooks/member-queries.ts", {
    "@/services/account": {}, "@/services/experiences": {},
  });
  const client = createMemberQueryClient(() => {});
  const profileA = memberKey("member-a", "profile");
  client.setQueryData(profileA, { name: "Member A" });
  assert.equal(client.getQueryData(memberKey("member-b", "profile")), undefined);
  const discovery = memberKey("member-a", "discover", { locationId: "north" });
  const query = new QueryObserver(client, { queryKey: discovery, meta: { mixedAccess: true }, enabled: false });
  const unsubscribe = query.subscribe(() => {});
  client.setQueryData(discovery, { pages: [{ items: [{ community: { visibility: "PRIVATE" } }] }] });
  unsubscribe();
  assert.equal(client.getQueryData(discovery), undefined);
  const saved = memberKey("member-a", "saved", 1);
  const savedObserver = new QueryObserver(client, { queryKey: saved, meta: { mixedAccess: true }, enabled: false });
  const stopSaved = savedObserver.subscribe(() => {});
  client.setQueryData(saved, { items: [{ experience: { community: { visibility: "PRIVATE" } } }] });
  stopSaved();
  assert.equal(client.getQueryData(saved), undefined);
  assert.deepEqual(client.getQueryData(profileA), { name: "Member A" });
  client.clear();
  assert.equal(client.getQueryData(profileA), undefined);
});

test("updating a bookmark reconciles the identity's cached discovery filters", () => {
  const { createMemberQueryClient, memberKey, updateDiscoveryBookmark } = load("src/hooks/member-queries.ts", {
    "@/services/account": {}, "@/services/experiences": {},
  });
  const client = createMemberQueryClient(() => {});
  const nearby = memberKey("member-a", "discover", { locationId: "north" });
  const explore = memberKey("member-a", "discover", { locationId: "" });
  const other = memberKey("member-b", "discover", { locationId: "north" });
  const page = { pages: [{ items: [{ id: "ride", isSaved: true }] }], pageParams: [1] };
  for (const key of [nearby, explore, other]) client.setQueryData(key, page);
  updateDiscoveryBookmark(client, "member-a", "ride", false);
  assert.equal(client.getQueryData(nearby).pages[0].items[0].isSaved, false);
  assert.equal(client.getQueryData(explore).pages[0].items[0].isSaved, false);
  assert.equal(client.getQueryData(other).pages[0].items[0].isSaved, true);
  client.clear();
});

test("Realtime reconciles an initial signal, pauses REST when hidden, and stops on revocation", async () => {
  const document = Object.assign(new EventTarget(), { visibilityState: "visible" });
  const window = { setInterval, clearInterval, setTimeout, clearTimeout };
  let update;
  let subscribed = 0;
  let unsubscribed = 0;
  let refreshed = 0;
  let revoked = 0;
  let reject = false;
  const { subscribeRealtimeSignal } = load("src/lib/realtime/client.ts", {
    "@neon/realtime/client": {
      QueryRefreshController: class { start() {} stop() {} },
      createRealtimeClient: () => ({
        subscribe() {
          subscribed++;
          return {
            onUpdate(fn) { update = fn; return () => {}; },
            onStateChange() { return () => {}; },
            unsubscribe() { unsubscribed++; },
          };
        },
      }),
    },
  }, { document, window });
  const stop = subscribeRealtimeSignal({
    async fetchDescriptor() { return { enabled: true, url: "wss://fixture.example.test", sealedQuery: {} }; },
    async onSignal() {
      refreshed++;
      if (reject) throw Object.assign(new Error("Revoked"), { status: 403 });
    },
    onAccessRevoked() { revoked++; },
  });
  const flush = () => new Promise((resolve) => setImmediate(resolve));
  await flush();
  assert.equal(subscribed, 1);
  update();
  await flush();
  assert.equal(refreshed, 1);
  document.visibilityState = "hidden";
  update();
  assert.equal(refreshed, 1);
  reject = true;
  document.visibilityState = "visible";
  document.dispatchEvent(new Event("visibilitychange"));
  await flush();
  assert.equal(refreshed, 2);
  assert.equal(revoked, 1);
  stop();
  assert.equal(unsubscribed, 1);
});
