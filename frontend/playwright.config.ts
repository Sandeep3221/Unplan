import { defineConfig } from "@playwright/test";

const port = process.env.UNPLAN_BROWSER_PORT ?? "3131";
const baseURL = `http://127.0.0.1:${port}`;
const staging = process.env.UNPLAN_E2E_ORIGIN;
export default defineConfig({
  testDir: "./tests/browser",
  testMatch: staging ? "**/staging.spec.ts" : ["**/public.spec.ts", "**/member-performance.spec.ts"],
  outputDir: "./test-results/production",
  workers: 1,
  use: {
    baseURL: staging ?? baseURL,
    reducedMotion: "reduce",
    channel: process.env.UNPLAN_BROWSER_CHANNEL,
    screenshot: staging ? "off" : "only-on-failure",
  },
  webServer: staging ? undefined : {
    command: `node node_modules/next/dist/bin/next start --hostname 127.0.0.1 --port ${port}`,
    url: baseURL,
    timeout: 30_000,
    env: {
      NEXT_PUBLIC_SITE_URL: "https://unplan.example.test",
      NEXT_PUBLIC_API_URL: "https://api.example.test/api/v1",
      NEON_AUTH_BASE_URL: "https://auth.example.test/test/auth",
      NEON_AUTH_COOKIE_SECRET: "local-browser-fixture-with-no-provider-access",
      NEON_REALTIME_URL: "",
    },
  },
});
