import { randomBytes } from "node:crypto";
import { defineConfig, devices } from "@playwright/test";

/**
 * The Media Library in Chromium (plans/workflow-ready-to-test.md, Step 2a): the site on its own port, signed in through a stand-in
 * GeekOAuth, against a stand-in GeekAPI (`e2e/library-servers.ts`). The media server and Chrome's folder picker are stood in for
 * inside the browser (`e2e/library.spec.ts`). Run with `npx playwright test -c playwright.library.config.ts`.
 */
const PORT = 3018;

export default defineConfig({
  testDir: "e2e",
  testMatch: "library.spec.ts",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [["list"]],
  use: {
    ...devices["Desktop Chrome"],
    baseURL: `http://localhost:${PORT}`,
    trace: "retain-on-failure",
  },
  webServer: [
    {
      command: "node --import tsx e2e/library-servers.ts",
      url: "http://127.0.0.1:3020/.well-known/openid-configuration",
      reuseExistingServer: false,
      timeout: 30_000,
    },
    {
      command: `npx next dev -p ${PORT}`,
      url: `http://localhost:${PORT}/api/auth/login`,
      reuseExistingServer: false,
      timeout: 180_000,
      env: {
        OAUTH_ISSUER_URL: "http://127.0.0.1:3020",
        OAUTH_CLIENT_ID: "geek-social-v2",
        OAUTH_REDIRECT_URI: `http://localhost:${PORT}/api/auth/callback`,
        SESSION_SECRET: randomBytes(32).toString("hex"),
        GEEK_API_URL: "http://127.0.0.1:3019",
      },
    },
  ],
});
