import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { openLiveStream, type LiveStreamHandlers } from "@/lib/browser/live-stream";
import { FakeEventSource, installFakeEventSource } from "@/test/fake-event-source";

/** Everything the stream reported, in order. */
function recorder() {
  const heard: string[] = [];
  const handlers: LiveStreamHandlers = {
    onLive: (resync) => heard.push(resync ? "live+resync" : "live"),
    onMessage: (name, body) => heard.push(`${name}:${JSON.stringify(body)}`),
    onReconnecting: (reason) => heard.push(`reconnecting:${reason}`),
    onOff: (reason) => heard.push(`off:${reason}`),
  };
  return { heard, handlers };
}

const open = (handlers: LiveStreamHandlers) => openLiveStream(handlers, (url) => new FakeEventSource(url) as unknown as EventSource);

beforeEach(() => installFakeEventSource());

test("the first connect asks the page to read again, because the page rendered before the stream was up", () => {
  const { heard, handlers } = recorder();
  open(handlers);
  FakeEventSource.instances[0].send("live");
  assert.deepEqual(heard, ["live+resync"]);
});

test("a planned handover overlaps the two streams: nothing is missed, nothing is read twice, and no resync is asked for", () => {
  const { heard, handlers } = recorder();
  open(handlers);
  const [first] = FakeEventSource.instances;
  first.send("live");

  first.send("renew");
  assert.equal(FakeEventSource.instances.length, 2, "the next stream opens at the notice, before the first one ends");
  const second = FakeEventSource.instances[1];

  // Until the new stream is live, the old one carries the messages; the new one's copies are not passed on twice.
  first.send("HeldPostUpdated", { heldPostId: "a", status: "draft" });
  second.send("HeldPostUpdated", { heldPostId: "a", status: "draft" });
  second.send("live");
  assert.ok(first.closed, "the old stream is closed once the new one is live");

  // From then on, only the new stream speaks; the old one's end is not a drop.
  first.fail(FakeEventSource.CONNECTING);
  second.send("WorkflowProgressUpdated", { workflowId: "w" });

  assert.deepEqual(heard, [
    "live+resync",
    'HeldPostUpdated:{"heldPostId":"a","status":"draft"}',
    "live",
    'WorkflowProgressUpdated:{"workflowId":"w"}',
  ]);
});

test("a real drop asks the page to read again once the stream is back", () => {
  const { heard, handlers } = recorder();
  open(handlers);
  const [stream] = FakeEventSource.instances;
  stream.send("live");
  stream.fail(FakeEventSource.CONNECTING);
  stream.send("live");
  assert.deepEqual(heard, ["live+resync", "reconnecting:null", "live+resync"]);
});

test("the server's hub reconnecting is a drop too", () => {
  const { heard, handlers } = recorder();
  open(handlers);
  const [stream] = FakeEventSource.instances;
  stream.send("live");
  stream.send("reconnecting", { reason: "GeekAPI restarted" });
  stream.send("live");
  assert.deepEqual(heard, ["live+resync", "reconnecting:GeekAPI restarted", "live+resync"]);
});

test("a successor that fails before it is live is dropped, and the stream in use carries on", () => {
  const { heard, handlers } = recorder();
  open(handlers);
  const [first] = FakeEventSource.instances;
  first.send("live");
  first.send("renew");
  const second = FakeEventSource.instances[1];
  second.fail(FakeEventSource.CLOSED);
  assert.ok(second.closed);
  first.send("MediaStored", { mediaId: "m" });
  assert.deepEqual(heard, ["live+resync", 'MediaStored:{"mediaId":"m"}']);
});

test("a refusal turns live updates off with its reason, and closes every stream", () => {
  const { heard, handlers } = recorder();
  open(handlers);
  const [stream] = FakeEventSource.instances;
  stream.send("off", { reason: "No permission." });
  assert.ok(stream.closed);
  assert.deepEqual(heard, ["off:No permission."]);
});

test("a message that cannot be read stops live updates rather than passing on nothing", () => {
  const { heard, handlers } = recorder();
  open(handlers);
  const [stream] = FakeEventSource.instances;
  stream.send("live");
  stream.send("HeldPostUpdated", "{not json");
  assert.equal(heard.at(-1), "off:The live stream sent a HeldPostUpdated message that could not be read, so live updates were stopped.");
});

test("closing stops every stream, a successor included", () => {
  const { handlers } = recorder();
  const close = open(handlers);
  const [first] = FakeEventSource.instances;
  first.send("live");
  first.send("renew");
  close();
  assert.ok(FakeEventSource.instances.every((stream) => stream.closed));
});

test("a refusal or a retry on the very first stream, before it was ever live, is still reported", () => {
  const refused = recorder();
  open(refused.handlers);
  FakeEventSource.instances[0].send("off", { reason: "Sign in again." });
  assert.deepEqual(refused.heard, ["off:Sign in again."]);

  installFakeEventSource();
  const retrying = recorder();
  open(retrying.handlers);
  FakeEventSource.instances[0].send("reconnecting", { reason: "GeekAPI is starting" });
  FakeEventSource.instances[0].send("live");
  assert.deepEqual(retrying.heard, ["reconnecting:GeekAPI is starting", "live+resync"]);
});
