import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { test } from "node:test";

/**
 * Standing rules for this app's source, checked on every test run. Each names the files that break it, so a failure says
 * where to look.
 */

const root = process.cwd();
const self = join(root, "test", "source-rules.test.ts");
const SCANNED = ["app", "components", "lib", "test", "proxy.ts", "instrumentation.ts"];

function files(path: string): string[] {
  if (!statSync(path).isDirectory()) return /\.(ts|tsx|css|mjs)$/.test(path) ? [path] : [];
  return readdirSync(path).flatMap((name) => files(join(path, name)));
}

const sources = SCANNED.flatMap((entry) => files(join(root, entry)))
  .filter((path) => path !== self)
  .map((path) => ({ path: relative(root, path), text: readFileSync(path, "utf8") }));

const isTest = (path: string) => /\.test\.tsx?$/.test(path) || path.startsWith("test/");
const appSources = sources.filter(({ path }) => !isTest(path));

function offenders(pattern: RegExp | string, among = sources): string[] {
  return among.filter(({ text }) => (typeof pattern === "string" ? text.includes(pattern) : pattern.test(text))).map(({ path }) => path);
}

test("no em dash anywhere in the source", () => {
  assert.deepEqual(offenders(String.fromCharCode(0x2014)), []);
});

test("nothing polls: no interval, and a one-shot timer only where its file says why", () => {
  assert.deepEqual(offenders(/\bsetInterval\s*\(/), []);
  // Each of these sets a single timer for a single event: a toast's removal, a finished renewal's end, a stream's handover
  // and end. A new setTimeout anywhere else has to be argued for here.
  assert.deepEqual(offenders(/\bsetTimeout\s*\(/, appSources).sort(), ["app/api/live/route.ts", "components/Toaster.tsx", "lib/session-renewal.ts"]);
});

test("no raw WebSocket anywhere, and a raw EventSource only in the live stream client", () => {
  assert.deepEqual(offenders(/new\s+WebSocket\s*\(/), []);
  assert.deepEqual(offenders(/new\s+EventSource\s*\(/), ["lib/browser/live-stream.ts"]);
});

test("nothing is kept in browser storage but the Media Library's folder in Chrome", () => {
  // Chrome gives a folder only as a handle, and a handle can be kept only in IndexedDB. It is the one thing kept there: which
  // folder the library is, so Chrome can open it again. Everything else stays out of browser storage.
  assert.deepEqual(offenders(/\b(localStorage|sessionStorage)\b/), []);
  assert.deepEqual(offenders(/\bindexedDB\b/), ["lib/browser/kept-folder.ts"]);
});

test("no form posts the page back: a <form> has no method, and its action is a function, never an address", () => {
  assert.deepEqual(offenders(/<form\b[^>]*\bmethod\s*=/), []);
  assert.deepEqual(offenders(/<form\b[^>]*\baction\s*=\s*(["']|\{\s*["'`])/), []);
  assert.deepEqual(offenders(/\bformAction\s*=\s*(["']|\{\s*["'`])/), []);
});

test("no Markdown: not produced, not parsed, not named", () => {
  assert.deepEqual(offenders(/markdown/i), []);
  assert.deepEqual(offenders(/from\s+["'](marked|remark[^"']*|react-markdown|markdown-it|micromark)["']/), []);
});

test("HTML this app did not build is shown in one place only: the article GeekAPI rendered", () => {
  assert.deepEqual(offenders("dangerouslySetInnerHTML", appSources), ["components/run/RunOutputs.tsx"]);
});

const SERVER_ONLY = [
  "lib/env.ts",
  "lib/session.ts",
  "lib/session-renewal.ts",
  "lib/oauth-client.ts",
  "lib/dal.ts",
  "lib/api-client.ts",
  "lib/api-url.ts",
  "lib/auth-failure.ts",
  "lib/route-answer.ts",
  "lib/geekapi/workspace.ts",
  "lib/geekapi/runs/api.ts",
  "lib/geekapi/publishing/api.ts",
  "lib/geekapi/video/api.ts",
  "lib/geekapi/public-review.ts",
  "lib/geekapi/server.ts",
  "lib/server/hub-bridge.ts",
];

test("every module that holds a token, a secret or the environment says it is for the server only", () => {
  const missing = SERVER_ONLY.filter((path) => !sources.find((source) => source.path === path)?.text.startsWith('import "server-only";'));
  assert.deepEqual(missing, []);
});

test("browser code never imports the environment, the session, a token's path to GeekAPI or the server's own modules", () => {
  const forbidden = new RegExp(
    `from\\s+["']@/(${SERVER_ONLY.map((path) => path.replace(/\.ts$/, "").replace(/\//g, "\\/")).join("|")}|lib\\/server\\/)`,
  );
  const browser = appSources.filter(({ path, text }) => path.startsWith("lib/browser/") || /^["']use client["'];/m.test(text));
  assert.ok(browser.length > 0);
  assert.deepEqual(offenders(forbidden, browser), []);
});
