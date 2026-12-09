import "@/test/set-env";
import assert from "node:assert/strict";
import { test } from "node:test";
import { NextRequest } from "next/server";
import { ApiError } from "@/lib/api-error";
import type { ConnectCallback } from "@/lib/accounts";
import type { CallbackOutcome, ConnectOutcome, SocialAccount } from "@/lib/geekapi/publishing/types";
import { connectAtCallback, connectResultOf, finishConnect } from "@/lib/server/connect-callback";
import { CONNECT_COOKIE, readConnectResult } from "@/lib/server/connect-result";

const CHOICE_ID = "6f1c2b8e-3d4a-4e5f-9a0b-1c2d3e4f5a6b";
const query = (search: string) => new URLSearchParams(search);

const account = (platform: string, displayName: string): SocialAccount => ({
  id: "11111111-1111-1111-1111-111111111111",
  workspaceId: "22222222-2222-2222-2222-222222222222",
  platform,
  platformAccountId: "ACCOUNT1",
  displayName,
  canRenew: false,
  accessExpiresAt: null,
  refreshExpiresAt: null,
  status: "connected",
  statusReason: null,
  connectedAt: "2026-12-08T12:00:00Z",
  updatedAt: "2026-12-08T12:00:00Z",
  demo: false,
});

const connected = (platform: string, ...names: string[]): ConnectOutcome => ({
  connected: names.map((name) => account(platform, name)),
  choices: [],
  choiceId: null,
  choiceExpiresAt: null,
  notices: [],
});

/** GeekAPI's callback route as the test scripts it, recording each call. */
function geekApi(answer: (callback: ConnectCallback) => CallbackOutcome | Error) {
  const calls: { callback: ConnectCallback; code: string; state: string }[] = [];
  const complete = async (callback: ConnectCallback, code: string, state: string) => {
    calls.push({ callback, code, state });
    const value = answer(callback);
    if (value instanceof Error) throw value;
    return value;
  };
  return { complete, calls };
}

test("Meta's callback keeps the platform GeekAPI read from the signed state, Instagram or Facebook, for the choice that may follow", async () => {
  const instagram = geekApi(() => ({ platform: "instagram", outcome: connected("instagram", "geekatyourspot") }));
  assert.deepEqual(await connectAtCallback(query("code=CODE1&state=STATE1"), "meta", instagram.complete), {
    platform: "instagram",
    connected: ["geekatyourspot"],
    notices: [],
    error: null,
    choice: null,
  });
  assert.deepEqual(instagram.calls, [{ callback: "meta", code: "CODE1", state: "STATE1" }]);

  const expiresAt = "2026-12-08T12:15:00Z";
  const facebook = geekApi(() => ({
    platform: "facebook",
    outcome: {
      connected: [],
      choices: [{ platformAccountId: "PAGE1", displayName: "One" }, { platformAccountId: "PAGE2", displayName: "Two" }],
      choiceId: CHOICE_ID,
      choiceExpiresAt: expiresAt,
      notices: ["One Page was left out."],
    },
  }));
  assert.deepEqual(await connectAtCallback(query("code=CODE2&state=STATE2"), "meta", facebook.complete), {
    platform: "facebook",
    connected: [],
    notices: ["One Page was left out."],
    error: null,
    choice: { id: CHOICE_ID, expiresAt },
  });
});

test("each other callback finishes its one kind of account, named as before when something goes wrong", async () => {
  for (const [callback, platform, host] of [
    ["linkedin", "linkedin_organization", "LinkedIn"],
    ["linkedin-profile", "linkedin_member", "LinkedIn"],
    ["youtube", "youtube", "Google"],
  ] as const) {
    const api = geekApi(() => ({ platform, outcome: connected(platform, "Geek @ Your Spot") }));
    assert.deepEqual(await connectAtCallback(query("code=C&state=S"), callback, api.complete), {
      platform,
      connected: ["Geek @ Your Spot"],
      notices: [],
      error: null,
      choice: null,
    });
    assert.equal(api.calls[0].callback, callback);

    const refused = await connectAtCallback(query("error=access_denied"), callback, api.complete);
    assert.equal(refused.platform, platform);
    assert.equal(refused.error, `${host} did not connect the account (access_denied). Nothing was connected.`);
    assert.equal(api.calls.length, 1);
  }
});

test("Google's one callback keeps the platform GeekAPI read from the signed state, a YouTube channel or a Google Business Profile location", async () => {
  const expiresAt = "2026-12-09T15:15:00Z";
  const business = geekApi(() => ({
    platform: "google_business",
    outcome: {
      connected: [],
      choices: [
        { platformAccountId: "accounts/111/locations/9001", displayName: "Geek @ Your Spot (Miami)" },
        { platformAccountId: "accounts/222/locations/9002", displayName: "Geek @ Your Spot Labs" },
      ],
      choiceId: CHOICE_ID,
      choiceExpiresAt: expiresAt,
      notices: [],
    },
  }));
  assert.deepEqual(await connectAtCallback(query("code=CODE1&state=STATE1"), "youtube", business.complete), {
    platform: "google_business",
    connected: [],
    notices: [],
    error: null,
    choice: { id: CHOICE_ID, expiresAt },
  });
  assert.deepEqual(business.calls, [{ callback: "youtube", code: "CODE1", state: "STATE1" }]);

  const channel = geekApi(() => ({ platform: "youtube", outcome: connected("youtube", "Geek @ Your Spot") }));
  assert.equal((await connectAtCallback(query("code=C&state=S"), "youtube", channel.complete)).platform, "youtube");
});

test("LinkedIn's refusal of the permissions a sign-in asks for says which LinkedIn product the app is missing, and a cancel says so", async () => {
  const api = geekApi(() => {
    throw new Error("GeekAPI must not be asked.");
  });

  const page = await connectAtCallback(
    query("error=unauthorized_scope_error&error_description=Scope+%22rw_organization_admin%22+is+not+authorized"),
    "linkedin",
    api.complete,
  );
  assert.equal(page.platform, "linkedin_organization");
  assert.equal(
    page.error,
    "LinkedIn refused the permissions this sign-in asks for (unauthorized_scope_error). LinkedIn grants a Page's permissions only to an app it has approved for the Community Management API, so GeekSocial's LinkedIn Pages app does not have that approval yet. Nothing was connected.",
  );
  assert.doesNotMatch(page.error ?? "", /is not authorized/);

  const profile = await connectAtCallback(query("error=unauthorized_scope_error"), "linkedin-profile", api.complete);
  assert.match(profile.error ?? "", /Share on LinkedIn and Sign In with LinkedIn using OpenID Connect/);

  const cancelled = await connectAtCallback(query("error=user_cancelled_authorize"), "linkedin", api.complete);
  assert.equal(
    cancelled.error,
    "The sign-in was cancelled at LinkedIn (user_cancelled_authorize), so nothing was connected. Connect again and allow access to finish it.",
  );
  assert.equal(api.calls.length, 0);
});

test("a refusal at the network, or a return without a code or a state, is said in this app's words and GeekAPI is not asked", async () => {
  const api = geekApi(() => {
    throw new Error("GeekAPI must not be asked.");
  });

  const refused = await connectAtCallback(query("error=access_denied&error_description=<b>anything</b>"), "meta", api.complete);
  assert.deepEqual(refused, {
    platform: "meta",
    connected: [],
    notices: [],
    error: "Facebook did not connect the account (access_denied). Nothing was connected.",
    choice: null,
  });
  const odd = await connectAtCallback(query("error=<script>"), "meta", api.complete);
  assert.equal(odd.error, "Facebook did not connect the account. Nothing was connected.");

  for (const search of ["state=STATE1", "code=CODE1", "code=&state=STATE1", ""]) {
    const result = await connectAtCallback(query(search), "meta", api.complete);
    assert.equal(result.error, "Facebook sent the browser back without a sign-in code, so nothing was connected. Start the connection again.");
    assert.equal(result.choice, null);
  }
  assert.equal(api.calls.length, 0);
});

test("GeekAPI's refusal is said in its own words, and a fault in this app is thrown on", async () => {
  const refusing = geekApi(() => new ApiError("This connection was started for linkedin_organization, which does not return to this address.", 400, "invalid_request"));
  assert.deepEqual(await connectAtCallback(query("code=C&state=S"), "meta", refusing.complete), {
    platform: "meta",
    connected: [],
    notices: [],
    error: "This connection was started for linkedin_organization, which does not return to this address.",
    choice: null,
  });

  const broken = geekApi(() => new TypeError("a bug"));
  await assert.rejects(connectAtCallback(query("code=C&state=S"), "meta", broken.complete), TypeError);
});

test("an answer for a platform that does not return to this callback, or with nothing in it, is not kept as a result", async () => {
  const elsewhere = geekApi(() => ({ platform: "linkedin_organization", outcome: connected("linkedin_organization", "Geek @ Your Spot") }));
  const result = await connectAtCallback(query("code=C&state=S"), "meta", elsewhere.complete);
  assert.equal(result.platform, "meta");
  assert.deepEqual(result.connected, []);
  assert.equal(result.choice, null);
  assert.match(result.error ?? "", /"linkedin_organization", which does not return to this address/);

  const empty = geekApi(() => ({ platform: "youtube", outcome: connected("youtube") }));
  assert.match((await connectAtCallback(query("code=C&state=S"), "youtube", empty.complete)).error ?? "", /neither an account connected nor any to choose from/);
});

test("the earlier /accounts/callback/{platform} address finishes as before, with the platform it names", async () => {
  const seen: string[] = [];
  const result = await connectResultOf(query("code=CODE1&state=STATE1"), { platform: "facebook", host: "Facebook" }, async (code, state) => {
    seen.push(code, state);
    return { platform: "facebook", outcome: connected("facebook", "Geek @ Your Spot") };
  });
  assert.deepEqual(result, { platform: "facebook", connected: ["Geek @ Your Spot"], notices: [], error: null, choice: null });
  assert.deepEqual(seen, ["CODE1", "STATE1"]);
});

test("the result is kept in the accounts page's cookie and the browser is sent there, never cached", () => {
  const response = finishConnect({ platform: "instagram", connected: ["geekatyourspot"], notices: [], error: null, choice: null });

  assert.equal(response.status, 303);
  assert.equal(response.headers.get("location"), "http://localhost:3008/accounts");
  assert.equal(response.headers.get("cache-control"), "no-store");
  const line = response.headers.getSetCookie().find((cookie) => cookie.startsWith(`${CONNECT_COOKIE}=`));
  assert.ok(line);
  assert.match(line, /Path=\/accounts/i);
  assert.match(line, /HttpOnly/i);
  // Read back as the accounts page reads it: through Next's own cookie parsing of the browser's Cookie header.
  const stored = readConnectResult(new NextRequest("http://localhost:3008/accounts", { headers: { cookie: line.split(";")[0] } }).cookies);
  assert.equal(stored.kind, "result");
  assert.equal(stored.kind === "result" ? stored.result.platform : null, "instagram");
});
