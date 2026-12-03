import assert from "node:assert/strict";
import { generateKeyPairSync, sign } from "node:crypto";
import { test } from "node:test";
import * as oidc from "openid-client";
import type { SignInState } from "../shared/desktop.ts";
import { memory } from "../test/helpers.ts";
import { CorruptFileError, StorageRefusedError } from "./locked-file.ts";
import { CLIENT_ID, SCOPE } from "./settings.ts";
import { SignIn, type KeptSignIn } from "./sign-in.ts";

const ISSUER = "https://auth.example/";
const keys = generateKeyPairSync("rsa", { modulusLength: 2048 });
const others = generateKeyPairSync("rsa", { modulusLength: 2048 });
const jwk = { ...keys.publicKey.export({ format: "jwk" }), kid: "one", alg: "RS256", use: "sig" };
const base64 = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");

function idToken(claims: object, key = keys.privateKey): string {
  const now = Math.floor(Date.now() / 1000);
  const body = `${base64({ alg: "RS256", kid: "one", typ: "JWT" })}.${base64({ iss: ISSUER, aud: CLIENT_ID, sub: "person", iat: now, exp: now + 300, ...claims })}`;
  return `${body}.${sign("RSA-SHA256", Buffer.from(body), key).toString("base64url")}`;
}

interface Asked {
  path: string;
  form: URLSearchParams;
}

interface SetUpOptions {
  browse?: (address: URL) => unknown;
  claims?: (nonce: string) => object;
  key?: typeof keys.privateKey;
  token?: (form: URLSearchParams, count: number) => Response | Promise<Response>;
  kept?: KeptSignIn | null;
  waitMs?: number;
  revoke?: Response;
  metadata?: Record<string, string>;
  configuration?: () => Promise<void>;
}

/** A GeekOAuth that answers from memory, and a browser that does what the test says. */
function setUp(options: SetUpOptions = {}) {
  const asked: Asked[] = [];
  const states: SignInState[] = [];
  const opened: URL[] = [];
  const store = memory<KeptSignIn>(options.kept ?? null);
  const configured = { count: 0 };
  let now = Date.now();
  let tokens = 0;
  const answer: oidc.CustomFetch = async (url, init) => {
    const { pathname } = new URL(url);
    if (pathname === "/jwks") return Response.json({ keys: [jwk] });
    const form = new URLSearchParams(init.body as URLSearchParams);
    asked.push({ path: pathname, form });
    if (pathname === "/connect/revoke") return options.revoke ?? new Response(null, { status: 200 });
    tokens += 1;
    if (options.token) return options.token(form, tokens);
    const nonce = opened[0]?.searchParams.get("nonce") ?? "";
    const claims = options.claims?.(nonce) ?? { nonce, name: "jeff", display_name: "Jeff" };
    return Response.json({
      token_type: "Bearer",
      access_token: `access-${tokens}`,
      refresh_token: `refresh-${tokens}`,
      expires_in: 900,
      ...(form.get("grant_type") === "authorization_code" ? { id_token: idToken(claims, options.key) } : {}),
    });
  };
  const configuration = async () => {
    configured.count += 1;
    await options.configuration?.();
    const made = new oidc.Configuration(
      {
        issuer: ISSUER,
        authorization_endpoint: `${ISSUER}connect/authorize`,
        token_endpoint: `${ISSUER}connect/token`,
        revocation_endpoint: `${ISSUER}connect/revoke`,
        jwks_uri: `${ISSUER}jwks`,
        id_token_signing_alg_values_supported: ["RS256"],
        authorization_response_iss_parameter_supported: true,
        ...options.metadata,
      },
      CLIENT_ID,
      undefined,
      oidc.None(),
    );
    oidc.enableNonRepudiationChecks(made);
    made[oidc.customFetch] = answer;
    return made;
  };
  const come = async (address: URL, changes: Record<string, string | null> = {}, path?: string) => {
    const back = new URL(address.searchParams.get("redirect_uri") ?? "");
    if (path) back.pathname = path;
    for (const [name, value] of Object.entries({ code: "the-code", state: address.searchParams.get("state"), iss: ISSUER, ...changes })) if (value !== null) back.searchParams.set(name, value);
    return fetch(back);
  };
  const signIn = new SignIn({
    configuration,
    kept: store.file,
    openBrowser: async (address) => {
      opened.push(new URL(address));
      await (options.browse ?? come)(new URL(address));
    },
    changed: (state) => states.push(state),
    waitMs: options.waitMs,
    now: () => now,
  });
  return { signIn, asked, states, opened, store, come, configured, later: (ms: number) => (now += ms) };
}

const signedIn: KeptSignIn = { refreshToken: "kept-refresh", name: "Jeff" };
const why = (state: SignInState) => (state.kind === "signed-out" || state.kind === "locked" ? state.why : null);
const code = (name: string) => Object.assign(new Error(name), { code: name });

test("signing in uses the person's own browser, PKCE, state and nonce, comes back to this computer only, and asks for no new login", async () => {
  const { signIn, opened, asked, states, store } = setUp();
  assert.deepEqual(await signIn.start(), { kind: "finished" });
  assert.deepEqual(signIn.state, { kind: "signed-in", name: "Jeff", warning: null });
  assert.deepEqual(states.map(({ kind }) => kind), ["waiting", "signed-in"]);
  const sent = opened[0].searchParams;
  assert.equal(opened[0].origin + opened[0].pathname, "https://auth.example/connect/authorize");
  assert.match(sent.get("redirect_uri") ?? "", /^http:\/\/127\.0\.0\.1:\d+\/api\/auth\/callback$/);
  assert.deepEqual([sent.get("client_id"), sent.get("scope"), sent.get("code_challenge_method"), sent.get("response_type")], [CLIENT_ID, SCOPE, "S256", "code"]);
  assert.equal(SCOPE, "openid profile offline_access geek-social-v2.manage");
  assert.equal(sent.get("prompt"), null);
  const { form } = asked[0];
  assert.equal(await oidc.calculatePKCECodeChallenge(form.get("code_verifier") ?? ""), sent.get("code_challenge"));
  assert.deepEqual([form.get("client_id"), form.get("client_secret"), form.get("redirect_uri")], [CLIENT_ID, null, sent.get("redirect_uri")]);
  assert.deepEqual(store.kept.value, { refreshToken: "refresh-1", name: "Jeff" });
});

test("a sign-in with no name in it is said without one, not with a made-up one", async () => {
  const { signIn, store } = setUp({ claims: (nonce) => ({ nonce }) });
  await signIn.start();
  assert.deepEqual(signIn.state, { kind: "signed-in", name: null, warning: null });
  assert.deepEqual(store.kept.value, { refreshToken: "refresh-1", name: null });
});

test("two sign-ins at once: the second is refused before anything is asked, and the first goes on", async () => {
  const held = Promise.withResolvers<void>();
  const set = setUp({
    browse: async (address) => {
      await held.promise;
      await set.come(address);
    },
  });
  const first = set.signIn.start();
  const second = await set.signIn.start();
  assert.equal(second.kind, "refused");
  assert.match(second.kind === "refused" ? second.why : "", /already open in your browser/);
  held.resolve();
  assert.deepEqual(await first, { kind: "finished" });
  assert.equal(set.signIn.state.kind, "signed-in");
  assert.equal(set.opened.length, 1);
  assert.equal(set.configured.count, 1);
  const again = await set.signIn.start();
  assert.deepEqual(again, { kind: "refused", why: "You are already signed in." });
});

test("the access token is kept nowhere but in memory", async () => {
  const { signIn, store, states } = setUp();
  await signIn.start();
  assert.equal(await signIn.accessToken(), "access-1");
  assert.doesNotMatch(JSON.stringify(store.kept.writes), /access-/);
  assert.doesNotMatch(JSON.stringify(states), /access-|refresh-/);
});

test("an answer with another state is turned away, and the right one is still waited for", async () => {
  const seen: number[] = [];
  const set = setUp({
    browse: async (address) => {
      seen.push((await set.come(address, { state: "another" })).status, (await set.come(address, {}, "/elsewhere")).status, (await set.come(address)).status);
    },
  });
  await set.signIn.start();
  assert.deepEqual(seen, [400, 404, 200]);
  assert.equal(set.signIn.state.kind, "signed-in");
});

test("a second answer finds nothing listening", async () => {
  let address: URL | null = null;
  const set = setUp({
    browse: async (opened) => {
      address = opened;
      await set.come(opened);
    },
  });
  await set.signIn.start();
  assert.ok(address);
  await assert.rejects(set.come(address));
});

test("another nonce, another signer, another application and another issuer are refused", async () => {
  for (const options of [
    { claims: () => ({ nonce: "another", name: "x" }) },
    { key: others.privateKey },
    { claims: (nonce: string) => ({ nonce, aud: "geekseo" }) },
    { claims: (nonce: string) => ({ nonce, iss: "https://other.example/" }) },
  ]) {
    const { signIn, store } = setUp(options);
    await signIn.start();
    assert.equal(signIn.state.kind, "signed-out");
    assert.match(why(signIn.state) ?? "", /did not pass the uploader's checks \(OAUTH_/);
    assert.equal(store.kept.value, null);
    await assert.rejects(signIn.accessToken(), /signed out/);
  }
});

test("a GeekOAuth that names an address outside itself is not used", async () => {
  const { signIn, opened } = setUp({ metadata: { token_endpoint: "https://evil.example/connect/token" } });
  await signIn.start();
  assert.match(why(signIn.state) ?? "", /named an address outside itself/);
  assert.equal(opened.length, 0);
});

test("a refusal says GeekOAuth's own code and none of its text", async () => {
  const set = setUp({ browse: (address) => set.come(address, { code: null, error: "access_denied", error_description: "some long text" }) });
  await set.signIn.start();
  assert.equal(why(set.signIn.state), "GeekOAuth did not sign you in (access_denied).");
  const refused = setUp({ token: () => Response.json({ error: "invalid_grant", error_description: "some long text" }, { status: 400 }) });
  await refused.signIn.start();
  assert.equal(why(refused.signIn.state), "GeekOAuth did not sign you in (invalid_grant, HTTP 400).");
});

test("no answer in time is said, and giving up says nothing", async () => {
  const slow = setUp({ browse: () => undefined, waitMs: 20 });
  await slow.signIn.start();
  assert.match(why(slow.signIn.state) ?? "", /Nothing came back from your browser/);
  const set = setUp({ browse: () => set.signIn.cancel() });
  await set.signIn.start();
  assert.deepEqual(set.signIn.state, { kind: "signed-out", why: null });
});

test("giving up before the browser opens stops it from opening", async () => {
  const held = Promise.withResolvers<void>();
  const set = setUp({ configuration: () => held.promise });
  const starting = set.signIn.start();
  set.signIn.cancel();
  held.resolve();
  await starting;
  assert.deepEqual([set.signIn.state, set.opened.length], [{ kind: "signed-out", why: null }, 0]);
});

test("a browser that cannot be opened is said", async () => {
  const { signIn } = setUp({ browse: () => Promise.reject(new Error("no browser")) });
  await signIn.start();
  assert.equal(why(signIn.state), "Your browser could not be opened to sign in.");
});

test("without a sign-in that can be kept, the person is not signed in", async () => {
  const { signIn } = setUp({ token: () => Response.json({ token_type: "Bearer", access_token: "a", expires_in: 900, id_token: idToken({}) }) });
  await signIn.start();
  assert.equal(signIn.state.kind, "signed-out");
});

test("a secure storage that says no keeps the first sign-in from being made, and says what to press", async () => {
  const { signIn, store } = setUp();
  store.kept.fail = new StorageRefusedError(new Error("denied"));
  await signIn.start();
  assert.equal(signIn.state.kind, "locked");
  assert.match(why(signIn.state) ?? "", /choose Always Allow/);
  await assert.rejects(signIn.accessToken());
});

test("a first sign-in that cannot be written says why, and is not kept", async () => {
  const { signIn, store } = setUp();
  store.kept.writeFail = code("ENOSPC");
  await signIn.start();
  assert.equal(why(signIn.state), "Your sign-in could not be saved on this computer (ENOSPC), so you are not signed in.");
  await assert.rejects(signIn.accessToken(), /signed out/);
});

test("opening the app again is still signed in, without asking GeekOAuth", async () => {
  const { signIn, asked } = setUp({ kept: signedIn });
  await signIn.open();
  assert.deepEqual([signIn.state, asked.length], [{ kind: "signed-in", name: "Jeff", warning: null }, 0]);
  const locked = setUp({ kept: signedIn });
  locked.store.kept.fail = new StorageRefusedError(new Error("denied"));
  await locked.signIn.open();
  assert.equal(locked.signIn.state.kind, "locked");
  assert.deepEqual(locked.store.kept.value, signedIn);
});

test("a corrupt sign-in file is signed out, says so and is removed, and does not stop the app", async () => {
  const { signIn, store } = setUp({ kept: signedIn });
  store.kept.fail = new CorruptFileError(new SyntaxError("Unexpected token"));
  await signIn.open();
  store.kept.fail = null;
  assert.equal(signIn.state.kind, "signed-out");
  assert.match(why(signIn.state) ?? "", /could not be read, so you are signed out/);
  assert.equal(store.kept.value, null);
  const stuck = setUp({ kept: signedIn });
  stuck.store.kept.fail = new CorruptFileError(new SyntaxError("Unexpected token"));
  stuck.store.kept.removeFail = code("EACCES");
  await stuck.signIn.open();
  assert.match(why(stuck.signIn.state) ?? "", /could not be deleted \(EACCES\)/);
  const unreadable = setUp({ kept: signedIn });
  unreadable.store.kept.fail = code("EIO");
  await unreadable.signIn.open();
  assert.match(why(unreadable.signIn.state) ?? "", /could not be read \(EIO\)/);
});

test("a token with less than a minute left is renewed, and the new sign-in is saved before it is used", async () => {
  const { signIn, store, asked, later } = setUp({ kept: signedIn });
  await signIn.open();
  assert.equal(await signIn.accessToken(), "access-1");
  assert.equal(asked[0].form.get("refresh_token"), "kept-refresh");
  assert.equal(store.kept.value?.refreshToken, "refresh-1");
  assert.equal(await signIn.accessToken(), "access-1");
  later(850_000);
  assert.equal(await signIn.accessToken(), "access-2");
  assert.equal(asked[1].form.get("refresh_token"), "refresh-1");
});

test("a renewed refresh token that cannot be saved is still the one used, and the person is told it will not outlast the app", async () => {
  const { signIn, store, asked, later, states } = setUp({ kept: signedIn });
  await signIn.open();
  store.kept.writeFail = new StorageRefusedError(new Error("denied"));
  assert.equal(await signIn.accessToken(), "access-1");
  assert.equal(store.kept.value?.refreshToken, "kept-refresh");
  const warned = states.at(-1);
  assert.ok(warned?.kind === "signed-in");
  assert.match(warned.warning ?? "", /could not be saved on this computer: this computer's secure storage refused it\. It works until you close the uploader/);
  later(850_000);
  assert.equal(await signIn.accessToken(), "access-2");
  assert.equal(asked[1].form.get("refresh_token"), "refresh-1", "the renewal used the token kept in memory, not the spent one on disk");
  store.kept.writeFail = null;
  later(850_000);
  assert.equal(await signIn.accessToken(), "access-3");
  assert.deepEqual(signIn.state, { kind: "signed-in", name: "Jeff", warning: null });
  assert.equal(store.kept.value?.refreshToken, "refresh-3");
});

test("two calls at once renew once", async () => {
  const { signIn, asked } = setUp({ kept: signedIn });
  await signIn.open();
  assert.deepEqual(await Promise.all([signIn.accessToken(), signIn.accessToken(), signIn.accessToken(true)]), ["access-1", "access-1", "access-1"]);
  assert.equal(asked.length, 1);
});

test("GeekOAuth's configuration is asked for once, and asked again only after it failed", async () => {
  let fail = true;
  const set = setUp({
    kept: signedIn,
    configuration: async () => {
      if (fail) throw new TypeError("fetch failed");
    },
  });
  await set.signIn.open();
  await assert.rejects(set.signIn.accessToken(), TypeError);
  fail = false;
  assert.equal(await set.signIn.accessToken(), "access-1");
  set.later(850_000);
  assert.equal(await set.signIn.accessToken(), "access-2");
  await set.signIn.out();
  assert.equal(set.configured.count, 2);
});

test("a sign-in GeekOAuth has ended is over here too, and an unreachable GeekOAuth is not", async () => {
  const ended = setUp({ kept: signedIn, token: () => Response.json({ error: "invalid_grant" }, { status: 400 }) });
  await ended.signIn.open();
  await assert.rejects(ended.signIn.accessToken(), /Your sign-in has ended/);
  assert.deepEqual([ended.signIn.state.kind, ended.store.kept.value], ["signed-out", null]);
  for (const token of [() => Response.json({ error: "server_error" }, { status: 500 }), () => Promise.reject(new TypeError("fetch failed"))]) {
    const away = setUp({ kept: signedIn, token });
    await away.signIn.open();
    await assert.rejects(away.signIn.accessToken());
    assert.deepEqual([away.signIn.state.kind, away.store.kept.value], ["signed-in", signedIn]);
  }
});

test("signing out forgets it here at once and ends it at GeekOAuth", async () => {
  const { signIn, store, asked } = setUp({ kept: signedIn });
  await signIn.open();
  await signIn.out();
  assert.deepEqual([signIn.state, store.kept.value], [{ kind: "signed-out", why: null }, null]);
  assert.deepEqual([asked[0].path, asked[0].form.get("token"), asked[0].form.get("token_type_hint")], ["/connect/revoke", "kept-refresh", "refresh_token"]);
  await assert.rejects(signIn.accessToken());
});

test("signing out ends it at GeekOAuth even when the file kept here cannot be deleted, and says so", async () => {
  const { signIn, store, asked } = setUp({ kept: signedIn });
  await signIn.open();
  store.kept.removeFail = code("EACCES");
  await signIn.out();
  assert.equal(signIn.state.kind, "signed-out");
  assert.match(why(signIn.state) ?? "", /^You are signed out here\. The sign-in kept on this computer could not be deleted \(EACCES\)\.$/);
  assert.deepEqual([asked[0].path, asked[0].form.get("token")], ["/connect/revoke", "kept-refresh"]);
  await assert.rejects(signIn.accessToken());
});

test("signing out when GeekOAuth does not answer is still signed out, and says so", async () => {
  const { signIn, store } = setUp({ kept: signedIn, revoke: new Response(null, { status: 503 }) });
  await signIn.open();
  await signIn.out();
  assert.equal(store.kept.value, null);
  assert.match(why(signIn.state) ?? "", /GeekOAuth did not answer/);
});

test("a renewal on its way when the person signs out is not kept", async () => {
  const held = Promise.withResolvers<Response>();
  const { signIn, store } = setUp({ kept: signedIn, token: () => held.promise });
  await signIn.open();
  const renewing = signIn.accessToken();
  await signIn.out();
  held.resolve(Response.json({ token_type: "Bearer", access_token: "late", refresh_token: "late", expires_in: 900 }));
  await assert.rejects(renewing, /signed out/);
  assert.equal(store.kept.value, null);
});
