import assert from "node:assert/strict";
import { after, before, mock, test } from "node:test";
import { NextRequest } from "next/server";
import { clearedCookies } from "@/test/cookies";
import { startMockIdp, useMockIdpEnvironment, type MockIdp } from "@/test/mock-idp";

const APP = "http://localhost:3008";
let idp: MockIdp;
let tokens = 0;

before(async () => {
  idp = await startMockIdp();
  useMockIdpEnvironment(idp);
});
after(() => idp.close());

/** A refresh token no other test has spent. */
const freshToken = () => `refresh-proxy-${++tokens}`;

/** A request carrying a session whose access token has `secondsLeft` seconds left and whose refresh token is `refreshToken`. */
async function requestWithSession(path: string, secondsLeft: number, refreshToken = freshToken()) {
  const { sealSessionCookies } = await import("@/lib/session");
  const cookies = await sealSessionCookies({
    accessToken: "old-access",
    refreshToken,
    idToken: "old-id-token",
    accessTokenExpiresAt: Math.floor(Date.now() / 1000) + secondsLeft,
    user: { sub: "user-1" },
  });
  const cookie = cookies.map(({ name, value }) => `${name}=${value}`).join("; ");
  return { request: new NextRequest(`${APP}${path}`, { headers: { cookie } }), cookie };
}

const setsSession = (res: Response) => res.headers.getSetCookie().some((line) => line.startsWith("gs2_session.0="));

test("a page request with no session is sent to sign-in, remembering where it was going", async () => {
  const { proxy } = await import("./proxy");
  const res = await proxy(new NextRequest(`${APP}/planner?x=1`));
  assert.equal(res.status, 307);
  assert.equal(res.headers.get("location"), `${APP}/api/auth/login?returnTo=${encodeURIComponent("/planner?x=1")}`);
});

test("a network's return to a /connect callback with no session goes to sign-in and comes back with its code and state", async () => {
  const { proxy } = await import("./proxy");
  const res = await proxy(new NextRequest(`${APP}/connect/meta/callback?code=CODE1&state=STATE1`));
  assert.equal(res.status, 307);
  assert.equal(res.headers.get("location"), `${APP}/api/auth/login?returnTo=${encodeURIComponent("/connect/meta/callback?code=CODE1&state=STATE1")}`);
});

test("an API request with no session gets a 401 and its message, not a redirect", async () => {
  const { proxy, config } = await import("./proxy");
  const res = await proxy(new NextRequest(`${APP}/api/live`));
  assert.equal(res.status, 401);
  assert.match(((await res.json()) as { error: string }).error, /sign-in has ended/);

  const videosApiRes = await proxy(new NextRequest(`${APP}/api/videos/media/media-1`));
  assert.equal(videosApiRes.status, 401);
  assert.ok(config.matcher.includes("/videos/:path*"));
  assert.ok(config.matcher.includes("/api/videos/:path*"));
});

test("a /videos page request with no session redirects to sign-in remembering its path", async () => {
  const { proxy } = await import("./proxy");
  const res = await proxy(new NextRequest(`${APP}/videos/proj-1?tab=storyboard`));
  assert.equal(res.status, 307);
  assert.equal(res.headers.get("location"), `${APP}/api/auth/login?returnTo=${encodeURIComponent("/videos/proj-1?tab=storyboard")}`);
});

test("a session with plenty of life left passes straight through", async () => {
  const { proxy } = await import("./proxy");
  const before = idp.grants.refresh_token;
  const res = await proxy((await requestWithSession("/runs", 600)).request);
  assert.equal(res.headers.get("x-middleware-next"), "1");
  assert.equal(res.headers.getSetCookie().length, 0);
  assert.equal(idp.grants.refresh_token, before);
});

test("a session about to lapse is renewed, stored in the response and handed to the same request", async () => {
  const { proxy } = await import("./proxy");
  const before = idp.grants.refresh_token;
  const { request, cookie } = await requestWithSession("/ctas", 10);
  const res = await proxy(request);
  assert.equal(idp.grants.refresh_token, before + 1);
  assert.ok(setsSession(res));
  const forwarded = res.headers.get("x-middleware-request-cookie");
  assert.ok(forwarded?.includes("gs2_session.0="), "the render sees the renewed cookie");
  assert.notEqual(forwarded, cookie);
});

test("a refresh token GeekOAuth refuses ends the session: cookies cleared, then sign-in", async () => {
  const { proxy } = await import("./proxy");
  const page = await proxy((await requestWithSession("/planner", 10, "dead-token")).request);
  assert.equal(page.status, 307);
  assert.match(page.headers.get("location") ?? "", /\/api\/auth\/login\?returnTo=/);
  assert.ok(clearedCookies(page).includes("gs2_session.0"));

  const api = await proxy((await requestWithSession("/api/live", 10, "dead-token")).request);
  assert.equal(api.status, 401);
  assert.ok(clearedCookies(api).includes("gs2_session.0"));
});

test("GeekOAuth being unreachable is not read as the session ending: the cookies are left alone and the failure is logged", async () => {
  const { proxy } = await import("./proxy");
  idp.failRefresh(503, "upstream down");
  const errors = mock.method(console, "error", () => {});
  try {
    const res = await proxy((await requestWithSession("/runs", 10)).request);
    assert.equal(res.headers.get("x-middleware-next"), "1");
    assert.equal(res.headers.getSetCookie().length, 0);
    assert.equal(errors.mock.callCount(), 1);
    assert.match(String(errors.mock.calls[0].arguments[0]), /Could not renew the sign-in with GeekOAuth/);
  } finally {
    errors.mock.restore();
    idp.failRefresh(null);
  }
});

test("the live stream needs more life left than a page does", async () => {
  const { proxy } = await import("./proxy");
  const page = await proxy((await requestWithSession("/planner", 200)).request);
  assert.equal(page.headers.getSetCookie().length, 0, "200 seconds is enough for a page");
  const live = await proxy((await requestWithSession("/api/live", 200)).request);
  assert.ok(setsSession(live), "but not for a stream that runs up to 280 seconds");
});

test("requests that arrive together share one refresh, so a rotated token is not spent twice", async () => {
  const { proxy } = await import("./proxy");
  idp.delayRefresh(60);
  try {
    const before = idp.grants.refresh_token;
    const shared = freshToken();
    const { request: a } = await requestWithSession("/runs", 10, shared);
    const { request: b } = await requestWithSession("/planner", 10, shared);
    const [first, second] = await Promise.all([proxy(a), proxy(b)]);
    assert.equal(idp.grants.refresh_token, before + 1);
    assert.ok(setsSession(first));
    assert.ok(setsSession(second));
  } finally {
    idp.delayRefresh(0);
  }
});

test("a request that still carries the old cookie just after a renewal gets the same renewed session, not a second refresh", async () => {
  const { proxy } = await import("./proxy");
  const { readSession } = await import("@/lib/session");
  const { jarFrom } = await import("@/test/cookies");
  const shared = freshToken();
  const before = idp.grants.refresh_token;

  const first = await proxy((await requestWithSession("/runs", 10, shared)).request);
  const late = await proxy((await requestWithSession("/planner", 10, shared)).request);

  assert.equal(idp.grants.refresh_token, before + 1, "the finished renewal is kept for the token it replaced");
  const header = (res: Response) => res.headers.get("x-middleware-request-cookie") ?? "";
  const a = await readSession(jarFrom(header(first)));
  const b = await readSession(jarFrom(header(late)));
  assert.ok(a && b);
  assert.equal(a.refreshToken, b.refreshToken);
});
