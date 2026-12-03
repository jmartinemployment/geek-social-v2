import assert from "node:assert/strict";
import { test } from "node:test";
import { HUB_MESSAGES, formatEvent, readReason } from "@/lib/live-protocol";

test("the hub's messages are the ones GeekAPI's RepurposeProgressNotifier sends", () => {
  assert.deepEqual([...HUB_MESSAGES], ["WorkflowProgressUpdated", "MediaStored", "PostUpdated", "PostRemoved"]);
});

test("an event is one data line, whatever its text holds", () => {
  assert.equal(formatEvent("off", { reason: "a\nb" }), 'event: off\ndata: {"reason":"a\\nb"}\n\n');
});

test("a reason is read only from the shape that carries one", () => {
  assert.equal(readReason('{"reason":"No."}'), "No.");
  assert.equal(readReason('{"other":1}'), null);
  assert.equal(readReason("not json"), null);
});
