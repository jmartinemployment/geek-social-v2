import assert from "node:assert/strict";
import { test } from "node:test";
import { allowPermission, allowRequest, decide, decideNewWindow, windowOrigins } from "./navigation.ts";

const SITE = "https://geek-social.geekatyourspot.com";
const AUTH = "https://auth.geekatyourspot.com";
const DEV = "http://localhost:3008";

test("the window shows the website and GeekOAuth; the website on this computer only while the app is not packaged", () => {
  assert.deepEqual(windowOrigins(true), [SITE, AUTH]);
  assert.deepEqual(windowOrigins(false), [DEV, AUTH]);
});

test("the sign-in's redirect chain stays in the window, step by step", () => {
  const chain = [
    `${SITE}/api/auth/login?returnTo=%2Fuploads`,
    `${AUTH}/connect/authorize?client_id=geek-social-v2&redirect_uri=${encodeURIComponent(`${SITE}/api/auth/callback`)}&response_type=code`,
    `${AUTH}/Account/Login?ReturnUrl=%2Fconnect%2Fauthorize`,
    `${SITE}/api/auth/callback?code=abc&state=xyz`,
    `${SITE}/uploads`,
  ];
  for (const address of chain) assert.equal(decide(address, { packaged: true, mainFrame: true }), "stay", address);
  const dev = chain.map((address) => address.replaceAll(SITE, DEV).replaceAll(encodeURIComponent(SITE), encodeURIComponent(DEV)));
  for (const address of dev) assert.equal(decide(address, { packaged: false, mainFrame: true }), "stay", address);
});

test("the main frame's move to any other https address opens in the browser: the connect redirect to Google, a published post", () => {
  for (const address of [
    "https://accounts.google.com/o/oauth2/v2/auth?client_id=x&redirect_uri=https%3A%2F%2Fgeek-social.geekatyourspot.com%2Faccounts%2Fcallback%2Fyoutube",
    "https://www.facebook.com/v23.0/dialog/oauth?client_id=x",
    "https://www.linkedin.com/oauth/v2/authorization?client_id=x",
    "https://www.linkedin.com/feed/update/urn:li:share:1/",
  ]) {
    assert.equal(decide(address, { packaged: true, mainFrame: true }), "browser", address);
    assert.equal(decide(address, { packaged: false, mainFrame: true }), "browser", address);
  }
});

test("a frame inside a page that tries to leave is refused, and nothing is opened", () => {
  for (const address of ["https://accounts.google.com/o/oauth2/v2/auth", "https://evil.example/", "http://evil.example/"]) {
    assert.equal(decide(address, { packaged: true, mainFrame: false }), "refuse", address);
  }
  assert.equal(decide(`${SITE}/uploads`, { packaged: true, mainFrame: false }), "stay");
});

test("plain http stays only as the website on this computer while the app is not packaged; every other scheme is refused", () => {
  assert.equal(decide(`${DEV}/uploads`, { packaged: true, mainFrame: true }), "refuse");
  assert.equal(decide(`${DEV}/uploads`, { packaged: false, mainFrame: true }), "stay");
  for (const packaged of [true, false]) {
    for (const address of [
      "http://geek-social.geekatyourspot.com/uploads",
      "http://auth.geekatyourspot.com/connect/authorize",
      "http://localhost:3009/",
      "http://127.0.0.1:3008/",
      "file:///etc/passwd",
      "javascript:alert(1)",
      "data:text/html,hi",
      "geek-social-v2-uploader://open",
      "https://person:word@geek-social.geekatyourspot.com/",
      "https://geek-social.geekatyourspot.com.evil.example/",
      "not an address",
    ]) {
      const move = decide(address, { packaged, mainFrame: true });
      assert.ok(move !== "stay", `${address} stayed (packaged ${packaged})`);
      if (!address.startsWith("https://")) assert.equal(move, "refuse", address);
    }
  }
});

test("a new window is never opened in the app: https goes to the browser, the website on this computer too while developing", () => {
  assert.equal(decideNewWindow(`${SITE}/planner`, true), "browser");
  assert.equal(decideNewWindow("https://www.linkedin.com/feed/update/urn:li:share:1/", true), "browser");
  assert.equal(decideNewWindow(`${DEV}/planner`, false), "browser");
  for (const [address, packaged] of [
    [`${DEV}/planner`, true],
    ["http://evil.example/", false],
    ["file:///etc/passwd", false],
    ["javascript:alert(1)", true],
    ["https://person:word@evil.example/", true],
    ["nonsense", true],
  ] as const) {
    assert.equal(decideNewWindow(address, packaged), "refuse", `${address} (packaged ${packaged})`);
  }
});

test("requests go only to the website and GeekOAuth; hot reload and DevTools only while the app is not packaged", () => {
  for (const address of [`${SITE}/_next/static/chunks/app.js`, `${SITE}/api/live`, `${AUTH}/css/site.css`]) assert.equal(allowRequest(address, true), true, address);
  for (const address of [`${DEV}/_next/static/chunks/app.js`, "ws://localhost:3008/_next/webpack-hmr", `${AUTH}/Account/Login`, "devtools://devtools/bundled/inspector.html", "chrome-extension://abc/index.html"]) {
    assert.equal(allowRequest(address, false), true, address);
  }
  for (const address of [`${DEV}/_next/static/chunks/app.js`, "ws://localhost:3008/_next/webpack-hmr", "devtools://devtools/bundled/inspector.html", "chrome-extension://abc/index.html"]) {
    assert.equal(allowRequest(address, true), false, address);
  }
  for (const packaged of [true, false]) {
    for (const address of [
      "https://geek-media.geekatyourspot.com/upload",
      "https://api.geekatyourspot.com/api/workspace",
      "https://fonts.googleapis.com/css",
      "https://evil.example/",
      "ws://localhost:3009/",
      "wss://evil.example/",
      "http://geek-social.geekatyourspot.com/",
      "file:///etc/passwd",
      "nonsense",
    ]) {
      assert.equal(allowRequest(address, packaged), false, `${address} (packaged ${packaged})`);
    }
  }
});

test("only the website may write to the clipboard, and no page has any other permission", () => {
  assert.equal(allowPermission("clipboard-sanitized-write", `${SITE}/planner`, true), true);
  assert.equal(allowPermission("clipboard-sanitized-write", SITE, true), true);
  assert.equal(allowPermission("clipboard-sanitized-write", `${DEV}/planner`, false), true);
  assert.equal(allowPermission("clipboard-sanitized-write", `${DEV}/planner`, true), false);
  assert.equal(allowPermission("clipboard-sanitized-write", `${AUTH}/Account/Login`, true), false);
  assert.equal(allowPermission("clipboard-sanitized-write", "https://evil.example/", true), false);
  for (const permission of ["clipboard-read", "media", "geolocation", "notifications", "openExternal", "fullscreen", "pointerLock"]) {
    assert.equal(allowPermission(permission, `${SITE}/planner`, true), false, permission);
  }
});
