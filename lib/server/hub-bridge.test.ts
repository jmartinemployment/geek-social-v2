import "@/test/set-env";
import assert from "node:assert/strict";
import { test } from "node:test";
import { httpStatusOf, joinRefusal, retryDecision } from "@/lib/server/hub-bridge";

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
