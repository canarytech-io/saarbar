// The browser tests: what the pages do in a browser, which the Go tests cannot see.  They
// run against a server of their own, started by serve.sh and filled by seed.mjs, in
// Chromium, at a desktop's width and at a phone's.
import {defineConfig, devices} from "@playwright/test";

const port = Number(process.env.E2E_PORT ?? 8097);

export default defineConfig({
  testDir: "tests",
  globalSetup: "./seed.mjs",
  // One server and one small machine: the tests take their turn rather than race.
  workers: 1,
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  reporter: [["list"]],
  use: {
    baseURL: `http://127.0.0.1:${port}`,
    trace: "retain-on-failure",
  },
  projects: [
    {name: "desktop", use: {...devices["Desktop Chrome"]}},
    {name: "phone", use: {...devices["Pixel 7"]}},
  ],
  webServer: {
    command: "sh serve.sh",
    url: `http://127.0.0.1:${port}/healthz`,
    env: {E2E_PORT: String(port)},
    // The first run builds the server.
    timeout: 180_000,
    reuseExistingServer: false,
    stdout: "ignore",
    stderr: "pipe",
  },
});
