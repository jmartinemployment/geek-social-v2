import assert from "node:assert/strict";
import { test } from "node:test";
import { merged, readFrom } from "@/components/run/Timeline";
import type { AgentRunStep } from "@/lib/geekapi/runs/types";

const log = (seq: number, status: string): AgentRunStep => ({
  id: `log-${seq}`,
  seq,
  runId: "w",
  workspaceId: "t",
  step: "parallel_generation",
  agentName: "article_agent",
  attemptNumber: 1,
  status,
  inputPayload: {},
  outputPayload: null,
  qaCritique: null,
  toolCalls: [],
  modelUsed: null,
  promptTokens: null,
  completionTokens: null,
  durationMs: null,
  errorDetails: null,
  startedAt: "2026-12-02T10:00:00Z",
  finishedAt: null,
});

test("with nothing held, the first read takes everything", () => {
  assert.equal(readFrom([]), null);
});

test("with every log finished, the read starts after the last one", () => {
  assert.equal(readFrom([log(3, "succeeded"), log(7, "failed")]), 7);
});

test("a log still running keeps its number when it finishes, so the read starts just before the earliest running one", () => {
  assert.equal(readFrom([log(3, "succeeded"), log(4, "started"), log(6, "started"), log(8, "succeeded")]), 3);
});

test("a log read again replaces its older copy, and the timeline stays in order", () => {
  const result = merged([log(5, "started"), log(2, "succeeded")], [log(5, "succeeded"), log(9, "started")]);
  assert.deepEqual(
    result.map((entry) => `${entry.seq}:${entry.status}`),
    ["2:succeeded", "5:succeeded", "9:started"],
  );
});
