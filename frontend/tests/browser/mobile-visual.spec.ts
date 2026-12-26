import { expect, test, type Page } from "@playwright/test";
import { installMobileFixtures } from "./mobile-fixtures";

const capture = process.env.UNPLAN_VISUAL_CAPTURE;
const captureDirectory = process.env.UNPLAN_VISUAL_OUTPUT ?? "test-results/phase-9g";
const title = "Sunday cycle ride through the Mahananda forest";

async function expectNoPageOverflow(page: Page) {
  const size = await page.evaluate(() => ({
    content: document.documentElement.scrollWidth,
    viewport: document.documentElement.clientWidth,
  }));
  expect(size.content).toBeLessThanOrEqual(size.viewport);
}

async function screenshot(page: Page, name: string) {
  if (!capture) return;
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all([...document.images].filter((img) => img.loading !== "lazy" || img.getBoundingClientRect().top < innerHeight)
      .map((img) => img.decode().catch(() => {})));
  });
  await page.screenshot({ path: `${captureDirectory}/${capture}/${name}.png`, caret: "initial" });
}

async function verifyHeader(page: Page, width: number) {
  const banner = page.getByRole("banner").first();
  const brand = banner.getByRole("link", { name: "Unplan home" });
  await expect(brand).toBeVisible();
  const bounds = await banner.evaluate((header) => [...header.querySelectorAll("a, button")]
    .filter((node) => node.getClientRects().length)
    .map((node) => {
      const { left, right, width, height } = node.getBoundingClientRect();
      return { name: node.getAttribute("aria-label") ?? node.textContent?.trim(), left, right, width, height };
    }).sort((left, right) => left.left - right.left));
  expect(bounds.length).toBe(width < 768 ? 3 : 10);
  for (const [index, rectangle] of bounds.entries()) {
    expect(rectangle.left, rectangle.name).toBeGreaterThanOrEqual(15);
    expect(rectangle.right, rectangle.name).toBeLessThanOrEqual(width - 15);
    if (index > 0) expect(rectangle.left, rectangle.name).toBeGreaterThanOrEqual(bounds[index - 1].right - 0.5);
    if (width < 768) {
      expect(rectangle.height).toBeGreaterThanOrEqual(44);
      expect(rectangle.width).toBeGreaterThanOrEqual(44);
    }
  }
  expect(await brand.evaluate((link) => {
    const wordmark = link.lastElementChild!.getBoundingClientRect();
    const brandBox = link.getBoundingClientRect();
    return wordmark.width > 40 && wordmark.right <= brandBox.right &&
      link.contains(document.elementFromPoint(wordmark.right - 2, wordmark.top + wordmark.height / 2));
  })).toBe(true);
}

for (const width of [320, 360, 375, 390, 414, 430, 768, 1024, 1440]) {
  for (const colorScheme of ["light", "dark"] as const) {
    test(`Discover at ${width}px in ${colorScheme}`, async ({ page }) => {
      await installMobileFixtures(page);
      await page.setViewportSize({ width, height: width < 768 ? 780 : 900 });
      await page.emulateMedia({ colorScheme });
      await page.goto("/home/discover");
      await expect(page.getByRole("heading", { name: title })).toBeVisible();
      await expect(page.getByRole("link", { name: "Messages (1005 unread)" })).toBeVisible();
      await verifyHeader(page, width);
      await expectNoPageOverflow(page);

      const search = page.getByRole("searchbox", { name: "Search experiences" });
      await expect(search).toHaveAttribute("placeholder", "Find a plan");
      expect(await search.evaluate((input: HTMLInputElement) => {
        const style = getComputedStyle(input);
        const context = document.createElement("canvas").getContext("2d")!;
        context.font = `${style.fontSize} ${style.fontFamily}`;
        return input.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight)
          >= context.measureText(input.placeholder).width;
      })).toBe(true);

      const mobileNav = page.getByRole("navigation", { name: "Mobile navigation" });
      if (width < 768) {
        await expect(mobileNav.getByRole("link")).toHaveText(["Discover", "Clubs", "Host", "Activities", "Profile"]);
        await expect(mobileNav.getByRole("link", { name: "Discover" })).toHaveAttribute("aria-current", "page");
        const tabs = await mobileNav.getByRole("link").evaluateAll((links) => links.map((link) => ({
          width: link.getBoundingClientRect().width, height: link.getBoundingClientRect().height,
        })));
        for (const tab of tabs) {
          expect(tab.width).toBeCloseTo(width / 5, 0);
          expect(tab.height).toBeGreaterThanOrEqual(44);
        }
        await expect(page.getByRole("link", { name: "Notifications (303 unread)" })).toContainText("99+");
      } else {
        await expect(mobileNav).toBeHidden();
        await expect(page.getByRole("navigation", { name: "Application" }).getByRole("link")).toHaveCount(5);
      }
      await screenshot(page, `discover-${width}-${colorScheme}`);
    });
  }
}

test.describe("320px mobile interactions", () => {
  test.use({ viewport: { width: 320, height: 720 }, hasTouch: true, isMobile: true });

  test("search and staged filters preserve results, focus, and reset", async ({ page }) => {
    await installMobileFixtures(page);
    await page.goto("/home/discover");
    const plan = page.getByRole("heading", { name: title });
    await expect(plan).toBeVisible();
    const sheet = page.getByRole("dialog", { name: "Filters & sort" });
    const trigger = page.getByRole("button", { name: "Open filters" });
    await trigger.click();
    await expect(sheet).toBeVisible();
    await expect(sheet.getByRole("button", { name: "Close filters" })).toBeFocused();
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).overflow)).toBe("hidden");
    await page.keyboard.press("Shift+Tab");
    expect(await page.evaluate(() => {
      const active = document.activeElement;
      return active === document.body || !!active?.closest("dialog");
    })).toBe(true);
    await page.keyboard.press("Escape");
    await expect(sheet).toBeHidden();
    await expect(trigger).toBeFocused();

    await trigger.click();
    await sheet.getByRole("button", { name: "Show results" }).click();
    await expect(plan).toBeVisible();
    await trigger.click();
    await sheet.getByLabel("Town").selectOption("kurseong");
    await sheet.getByLabel("When").selectOption("week");
    await screenshot(page, "filters-320-light");
    await sheet.getByRole("button", { name: "Show results" }).click();
    await expect(page.getByRole("button", { name: /2 active/ })).toBeVisible();
    await expect(page.getByRole("button", { name: /Change town, Kurseong/ })).toBeVisible();
    await expectNoPageOverflow(page);
    await page.getByRole("button", { name: "Clear filters" }).click();
    await expect(trigger).toBeVisible();
    const search = page.getByRole("searchbox", { name: "Search experiences" });
    await search.fill("forest");
    await expect(plan).toBeVisible();
    await page.getByRole("button", { name: "All", exact: true }).click();
    await expect(plan).toBeVisible();

    const save = page.getByRole("button", { name: `Save experience: ${title}` });
    await save.click();
    await expect(save).toHaveAttribute("aria-pressed", "true");
    await page.getByRole("link", { name: "Explore", exact: true }).click();
    await expect(page.getByRole("link", { name: "Explore", exact: true })).toHaveAttribute("aria-current", "page");
    await expect(page.getByRole("button", { name: "Change town, all towns" })).toBeVisible();
  });

  for (const state of ["loading", "empty", "error"] as const) {
    test(`Discover has one ${state} state`, async ({ page }) => {
      await installMobileFixtures(page, state);
      await page.goto("/home/discover");
      const loading = page.getByRole("status", { name: "Loading experiences" });
      const empty = page.getByRole("heading", { name: "No plans in Siliguri yet" });
      const error = page.getByRole("alert").filter({ hasText: "Could not load experiences" });
      await expect({ loading, empty, error }[state]).toBeVisible();
      for (const [name, locator] of Object.entries({ loading, empty, error })) {
        if (name !== state) await expect(locator).toBeHidden();
      }
      await screenshot(page, `discover-${state}-320-light`);
    });
  }

  test("profile photo can be chosen, removed and uploaded with the profile", async ({ page }) => {
    await installMobileFixtures(page);
    const calls: string[] = [];
    let saved: Record<string, unknown> = {};
    const profile = { id: "mira", username: "mira", displayName: "Mira", email: "mira@example.test", bio: null, role: "USER",
      status: "ACTIVE", onboardingComplete: true, profileImageUrl: "/api/v1/avatars/mira/new.webp",
      location: { id: "siliguri", name: "Siliguri" }, interests: [] };
    await page.route(/\/account\/(?:me|avatar|username)(?:\?|$)/, async (route) => {
      const method = route.request().method();
      const path = new URL(route.request().url()).pathname.split("/account")[1];
      if (path === "/username") return route.fulfill({ json: { success: true, data: { available: true } } });
      if (method === "GET" || method === "OPTIONS") return route.fallback();
      calls.push(`${method} ${path}`);
      if (path === "/me") saved = route.request().postDataJSON();
      else expect(route.request().headers()["content-type"]).toContain("multipart/form-data");
      await route.fulfill({ json: { success: true, data: profile } });
    });
    await page.goto("/home/profile");
    await page.getByRole("button", { name: "Edit profile" }).click();
    const file = page.getByLabel("Profile photo file");
    await file.setInputFiles("public/images/camping-host.jpg");
    await expect(page.getByRole("img", { name: "Profile photo" })).toBeVisible();
    await screenshot(page, "profile-photo-320-light");
    await expectNoPageOverflow(page);
    await page.getByRole("button", { name: "Remove" }).click();
    await expect(page.getByRole("img", { name: "Profile photo" })).toHaveCount(0);
    await file.setInputFiles({ name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("notes") });
    await expect(page.getByText("Choose a JPEG, PNG, or WebP photo.")).toBeVisible();
    await file.setInputFiles("public/images/camping-host.jpg");
    await page.getByLabel("Username").fill("mira_das");
    await page.getByRole("button", { name: "Save profile" }).click();
    await expect.poll(() => calls).toEqual(["PATCH /me", "PUT /avatar"]);
    expect(saved).not.toHaveProperty("profileImageUrl");
    await expect(page.getByRole("button", { name: "Edit profile" })).toBeVisible();
  });

  test("profile gives mobile access to theme, safety, staff navigation and sign out", async ({ page }) => {
    await installMobileFixtures(page);
    await page.goto("/home/profile");
    await expect(page.getByRole("heading", { name: "Mira Das Majumdar" })).toBeVisible();
    const theme = page.getByRole("button", { name: "Switch to dark mode" });
    await theme.click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await expect(page.getByRole("link", { name: "Safety & appeals" })).toHaveAttribute("href", "/safety");
    await expect(page.getByRole("link", { name: "Admin console" })).toHaveAttribute("href", "/admin");
    await expect(page.getByRole("button", { name: "Sign out", exact: true })).toBeVisible();
    await expectNoPageOverflow(page);
  });

  test("host actions clear the tab bar with and without a bottom inset", async ({ page }) => {
    await installMobileFixtures(page);
    await page.goto("/home/host");
    const nav = page.getByRole("navigation", { name: "Mobile navigation" });
    const next = page.getByRole("button", { name: "Continue" });
    await expect(next).toBeVisible();
    for (const inset of [0, 24]) {
      await page.evaluate((inset) => document.documentElement.style.setProperty("--safe-area-bottom", `${inset}px`), inset);
      await expect(nav).toHaveCSS("padding-bottom", `${inset}px`);
      await expect.poll(() => nav.evaluate((element) => element.getBoundingClientRect().height)).toBe(57 + inset);
      const barTop = await nav.evaluate((element) => element.getBoundingClientRect().top);
      expect(await next.evaluate((button) => button.getBoundingClientRect().bottom)).toBeLessThan(barTop);
    }
    await page.getByRole("textbox", { name: "Title", exact: true }).fill("An evening walk");
    await page.getByText("Cycling", { exact: true }).first().click();
    await page.getByRole("textbox", { name: "Description", exact: true }).fill("A quiet evening walk through the tea gardens.");
    await next.click();
    await expect(page.getByRole("heading", { name: "Where and when?" })).toBeVisible();
    await expectNoPageOverflow(page);
    await screenshot(page, "host-inset-320-light");
  });

  test("chat composer remains in view on a shorter and a landscape viewport", async ({ page }) => {
    await installMobileFixtures(page);
    await page.goto("/messages/foothills");
    const composer = page.getByRole("textbox", { name: "Message text" });
    await expect(composer).toBeVisible();
    await expect(page.getByRole("navigation", { name: "Mobile navigation" })).toBeHidden();
    await expect(page.getByText(/mahananda-forest-with-a-very-long-unbroken-reference/)).toBeVisible();
    await page.getByRole("button", { name: "Message actions", exact: true }).last().click();
    const actions = page.getByRole("dialog", { name: "Message actions" });
    await expect(actions).toBeVisible();
    await actions.getByRole("button", { name: "Reply", exact: true }).click();
    await expect(composer).toBeFocused();
    await expect(page.getByRole("button", { name: "Cancel reply" })).toBeVisible();
    await composer.fill("I'll meet the group there.");
    for (const viewport of [{ width: 320, height: 420 }, { width: 667, height: 375 }]) {
      await page.setViewportSize(viewport);
      await expectNoPageOverflow(page);
      await expect(composer).toBeInViewport();
      await expect(page.getByRole("button", { name: "Send message" })).toBeInViewport();
      expect(await composer.evaluate((input) => input.getBoundingClientRect().bottom)).toBeLessThanOrEqual(viewport.height);
    }
    await expect(composer).toHaveValue("I'll meet the group there.");
  });

  test("enlarged root text and palette contrast", async ({ page }) => {
    await installMobileFixtures(page);
    await page.goto("/home/discover");
    await expect(page.getByRole("heading", { name: title })).toBeVisible();
    await page.evaluate(() => { document.documentElement.style.fontSize = "20px"; });
    await expectNoPageOverflow(page);
    await verifyHeader(page, 320);
    for (const colorScheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme });
      const ratios = await page.evaluate(() => {
        const style = getComputedStyle(document.documentElement);
        const luminance = (name: string) => {
          const color = style.getPropertyValue(name).trim().slice(1);
          const hex = color.length === 3 ? [...color].map((digit) => digit + digit).join("") : color;
          const rgb = hex.match(/../g)!.map((pair) => parseInt(pair, 16) / 255)
            .map((channel) => channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4);
          return rgb[0] * 0.2126 + rgb[1] * 0.7152 + rgb[2] * 0.0722;
        };
        return [["--ink-muted", "--canvas"], ["--accent-ink", "--accent"], ["--danger-ink", "--danger"]]
          .map((pair) => {
            const [lighter, darker] = pair.map(luminance).sort((a, b) => b - a);
            return (lighter + 0.05) / (darker + 0.05);
          });
      });
      for (const ratio of ratios) expect(ratio).toBeGreaterThanOrEqual(4.5);
    }
  });
});

const screens = [
  ["landing", "/", "main h1"],
  ["login", "/auth/login", "form"],
  ["registration", "/auth/register", "form"],
  ["verification", "/auth/verify", "form"],
  ["recovery", "/auth/recover", "form"],
  ["reset", "/auth/reset", "form"],
  ["onboarding", "/onboarding", "main h1"],
  ["explore", "/home/explore", "main article h3"],
  ["experience", "/experiences/forest-ride", "main button:visible:has-text('Join experience')"],
  ["clubs", "/home/communities", "main article h3"],
  ["club-create", "/communities/new", "main h1"],
  ["club-feed", "/communities/foothills-cycling", "main :text('Sunday ride update.')"],
  ["host", "/home/host", "main h1"],
  ["draft", "/home/host?id=draft-1", "main h1"],
  ["activities", "/home/my-activities", "main :text('Tea garden ride with the Foothills group')"],
  ["profile", "/home/profile", "main h1"],
  ["public-profile", "/users/ananya", "main h1"],
  ["inbox", "/messages", "main h1"],
  ["thread", "/messages/foothills", "img[alt='Message attachment']"],
  ["direct", "/messages/direct-ananya", "textarea"],
  ["club-thread", "/messages/club-chat", "textarea"],
  ["request", "/messages/request-1", "main button:has-text('Accept')"],
  ["notifications", "/notifications", "main article"],
  ["preferences", "/notifications/settings", "main [role='switch']"],
  ["guidelines", "/guidelines", "main h1"],
  ["safety", "/safety", "main :text('The previous meeting details were under review.')"],
  ["admin", "/admin", "header h1"],
  ["admin-users", "/admin/users", "main table"],
  ["admin-detail", "/admin/users/ananya", "header h1"],
] as const;

for (const [name, path, ready] of screens) {
  test(`${name} screen fits at 320px`, async ({ page }) => {
    await installMobileFixtures(page);
    await page.setViewportSize({ width: 320, height: 720 });
    await page.emulateMedia({ colorScheme: "light" });
    await page.goto(path);
    await expect(page.locator(ready).first()).toBeVisible();
    await expectNoPageOverflow(page);
    await screenshot(page, `${name}-320-light`);
  });
}

test("staff table scrolls within its region and admin drawer returns focus", async ({ page }) => {
  await installMobileFixtures(page);
  await page.setViewportSize({ width: 320, height: 375 });
  await page.goto("/admin/users");
  const region = page.getByRole("region", { name: "Users table" });
  await expect(region).toBeVisible();
  expect(await region.evaluate((table) => table.scrollWidth > table.clientWidth)).toBe(true);
  const menu = page.getByRole("button", { name: "Open admin menu" });
  await menu.click();
  await expect(page.getByRole("dialog", { name: "Admin menu" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(menu).toBeFocused();
  await expectNoPageOverflow(page);
});

test("notification loading rows fit before data arrives", async ({ page }) => {
  await installMobileFixtures(page, "loading");
  await page.setViewportSize({ width: 320, height: 720 });
  await page.goto("/notifications");
  await expect(page.getByRole("status", { name: "Loading notifications" })).toBeVisible();
  await expectNoPageOverflow(page);
});

test("member loading shell fits before the account response", async ({ page }) => {
  await installMobileFixtures(page);
  await page.route("http://127.0.0.1:3132/api/v1/account/me", () =>
    new Promise<void>((done) => page.once("close", () => done()))
  );
  await page.setViewportSize({ width: 320, height: 720 });
  await page.goto("/home/host");
  await expect(page.getByRole("status", { name: "Loading your profile" })).toBeVisible();
  await expectNoPageOverflow(page);
});

test("photo and report sheets remain usable in a short chat viewport", async ({ page }) => {
  await installMobileFixtures(page);
  await page.setViewportSize({ width: 320, height: 480 });
  await page.goto("/messages/foothills");
  const photo = page.getByRole("button", { name: "Open photo preview" });
  await photo.click();
  const preview = page.getByRole("dialog", { name: "Photo preview" });
  await expect(preview.getByRole("img", { name: "Attachment preview" })).toBeVisible();
  await preview.getByRole("button", { name: "Close preview" }).click();
  await expect(preview).toBeHidden();
  await expect(photo).toBeFocused();
  await page.getByRole("button", { name: "Message actions" }).last().click();
  await page.getByRole("button", { name: "Report message" }).click();
  const report = page.getByRole("dialog", { name: /Report/ });
  await expect(report).toBeVisible();
  await expect(report.getByRole("button", { name: /Close/ })).toBeInViewport();
  await screenshot(page, "report-320-light");
  await page.keyboard.press("Escape");
  await expect(report).toBeHidden();
});

test("club comments and staff confirmations have scrollable, dismissible sheets", async ({ page }) => {
  await installMobileFixtures(page);
  await page.setViewportSize({ width: 320, height: 420 });
  await page.goto("/communities/foothills-cycling");
  await page.getByRole("button", { name: "1 comment" }).click();
  const comments = page.getByRole("dialog", { name: "Comments" });
  await expect(comments.getByText(/meet you there/)).toBeVisible();
  await comments.getByRole("button", { name: "Close comments" }).click();
  await expect(comments).toBeHidden();
  await page.goto("/admin/users/ananya");
  const restrict = page.getByRole("button", { name: "Apply restriction" });
  await restrict.click();
  const confirm = page.getByRole("dialog");
  await expect(confirm.getByRole("textbox", { name: /Administrative reason/ })).toBeVisible();
  await expect(confirm.getByRole("button", { name: "Cancel" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(restrict).toBeFocused();
});

for (const name of ["landing", "host", "clubs", "profile", "thread", "notifications", "admin-users"]) {
  test(`${name} screen fits at 390px in dark mode`, async ({ page }) => {
    const [, path, ready] = screens.find(([screen]) => screen === name)!;
    await installMobileFixtures(page);
    await page.emulateMedia({ colorScheme: "dark" });
    await page.setViewportSize({ width: 390, height: 780 });
    await page.goto(path);
    await expect(page.locator(ready).first()).toBeVisible();
    await expectNoPageOverflow(page);
    await screenshot(page, `${name}-390-dark`);
  });
}
