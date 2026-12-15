import { expect, test, type Page } from "@playwright/test";

async function signIn(page: Page, email: string, password: string, next: string) {
  await page.goto("/auth/login?next=" + encodeURIComponent(next));
  await page.getByRole("textbox", { name: "Email address" }).fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect.poll(() => new URL(page.url()).pathname).toBe(next);
}

const memberEmail = process.env.UNPLAN_E2E_MEMBER_EMAIL;
const memberPassword = process.env.UNPLAN_E2E_MEMBER_PASSWORD;
const staffEmail = process.env.UNPLAN_E2E_STAFF_EMAIL;
const staffPassword = process.env.UNPLAN_E2E_STAFF_PASSWORD;

test("verified member signs in, reaches safety, and is denied staff access", async ({ page }) => {
  if (!memberEmail || !memberPassword) {
    test.skip(true, "Dedicated verified staging member required");
    return;
  }
  await signIn(page, memberEmail, memberPassword, "/safety");
  await expect(page.getByRole("heading", { name: "Account Safety & Appeals" })).toBeVisible();
  await page.goto("/admin");
  await expect(page.getByRole("heading", { name: "Administrative access restricted" })).toBeVisible();
  await page.goto("/safety");
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL("/");
  await page.goto("/safety");
  await expect(page).toHaveURL(/\/auth\/login/);
});

test("verified staff can open the staging report queue", async ({ page }) => {
  if (!staffEmail || !staffPassword) {
    test.skip(true, "Dedicated verified staging staff account required");
    return;
  }
  await signIn(page, staffEmail, staffPassword, "/admin/reports");
  await expect(page.getByRole("heading", { name: "Moderation Report Queue", exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Administrative access restricted" })).toHaveCount(0);
});
