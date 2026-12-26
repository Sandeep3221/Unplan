import { expect, test } from "@playwright/test";

for (const width of [320, 360, 375, 390, 414, 430, 768, 1024, 1440]) {
  for (const colorScheme of ["light", "dark"] as const) {
    test(`landing fits ${width}px in ${colorScheme} and keeps keyboard access`, async ({ page }, testInfo) => {
      await page.setViewportSize({ width, height: 900 });
      await page.emulateMedia({ colorScheme });
      const response = await page.goto("/");
      expect(response?.headers()["content-security-policy"]).toMatch(/script-src .*'nonce-/);
      await expect(page.locator("h1")).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      await page.keyboard.press("Tab");
      const skip = page.getByRole("link", { name: "Skip to content" });
      await expect(skip).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("main")).toBeFocused();
      const opposite = colorScheme === "dark" ? "light" : "dark";
      await page.getByRole("button", { name: `Switch to ${opposite} mode` }).click();
      await expect(page.locator("html")).toHaveAttribute("data-theme", opposite);
      await page.getByRole("button", { name: `Switch to ${colorScheme} mode` }).click();
      if (width < 768) {
        const menu = page.getByRole("button", { name: "Open navigation menu" });
        await menu.click();
        await expect(page.getByRole("navigation", { name: "Mobile navigation" })).toBeVisible();
        await page.keyboard.press("Escape");
        await expect(menu).toBeFocused();
        await expect(menu).toHaveAttribute("aria-expanded", "false");
      }
      await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
      await page.screenshot({ path: testInfo.outputPath("landing.png") });
    });
  }
}

test("private routes require a session", async ({ request }) => {
  for (const path of ["/home/discover", "/onboarding", "/communities/new", "/messages", "/notifications", "/safety", "/admin"]) {
    const response = await request.get(path, { maxRedirects: 0 });
    expect(response.status()).toBe(307);
    expect(response.headers().location).toContain("/auth/login");
    expect(response.headers()["cache-control"]).toContain("no-store");
  }
});

test("an unreachable API shows a retry page instead of a missing record", async ({ page }) => {
  for (const path of ["/experiences/morning-ride", "/communities/foothills", "/users/mira", "/explore"]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { name: "This page did not load" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
    await expect(page.locator('meta[name="robots"][content*="noindex"]')).toHaveCount(0);
  }
});

test("sign-in form has accessible controls", async ({ page }) => {
  await page.goto("/auth/login");
  await expect(page.getByRole("textbox", { name: "Email address" })).toBeVisible();
  await expect(page.getByLabel("Password", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Sign in", exact: true })).toBeVisible();
});

test("manifest and the existing worker provide an offline fallback without cached responses", async ({ page, context, request }) => {
  const manifest = await (await request.get("/manifest.webmanifest")).json();
  expect(manifest).toMatchObject({ display: "standalone", start_url: "/", scope: "/" });
  expect(manifest.icons.some((icon: { purpose: string }) => icon.purpose === "maskable")).toBe(true);
  await page.goto("/");
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
  await context.setOffline(true);
  await page.goto("/guidelines");
  await expect(page.getByRole("heading", { name: "You’re offline" })).toBeVisible();
  expect(await page.evaluate(() => caches.keys())).toEqual([]);
});
