import assert from "node:assert/strict";
import { test } from "node:test";
import { HUB_JOINS, HUB_MESSAGES, HUB_NAMES, formatEvent, readReason } from "@/lib/live-protocol";

test("the hubs' messages are the ones GeekAPI's AgentRunNotifier and PublishingNotifier send", () => {
  assert.deepEqual(
    [...HUB_MESSAGES],
    [
      "AgentRunUpdated",
      "MediaStored",
      "MediaMade",
      "DraftUpdated",
      "DraftRemoved",
      "PostUpdated",
      "PostRemoved",
      "MetricsUpdated",
      "AccountUpdated",
      "InboxThreadUpdated",
      "InboxLockChanged",
      "InboxSlaBreached",
      "InboxTriageUpdated",
      "IdeasUpdated",
      "StrategyReportUpdated",
      "SmartQueueUpdated",
    ],
  );
});

test("the runs' hub is joined by asking for the caller's own workspace, and Publishing's joins by itself", () => {
  assert.deepEqual([...HUB_NAMES], ["agentRuns", "publishing"]);
  assert.deepEqual(HUB_JOINS, { agentRuns: "JoinAgentRuns" });
});

test("an event is one data line, whatever its text holds", () => {
  assert.equal(formatEvent("off", { reason: "a\nb" }), 'event: off\ndata: {"reason":"a\\nb"}\n\n');
});

test("a reason is read only from the shape that carries one", () => {
  assert.equal(readReason('{"reason":"No."}'), "No.");
  assert.equal(readReason('{"other":1}'), null);
  assert.equal(readReason("not json"), null);
});
