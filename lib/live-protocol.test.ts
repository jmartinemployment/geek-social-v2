import assert from "node:assert/strict";
import { test } from "node:test";
import { HUBS, HUB_JOINS, HUB_MESSAGES, HUB_NAMES, formatEvent, readReason } from "@/lib/live-protocol";

test("the hubs' messages are the ones GeekAPI's AgentRunNotifier, PublishingNotifier and VideoLiveEvents send", () => {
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
      "ProjectUpdated",
      "ProjectRemoved",
      "StoryboardUpdated",
      "JobQueued",
      "JobClaimed",
      "JobProgress",
      "JobCompleted",
      "JobFailed",
      "JobCancelled",
      "ShortsPlanned",
      "ShortUpdated",
      "ShortRemoved",
      "Resync",
    ],
  );
  assert.ok((HUBS.video as readonly string[]).includes("ProjectRemoved"));
  assert.ok((HUBS.video as readonly string[]).includes("ShortUpdated"));
  assert.ok((HUBS.video as readonly string[]).includes("ShortRemoved"));
});

test("the runs' hub is joined by asking for the caller's own workspace, while Publishing and Video join by themselves", () => {
  assert.deepEqual([...HUB_NAMES], ["agentRuns", "publishing", "video"]);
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
