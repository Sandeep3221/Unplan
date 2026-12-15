import { defineConfig } from "@playwright/test";

const baseURL = "http://127.0.0.1:3132";

export default defineConfig({
  testDir: "./tests/browser",
  testMatch: "**/mobile-visual.spec.ts",
  outputDir: "./test-results/mobile-visual",
  workers: 1,
  timeout: 60_000,
  use: {
    baseURL,
    reducedMotion: "reduce",
    channel: process.env.UNPLAN_BROWSER_CHANNEL,
    screenshot: "only-on-failure",
  },
  webServer: {
    command: "node node_modules/next/dist/bin/next dev tests/visual-app --hostname 127.0.0.1 --port 3132",
    url: baseURL,
    reuseExistingServer: true,
    timeout: 60_000,
  },
});
