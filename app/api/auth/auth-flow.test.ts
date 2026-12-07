import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { NextRequest } from "next/server";
import { clearedCookies, cookieHeaderFrom, jarFrom } from "@/test/cookies";
import { startMockIdp, useMockIdpEnvironment, type MockIdp } from "@/test/mock-idp";

/**
 * The real login, register, callback and logout routes against a stand-in GeekOAuth that enforces a public client (its id,
 * no secret), the PKCE verifier and single-use refresh tokens. The browser's hop through GeekOAuth's own pages is played by
 * the test.
 */

const APP = "http://localhost:3008";
let idp: MockIdp;

before(async () => {
  idp = await startMockIdp();
  useMockIdpEnvironment(idp);
});
after(() => idp.close());

async function routes() {
  return {
    login: await import("./login/route"),
    register: await import("./register/route"),
    callback: await import("./callback/route"),
    logout: await import("./logout/route"),
  };
}

function authorizeParams(location: URL): URLSearchParams {
  if (location.pathname === "/Account/Register") {
    const returnUrl = location.searchParams.get("returnUrl");
    assert.ok(returnUrl, "Register carries a returnUrl");
    return new URL(returnUrl, idp.issuer).searchParams;
  }
  return location.searchParams;
}

async function signIn(start: "login" | "register", returnTo?: string) {
  const { login, register, callback } = await routes();
  const route = start === "login" ? login : register;
  const query = returnTo === undefined ? "" : `?returnTo=${encodeURIComponent(returnTo)}`;
  const started = await route.GET(new NextRequest(`${APP}/api/auth/${start}${query}`));
  assert.equal(started.status, 302);
  const params = authorizeParams(new URL(started.headers.get("location")!));
  idp.expect({ challenge: params.get("code_challenge")!, nonce: params.get("nonce")! });
  const answered = await callback.GET(
    new NextRequest(`${APP}/api/auth/callback?code=good-code&state=${params.get("state")}`, {
      headers: { cookie: cookieHeaderFrom(started) },
    }),
  );
  return { started, answered, params };
}

const hasSession = (res: Response) => res.headers.getSetCookie().some((line) => line.startsWith("gs2_session"));

test("login sends GeekOAuth an S256 PKCE request for this app's scope, with no forced password prompt, and seals the secrets in a cookie", async () => {
  const { login } = await routes();
  const res = await login.GET(new NextRequest(`${APP}/api/auth/login`));
  assert.equal(res.status, 302);
  const location = new URL(res.headers.get("location")!);
  assert.equal(location.origin + location.pathname, `${idp.issuer}/connect/authorize`);
  assert.equal(location.searchParams.get("response_type"), "code");
  assert.equal(location.searchParams.get("client_id"), "geek-social-v2");
  assert.equal(location.searchParams.get("redirect_uri"), `${APP}/api/auth/callback`);
  assert.equal(location.searchParams.get("code_challenge_method"), "S256");
  assert.ok(location.searchParams.get("code_challenge"));
  assert.ok(location.searchParams.get("state"));
  assert.ok(location.searchParams.get("nonce"));
  assert.equal(location.searchParams.get("prompt"), null, "GeekOAuth's own session signs the person in");
  assert.deepEqual(location.searchParams.get("scope")?.split(" ").sort(), ["email", "geek-social-v2.manage", "offline_access", "openid", "profile", "roles"]);

  const cookie = res.headers.getSetCookie().find((line) => line.startsWith("gs2_oauth_tx="));
  assert.ok(cookie, "a transaction cookie is set");
  assert.match(cookie, /HttpOnly/i);
  assert.match(cookie, /SameSite=lax/i);
  assert.match(cookie, /Max-Age=600/i);
  // An encrypted compact JWE: five dot-separated parts, never the verifier in the clear.
  assert.equal(cookie.split(";")[0].split("=")[1].split(".").length, 5);
});

test("register sends the person to /Account/Register with the whole authorize request as a local returnUrl", async () => {
  const { register } = await routes();
  const res = await register.GET(new NextRequest(`${APP}/api/auth/register`));
  assert.equal(res.status, 302);
  const location = new URL(res.headers.get("location")!);
  assert.equal(location.origin + location.pathname, `${idp.issuer}/Account/Register`);

  const returnUrl = location.searchParams.get("returnUrl")!;
  assert.ok(returnUrl.startsWith("/connect/authorize?"), "a local path, not an absolute address");
  const inner = new URL(returnUrl, idp.issuer).searchParams;
  assert.equal(inner.get("code_challenge_method"), "S256");
  assert.equal(inner.get("redirect_uri"), `${APP}/api/auth/callback`);

  const cookie = res.headers.getSetCookie().find((line) => line.startsWith("gs2_oauth_tx="));
  assert.match(cookie ?? "", /Max-Age=3600/i, "long enough to confirm an email");
});

test("a login completes without a client secret: code exchange, session in encrypted cookies, redirect to the return path", async () => {
  const { answered } = await signIn("login", "/planner?x=1");
  assert.equal(answered.status, 303);
  assert.equal(answered.headers.get("location"), `${APP}/planner?x=1`);

  const lines = answered.headers.getSetCookie();
  assert.ok(lines.some((line) => line.startsWith("gs2_session.0=") && /HttpOnly/i.test(line) && /SameSite=lax/i.test(line)));
  assert.ok(clearedCookies(answered).includes("gs2_oauth_tx"), "the spent transaction is cleared");

  const everything = [answered.headers.get("location"), ...lines].join("\n");
  for (const secret of ["access-1", "refresh-1"]) {
    assert.ok(!everything.includes(secret), `${secret} appears in no URL or cookie value in the clear`);
  }

  const { readSession } = await import("@/lib/session");
  const session = await readSession(jarFrom(cookieHeaderFrom(answered)));
  assert.ok(session);
  assert.equal(session.accessToken, "access-1");
  assert.equal(session.refreshToken, "refresh-1");
  assert.equal(session.user.sub, "6f1c1a52-6b7a-4d43-9a9a-2a3e8f9c0b11");
  assert.equal(session.user.email, "ada@example.com");
});

test("a sign-up completes through the same callback and lands on /welcome to make the workspace", async () => {
  const { answered } = await signIn("register");
  assert.equal(answered.status, 303);
  assert.equal(answered.headers.get("location"), `${APP}/welcome`);
  assert.ok(hasSession(answered));
});

test("a return path outside this app becomes the dashboard", async () => {
  const { answered } = await signIn("login", "https://evil.example/steal");
  assert.equal(answered.headers.get("location"), `${APP}/dashboard`);
});

test("a callback whose state is not the one this browser started is refused, and says so", async () => {
  const { login, callback } = await routes();
  const started = await login.GET(new NextRequest(`${APP}/api/auth/login`));
  const params = new URL(started.headers.get("location")!).searchParams;
  idp.expect({ challenge: params.get("code_challenge")!, nonce: params.get("nonce")! });
  const res = await callback.GET(
    new NextRequest(`${APP}/api/auth/callback?code=good-code&state=someone-elses-state`, {
      headers: { cookie: cookieHeaderFrom(started) },
    }),
  );
  assert.ok(res.status >= 400);
  assert.match(await res.text(), /Sign-in failed/);
  assert.ok(!hasSession(res), "no session is created");
  assert.ok(clearedCookies(res).includes("gs2_oauth_tx"));
});

test("a callback with no sign-in in progress says it expired", async () => {
  const { callback } = await routes();
  const res = await callback.GET(new NextRequest(`${APP}/api/auth/callback?code=good-code&state=x`));
  assert.equal(res.status, 400);
  assert.match(await res.text(), /Sign-in expired/);
});

test("GeekOAuth refusing the sign-in is shown with its own error", async () => {
  const { login, callback } = await routes();
  const started = await login.GET(new NextRequest(`${APP}/api/auth/login`));
  const state = new URL(started.headers.get("location")!).searchParams.get("state");
  const res = await callback.GET(
    new NextRequest(`${APP}/api/auth/callback?error=access_denied&error_description=No&state=${state}`, {
      headers: { cookie: cookieHeaderFrom(started) },
    }),
  );
  assert.equal(res.status, 400);
  const html = await res.text();
  assert.match(html, /Sign-in was refused/);
  assert.match(html, /access_denied/);
});

async function refusedWith(setup: (params: URLSearchParams) => void | (() => void)) {
  const { login, callback } = await routes();
  const started = await login.GET(new NextRequest(`${APP}/api/auth/login`));
  const params = new URL(started.headers.get("location")!).searchParams;
  const undo = setup(params);
  try {
    return await callback.GET(
      new NextRequest(`${APP}/api/auth/callback?code=good-code&state=${params.get("state")}`, {
        headers: { cookie: cookieHeaderFrom(started) },
      }),
    );
  } finally {
    if (undo) undo();
  }
}

test("an ID token signed by a key GeekOAuth does not publish is refused", async () => {
  const res = await refusedWith((params) => {
    idp.expect({ challenge: params.get("code_challenge")!, nonce: params.get("nonce")! });
    idp.signWithUnknownKey();
    return () => idp.signWithUnknownKey(false);
  });
  assert.ok(res.status >= 400);
  assert.ok(!hasSession(res));
});

test("an ID token carrying another nonce is refused", async () => {
  const res = await refusedWith((params) => idp.expect({ challenge: params.get("code_challenge")!, nonce: "a-different-nonce" }));
  assert.ok(res.status >= 400);
  assert.ok(!hasSession(res));
});

test("an ID token for another audience is refused", async () => {
  const res = await refusedWith((params) => {
    idp.expect({ challenge: params.get("code_challenge")!, nonce: params.get("nonce")! });
    idp.useAudience("some-other-client");
    return () => idp.useAudience("geek-social-v2");
  });
  assert.ok(res.status >= 400);
  assert.ok(!hasSession(res));
});

test("a code exchange whose PKCE verifier does not match the challenge is refused by the token endpoint", async () => {
  const res = await refusedWith(() => idp.expect({ challenge: "not-this-browsers-challenge", nonce: "n" }));
  assert.equal(res.status, 502);
  assert.match(await res.text(), /invalid_grant/);
});

test("logout revokes the refresh token, clears the session and ends GeekOAuth's with the ID token as the hint", async () => {
  const { logout } = await routes();
  const { answered } = await signIn("login", "/");
  const res = await logout.POST(
    new NextRequest(`${APP}/api/auth/logout`, { method: "POST", headers: { origin: APP, cookie: cookieHeaderFrom(answered) } }),
  );
  assert.equal(res.status, 200, "a fetch gets the address to go to, not a redirect it would follow");
  const location = new URL(((await res.json()) as { redirectTo: string }).redirectTo);
  assert.equal(location.origin + location.pathname, `${idp.issuer}/connect/logout`);
  assert.ok(location.searchParams.get("id_token_hint"));
  assert.equal(location.searchParams.get("post_logout_redirect_uri"), `${APP}/signed-out`);
  assert.ok(clearedCookies(res).includes("gs2_session.0"));
  assert.ok(idp.revoked.includes("refresh-1"), "the refresh token is revoked at GeekOAuth");
});

test("a logout whose revocation GeekOAuth refuses still clears the cookies, and says the sign-in was not revoked", async () => {
  const { logout } = await routes();
  const { answered } = await signIn("login", "/");
  idp.failRevocation(503);
  try {
    const res = await logout.POST(
      new NextRequest(`${APP}/api/auth/logout`, { method: "POST", headers: { origin: APP, cookie: cookieHeaderFrom(answered) } }),
    );
    assert.equal(res.status, 502);
    const body = (await res.json()) as { error: string; redirectTo: string };
    assert.match(body.error, /refresh token could not be revoked/);
    assert.equal(new URL(body.redirectTo).pathname, "/connect/logout", "GeekOAuth's own session is still ended");
    assert.ok(clearedCookies(res).includes("gs2_session.0"));
  } finally {
    idp.failRevocation(null);
  }
});

test("logout from another origin is refused", async () => {
  const { logout } = await routes();
  const res = await logout.POST(new NextRequest(`${APP}/api/auth/logout`, { method: "POST", headers: { origin: "https://evil.example" } }));
  assert.equal(res.status, 403);
});

test("logout with no session goes to the signed-out page", async () => {
  const { logout } = await routes();
  const res = await logout.POST(new NextRequest(`${APP}/api/auth/logout`, { method: "POST", headers: { origin: APP } }));
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { redirectTo: `${APP}/signed-out` });
});
