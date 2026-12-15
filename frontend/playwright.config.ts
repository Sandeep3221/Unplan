import { defineConfig } from "@playwright/test";

const baseURL = "http://127.0.0.1:3131";
const staging = process.env.UNPLAN_E2E_ORIGIN;
export default defineConfig({
  testDir: "./tests/browser",
  testMatch: staging ? "**/staging.spec.ts" : "**/public.spec.ts",
  outputDir: "./test-results/production",
  workers: 1,
  use: {
    baseURL: staging ?? baseURL,
    reducedMotion: "reduce",
    channel: process.env.UNPLAN_BROWSER_CHANNEL,
    screenshot: staging ? "off" : "only-on-failure",
  },
  webServer: staging ? undefined : {
    command: "node node_modules/next/dist/bin/next start --hostname 127.0.0.1 --port 3131",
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
