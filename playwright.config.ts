import { randomBytes } from "node:crypto";
import { defineConfig } from "@playwright/test";

// Runs against a local dev server on the app's port (package.json). .env.local holds only a Vercel token, and the app's
// real settings live in Vercel, so the server gets the public values here. The session secret is random on every run and
// is never printed. The suite does not sign in: it checks what a signed-out visitor is shown.
export default defineConfig({
  testDir: "e2e",
  // The library suite runs against stand-ins with its own config (playwright.library.config.ts).
  testIgnore: "library.spec.ts",
  fullyParallel: true,
  retries: 0,
  reporter: [["list"]],
  use: {
    baseURL: "http://localhost:3008",
    trace: "retain-on-failure",
  },
  webServer: {
    command: "npm run dev",
    url: "http://localhost:3008",
    reuseExistingServer: true,
    timeout: 120_000,
    env: {
      OAUTH_ISSUER_URL: "https://auth.geekatyourspot.com",
      OAUTH_CLIENT_ID: "geek-social-v2",
      OAUTH_REDIRECT_URI: "http://localhost:3008/api/auth/callback",
      SESSION_SECRET: process.env.SESSION_SECRET ?? randomBytes(32).toString("hex"),
      GEEK_API_URL: "https://api.geekatyourspot.com",
    },
  },
});
