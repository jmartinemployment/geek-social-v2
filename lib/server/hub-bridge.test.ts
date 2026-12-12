import "@/test/set-env";
import assert from "node:assert/strict";
import { test } from "node:test";
import { createHubBridge, httpStatusOf, joinRefusal, mintVideoHubTicket, retryDecision } from "@/lib/server/hub-bridge";

test("an outage is retried without limit, backing off to a cap", () => {
  assert.deepEqual(retryDecision(0, new Error("socket hang up")), { kind: "retry", delayMs: 0 });
  assert.deepEqual(retryDecision(3, new Error("socket hang up")), { kind: "retry", delayMs: 5000 });
  assert.deepEqual(retryDecision(50, new Error("socket hang up")), { kind: "retry", delayMs: 30000 });
});

test("a refused sign-in or a missing permission stops, with the reason", () => {
  const ended = retryDecision(0, Object.assign(new Error("Unauthorized"), { statusCode: 401 }));
  assert.equal(ended.kind, "stop");
  const forbidden = retryDecision(0, new Error("Failed to complete negotiation with the server: Error: Forbidden: Status code '403'"));
  assert.equal(forbidden.kind, "stop");
  assert.match(forbidden.kind === "stop" ? forbidden.reason : "", /geek-social-v2\.manage/);
});

test("the status is read from SignalR's error or from a negotiation message", () => {
  assert.equal(httpStatusOf(Object.assign(new Error("x"), { statusCode: 503 })), 503);
  assert.equal(httpStatusOf(new Error("Unauthorized: Status code '401'")), 401);
  assert.equal(httpStatusOf(new Error("socket hang up")), undefined);
  assert.equal(httpStatusOf(undefined), undefined);
});

test("a refused join says GeekAPI's own reason, or plainly that the sign-in lacks the permission", () => {
  assert.equal(
    joinRefusal(new Error("An unexpected error occurred invoking 'JoinAgentRuns' on the server. HubException: Create your workspace before connecting.")),
    "Create your workspace before connecting.",
  );
  assert.match(joinRefusal(new Error("Failed to invoke 'JoinAgentRuns' because user is unauthorized")), /geek-social-v2\.manage/);
  assert.equal(joinRefusal(new Error("Invocation canceled due to the underlying connection being closed.")),
    "GeekAPI refused to follow your runs live: Invocation canceled due to the underlying connection being closed.");
});

test("createHubBridge accepts an async accessTokenFactory for single-use hub tickets", () => {
  const connection = createHubBridge(
    async () => "single-use-ticket",
    {
      onAttemptFailed: () => {},
      onGiveUp: () => {},
    },
    "https://api.geekatyourspot.com/hubs/video-realtime",
  );
  assert.ok(connection);
});

test("mintVideoHubTicket posts {} with Bearer auth and returns the single-use ticket", async () => {
  const seen: { url: string; init: RequestInit | undefined }[] = [];
  const fakeFetch: typeof fetch = async (input, init) => {
    seen.push({ url: String(input), init });
    return new Response(
      JSON.stringify({ ticket: "fresh-ticket-1", hubPath: "/hubs/video-realtime", expiresInSeconds: 60 }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    );
  };

  const ticket = await mintVideoHubTicket("https://api.geekatyourspot.com", "secret-jwt-token", fakeFetch);
  assert.equal(ticket, "fresh-ticket-1");
  assert.equal(seen.length, 1);
  assert.equal(seen[0]?.url, "https://api.geekatyourspot.com/api/geek-video/live/ticket");
  assert.equal(seen[0]?.init?.method, "POST");
  assert.equal(seen[0]?.init?.body, "{}");
  const headers = new Headers(seen[0]?.init?.headers);
  assert.equal(headers.get("authorization"), "Bearer secret-jwt-token");
  assert.equal(headers.get("content-type"), "application/json");
});

test("mintVideoHubTicket throws an error carrying statusCode on 401/403 so retryDecision stops without leaking the token", async () => {
  for (const status of [401, 403]) {
    const fakeFetch: typeof fetch = async () =>
      new Response(JSON.stringify({ error: "Not permitted.", code: "forbidden" }), { status });
    try {
      await mintVideoHubTicket("https://api.geekatyourspot.com", "super-secret-jwt", fakeFetch);
      assert.fail(`expected ${status} to throw`);
    } catch (err) {
      assert.ok(err instanceof Error);
      assert.equal(httpStatusOf(err), status);
      assert.equal(retryDecision(0, err).kind, "stop");
      // Also verify SignalR's negotiate wrapper preserves the HTTP status in message text.
      const wrapped = new Error(`Failed to complete negotiation with the server: ${err}`);
      assert.equal(httpStatusOf(wrapped), status);
      assert.equal(retryDecision(0, wrapped).kind, "stop");
      assert.ok(!err.message.includes("super-secret-jwt"));
    }
  }
});

test("mintVideoHubTicket rejects malformed ticket payloads", async () => {
  const fakeFetch: typeof fetch = async () =>
    new Response(JSON.stringify({ ticket: "" }), { status: 200 });
  await assert.rejects(
    mintVideoHubTicket("https://api.geekatyourspot.com", "secret-jwt-token", fakeFetch),
    /invalid video live ticket/i,
  );
});
