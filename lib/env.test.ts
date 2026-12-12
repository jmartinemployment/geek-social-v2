import "@/test/set-env";
import assert from "node:assert/strict";
import { test } from "node:test";
import { apiConfig, parseEnvironment } from "@/lib/env";

const valid = {
  OAUTH_ISSUER_URL: "https://auth.geekatyourspot.com/",
  OAUTH_CLIENT_ID: "geek-social-v2",
  OAUTH_REDIRECT_URI: "https://geek-social.geekatyourspot.com/api/auth/callback",
  SESSION_SECRET: "x".repeat(32),
  GEEK_API_URL: "https://api.geekatyourspot.com",
};

test("a valid environment is read, the issuer without its trailing slash", () => {
  const env = parseEnvironment(valid);
  assert.equal(env.OAUTH_ISSUER_URL, "https://auth.geekatyourspot.com");
  assert.equal(env.GEEK_API_URL, "https://api.geekatyourspot.com");
});

test("GeekAPI's address has no default: a missing one stops the server and is named", () => {
  assert.throws(() => parseEnvironment({ ...valid, GEEK_API_URL: undefined }), /GEEK_API_URL/);
});

test("GeekAPI's address is an origin only", () => {
  assert.throws(() => parseEnvironment({ ...valid, GEEK_API_URL: "https://api.geekatyourspot.com/api" }), /GEEK_API_URL: must be an origin only/);
});

test("http is accepted only for the machine's own loopback", () => {
  assert.doesNotThrow(() => parseEnvironment({ ...valid, GEEK_API_URL: "http://localhost:5000", OAUTH_ISSUER_URL: "http://127.0.0.1:7000" }));
  assert.throws(() => parseEnvironment({ ...valid, GEEK_API_URL: "http://api.geekatyourspot.com" }), /GEEK_API_URL/);
});

test("the callback must be this app's /api/auth/callback", () => {
  assert.throws(() => parseEnvironment({ ...valid, OAUTH_REDIRECT_URI: "https://geek-social.geekatyourspot.com/callback" }), /OAUTH_REDIRECT_URI/);
});

test("every wrong variable is named at once, and no value is printed", () => {
  try {
    parseEnvironment({ ...valid, SESSION_SECRET: "short-secret-value", OAUTH_CLIENT_ID: " " });
    assert.fail("it should have thrown");
  } catch (err) {
    const message = (err as Error).message;
    assert.match(message, /SESSION_SECRET/);
    assert.match(message, /OAUTH_CLIENT_ID/);
    assert.ok(!message.includes("short-secret-value"));
  }
});

test("apiConfig.hubUrls registers the video-realtime hub under GeekAPI's origin", () => {
  assert.equal(apiConfig.hubUrls.video, `${apiConfig.baseUrl}/hubs/video-realtime`);
});
