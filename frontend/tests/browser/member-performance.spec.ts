import { createHmac } from "node:crypto";
import { resolve } from "node:path";
import { expect, test, type BrowserContext, type Locator } from "@playwright/test";
import { installMobileFixtures } from "./mobile-fixtures";
import { collection, draft, first, profile } from "../visual-app/data";

const origin = `http://127.0.0.1:${process.env.UNPLAN_BROWSER_PORT ?? "3131"}`;
const fixtureSecret = "local-browser-fixture-with-no-provider-access";

export async function setFixtureSession(context: BrowserContext, id = "mira") {
  const now = new Date().toISOString();
  const exp = Math.floor(Date.now() / 1000) + 600;
  const header = Buffer.from(JSON.stringify({ alg: "HS256" })).toString("base64url");
  const body = Buffer.from(JSON.stringify({ exp, sub: id,
    session: { id: `session-${id}`, userId: id, token: "fixture-opaque-session", createdAt: now, updatedAt: now, expiresAt: new Date(exp * 1000).toISOString() },
    user: { id, email: `${id}@example.test`, name: id, emailVerified: true, createdAt: now, updatedAt: now },
  })).toString("base64url");
  const signature = createHmac("sha256", fixtureSecret).update(`${header}.${body}`).digest("base64url");
  await context.addCookies([
    { name: "__Secure-neon-auth.session_token", value: "fixture-opaque-session", domain: "127.0.0.1", path: "/", secure: true },
    { name: "__Secure-neon-auth.local.session_data", value: `${header}.${body}.${signature}`, domain: "127.0.0.1", path: "/", secure: true },
  ]);
}

test("restricted discovery reauthorizes after leaving the route", async ({ page, context }) => {
  test.skip(Boolean(process.env.UNPLAN_PERF_BASELINE), "Phase 9H regression");
  await page.setViewportSize({ width: 390, height: 844 });
  await setFixtureSession(context);
  await installMobileFixtures(page, "populated", { origin, apiOrigin: "https://api.example.test" });
  let allowed = true;
  let returnResponse: () => void = () => {};
  const waited = new Promise<void>((resolve) => { returnResponse = resolve; });
  await page.route(/https:\/\/api\.example\.test\/api\/v1\/experiences(?:\?|$)/, async (route) => {
    if (route.request().method() !== "GET") return route.fallback();
    if (!allowed) await waited;
    await route.fulfill({ json: { success: true, data: collection(allowed ? [
      { ...first, title: "Members-only fixture ride", community: { ...first.community, visibility: "PRIVATE" } },
    ] : [first]) } });
  });
  try {
    await page.goto("/home/discover");
    await expect(page.getByRole("heading", { name: "Members-only fixture ride" })).toBeVisible();
    const tabs = page.getByRole("navigation", { name: "Mobile navigation" });
    await tabs.getByRole("link", { name: "Clubs" }).click();
    await expect(page.getByRole("heading", { name: "Communities", exact: true })).toBeVisible();
    allowed = false;
    await tabs.getByRole("link", { name: "Discover" }).click();
    await expect(page.getByRole("status", { name: "Loading experiences" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Members-only fixture ride" })).toHaveCount(0);
    returnResponse();
    await expect(page.getByRole("heading", { name: first.title! })).toBeVisible();
  } finally {
    returnResponse();
  }
});

test("publishing a draft refreshes the active activities query", async ({ page, context }) => {
  test.skip(Boolean(process.env.UNPLAN_PERF_BASELINE), "Phase 9H regression");
  await setFixtureSession(context);
  await installMobileFixtures(page, "populated", { origin, apiOrigin: "https://api.example.test" });
  let published = false;
  let hostingReads = 0;
  await page.route(/https:\/\/api\.example\.test\/api\/v1\/account\/experiences\?/, async (route) => {
    if (route.request().method() !== "GET") return route.fallback();
    hostingReads++;
    await route.fulfill({ json: { success: true, data: [published
      ? { ...draft, status: "PUBLISHED", temporalState: "UPCOMING" }
      : draft] } });
  });
  await page.route("https://api.example.test/api/v1/experiences/draft-1/publish", async (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    published = true;
    await route.fulfill({ json: { success: true, data: { ...draft, status: "PUBLISHED" } } });
  });
  await page.goto("/home/my-activities");
  await page.getByRole("button", { name: "Publish", exact: true }).click();
  await expect.poll(() => hostingReads).toBe(2);
  await expect(page.getByRole("button", { name: "Publish", exact: true })).toHaveCount(0);
});

test("session logout clears member state and the next identity loads its own profile", async ({ page, context }) => {
  test.skip(Boolean(process.env.UNPLAN_PERF_BASELINE), "Phase 9H regression");
  await page.setViewportSize({ width: 390, height: 844 });
  await setFixtureSession(context);
  await installMobileFixtures(page, "populated", { origin, apiOrigin: "https://api.example.test" });
  await page.goto("/home/profile");
  await expect(page.getByRole("heading", { name: profile.displayName! })).toBeVisible();
  await page.getByRole("button", { name: "Sign out", exact: true }).click();
  await expect(page).toHaveURL(origin + "/");
  await page.goto("/home/profile");
  await expect(page).toHaveURL(/\/auth\/login/);

  const id = "cedar";
  const exp = Math.floor(Date.now() / 1000) + 600;
  const token = `fixture.${Buffer.from(JSON.stringify({ sub: id, exp })).toString("base64url")}.second`;
  await setFixtureSession(context, id);
  await page.route(origin + "/api/auth/token", (route) => route.fulfill({ json: { token } }));
  await page.route(origin + "/api/auth/get-session", (route) => route.fulfill({ json: {
    session: { id: `session-${id}`, userId: id, token: "opaque" },
    user: { id, emailVerified: true },
  } }));
  await page.route("https://api.example.test/api/v1/account/me", async (route) => {
    if (route.request().method() !== "GET") return route.fallback();
    expect(route.request().headers().authorization).toBe("Bearer " + token);
    await route.fulfill({ json: { success: true, data: { ...profile, username: id, displayName: "Cedar Fixture" } } });
  });
  await page.goto("/home/profile");
  await expect(page.getByRole("heading", { name: "Cedar Fixture" })).toBeVisible();
  await expect(page.getByRole("heading", { name: profile.displayName! })).toHaveCount(0);
});

test("protected covers start near the viewport and release their object URLs on departure", async ({ page, context }) => {
  test.skip(Boolean(process.env.UNPLAN_PERF_BASELINE), "Phase 9H regression");
  await page.setViewportSize({ width: 390, height: 844 });
  await setFixtureSession(context);
  await installMobileFixtures(page, "populated", { origin, apiOrigin: "https://api.example.test" });
  const covers: string[] = [];
  await page.addInitScript(() => {
    const urls: string[] = [];
    const revoke = URL.revokeObjectURL.bind(URL);
    URL.revokeObjectURL = (url) => { urls.push(url); revoke(url); };
    Object.assign(window, { revokedFixtureMedia: urls });
  });
  await page.route(/https:\/\/api\.example\.test\/api\/v1\/experiences\?/, (route) => route.fulfill({
    json: { success: true, data: collection(Array.from({ length: 8 }, (_, i) => ({
      ...first, id: `plan-${i}`, slug: `plan-${i}`, title: `Private plan ${i}`,
      community: { ...first.community, visibility: "PRIVATE" },
      coverImage: { ...first.coverImage, id: `cover-${i}`, url: `/api/v1/experiences/plan-${i}/cover` },
    }))) },
  }));
  await page.route(/https:\/\/api\.example\.test\/api\/v1\/experiences\/plan-\d+\/cover/, async (route) => {
    if (route.request().method() !== "GET") return route.fallback();
    covers.push(new URL(route.request().url()).pathname);
    await route.fulfill({ path: resolve("public/images/bike-ride.jpg") });
  });
  await page.goto("/home/discover");
  await expect.poll(() => covers.includes("/api/v1/experiences/plan-0/cover")).toBe(true);
  expect(covers).not.toContain("/api/v1/experiences/plan-7/cover");
  await page.getByRole("heading", { name: "Private plan 7" }).scrollIntoViewIfNeeded();
  await expect.poll(() => covers.includes("/api/v1/experiences/plan-7/cover")).toBe(true);
  await page.getByRole("navigation", { name: "Mobile navigation" }).getByRole("link", { name: "Clubs" }).click();
  await expect.poll(() => page.evaluate(() => Reflect.get(window, "revokedFixtureMedia").length)).toBeGreaterThan(0);
});

test("returning through history restores a warm feed's mobile scroll position", async ({ page, context }) => {
  test.skip(Boolean(process.env.UNPLAN_PERF_BASELINE), "Phase 9H regression");
  await page.setViewportSize({ width: 390, height: 844 });
  await setFixtureSession(context);
  await installMobileFixtures(page, "populated", { origin, apiOrigin: "https://api.example.test" });
  await page.goto("/home/discover");
  await expect(page.getByRole("heading", { name: first.title! })).toBeVisible();
  const top = await page.evaluate(() => { window.scrollTo(0, 420); return window.scrollY; });
  expect(top).toBeGreaterThan(100);
  await page.getByRole("navigation", { name: "Mobile navigation" }).getByRole("link", { name: "Clubs" }).click();
  await expect(page.getByRole("heading", { name: "Communities", exact: true })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole("heading", { name: first.title! })).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(top);
});

test("member tools share global signals and open a conversation signal only in its thread", async ({ page, context }) => {
  test.skip(Boolean(process.env.UNPLAN_PERF_BASELINE), "Phase 9H regression");
  await page.setViewportSize({ width: 390, height: 844 });
  await setFixtureSession(context);
  await installMobileFixtures(page, "populated", { origin, apiOrigin: "https://api.example.test" });
  const paths: string[] = [];
  page.on("request", (request) => paths.push(new URL(request.url()).pathname));
  await page.goto("/home/discover");
  const banner = page.getByRole("banner");
  const nav = page.getByRole("navigation", { name: "Mobile navigation" });
  await expect(page.getByRole("heading", { name: first.title! })).toBeVisible();
  const mountedHeader = await banner.elementHandle();
  await nav.getByRole("link", { name: "Host", exact: true }).click();
  await expect(page.getByRole("heading", { name: "What are you planning?" })).toBeVisible();
  await nav.getByRole("link", { name: "Profile", exact: true }).click();
  await expect(page.getByRole("heading", { name: profile.displayName! })).toBeVisible();
  await banner.getByRole("link", { name: /^Messages/ }).click();
  const thread = page.getByRole("link", { name: /Sunday cycle ride/ }).first();
  await expect(thread).toBeVisible();
  expect(paths.filter((path) => path.endsWith("/foothills/realtime"))).toHaveLength(0);
  await thread.click();
  await expect(page.getByRole("textbox", { name: "Message text" })).toBeVisible();
  await expect.poll(() => paths.filter((path) => path.endsWith("/foothills/realtime")).length).toBe(1);
  await banner.getByRole("link", { name: /^Notifications/ }).click();
  await expect(page.getByRole("heading", { name: "Notifications", exact: true })).toBeVisible();
  expect(await mountedHeader?.evaluate((element) => element.isConnected)).toBe(true);
  for (const path of ["/account/me", "/account/realtime/inbox", "/account/realtime/notifications"]) {
    expect(paths.filter((request) => request === "/api/v1" + path), path).toHaveLength(1);
  }
});

for (const width of [390, 1440]) {
  test(`production member navigation at ${width}px`, async ({ page, context }, testInfo) => {
    await page.setViewportSize({ width, height: 844 });
    await setFixtureSession(context);
    await installMobileFixtures(page, "populated", { origin, apiOrigin: "https://api.example.test", delayMs: 80 });
    const cdp = await context.newCDPSession(page);
    await cdp.send("Performance.enable");
    await cdp.send("Profiler.enable");
    await cdp.send("Profiler.startPreciseCoverage", { callCount: true, detailed: true });
    const requests: string[] = [];
    const imageRequests: string[] = [];
    page.on("request", (request) => {
      const path = new URL(request.url()).pathname;
      if (/^\/api\/(?:auth|v1)\//.test(path)) requests.push(path);
      if (request.resourceType() === "image" && path.startsWith("/images/")) imageRequests.push(path);
    });
    await page.addInitScript(() => {
      const durations: Record<string, number> = {};
      const started = new Map<string, number>();
      const observer = new MutationObserver(() => {
        for (const name of ["Loading your profile", "Loading experiences", "Loading communities"]) {
          const visible = document.querySelector(`[aria-label="${name}"]`);
          const previous = started.get(name);
          if (visible && previous === undefined) started.set(name, performance.now());
          if (!visible && previous !== undefined) {
            durations[name] = (durations[name] ?? 0) + performance.now() - previous;
            started.delete(name);
          }
        }
      });
      observer.observe(document, { childList: true, subtree: true });
      Object.assign(window, { fixtureSkeletonDurations: durations });
    });
    const timings = [];
    let originalNav: Awaited<ReturnType<Locator["elementHandle"]>> | null = null;
    const nav = page.getByRole("navigation", { name: width === 390 ? "Mobile navigation" : "Application" });
    const scenario = [
      { name: "Cold Discover", heading: first.title! },
      { name: "First Clubs", link: width === 390 ? "Clubs" : "Communities", heading: "Foothills Cycling Club" },
      { name: "Warm Discover", link: "Discover", heading: first.title! },
      { name: "Warm Clubs", link: width === 390 ? "Clubs" : "Communities", heading: "Foothills Cycling Club" },
      { name: "Second warm Discover", link: "Discover", heading: first.title! },
    ];
    for (const step of scenario) {
      const before = requests.length;
      const start = performance.now();
      if (step.link) await nav.getByRole("link", { name: step.link, exact: true }).click();
      else await page.goto("/home/discover", { waitUntil: "commit" });
      await expect(page.getByRole("heading", { name: step.heading, exact: true }).first()).toBeVisible();
      const visibleMs = Math.round(performance.now() - start);
      if (!step.link) originalNav = await nav.elementHandle();
      else if (!process.env.UNPLAN_PERF_BASELINE) {
        expect(await originalNav?.evaluate((element) => element.isConnected)).toBe(true);
      }
      const resources = await page.evaluate(() => performance.getEntriesByType("resource").map((entry) => {
        const resource = entry as PerformanceResourceTiming;
        return { path: new URL(resource.name).pathname, bytes: resource.transferSize, ms: Math.round(resource.duration) };
      }));
      timings.push({ ...step, visibleMs, requests: requests.slice(before),
        jsBytesCumulative: resources.filter(({ path }) => path.endsWith(".js")).reduce((total, resource) => total + resource.bytes, 0),
        imagesCumulative: imageRequests.length,
        apiDurationsCumulative: resources.filter(({ path }) => path.startsWith("/api/v1/")).map(({ ms }) => ms),
      });
    }
    const { result: coverage } = await cdp.send("Profiler.takePreciseCoverage");
    await cdp.send("Profiler.stopPreciseCoverage");
    const scripts = coverage.filter((script) => script.url.startsWith(origin + "/_next/") && script.url.endsWith(".js"));
    const runtime = await cdp.send("Performance.getMetrics");
    const runtimeMs = Object.fromEntries(runtime.metrics
      .filter(({ name }) => ["ScriptDuration", "LayoutDuration", "RecalcStyleDuration"].includes(name))
      .map(({ name, value }) => [name, Math.round(value * 1000)]));
    if (!process.env.UNPLAN_PERF_BASELINE) {
      for (const path of ["/api/auth/token", "/api/v1/account/me", "/api/v1/categories", "/api/v1/locations",
        "/api/v1/experiences", "/api/v1/communities", "/api/v1/account/realtime/inbox", "/api/v1/account/realtime/notifications"]) {
        expect(requests.filter((request) => request === path), path).toHaveLength(1);
      }
      for (const timing of timings.slice(2)) expect(timing.requests).toEqual([]);
    }
    const result = { timings, requests, imageRequests, runtimeMs, scriptsExecuted: scripts.length,
      functionsExecuted: scripts.flatMap((script) => script.functions).filter((fn) => fn.ranges[0]?.count > 0).length,
      skeletonMs: await page.evaluate(() => Reflect.get(window, "fixtureSkeletonDurations")),
    };
    await testInfo.attach("performance.json", { body: JSON.stringify(result, null, 2), contentType: "application/json" });
    if (process.env.UNPLAN_PERF_SCREENSHOTS === "1") {
      await page.screenshot({ path: testInfo.outputPath(`member-${width}.png`), caret: "initial" });
    }
    console.log(JSON.stringify({ width, ...result }));
  });
}
