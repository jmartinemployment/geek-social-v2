import assert from "node:assert/strict";
import { test } from "node:test";
import { earlierRunWords, earlierRuns } from "@/lib/earlier-runs";
import type { AgentRun } from "@/lib/geekapi/runs/types";

const run = (id: string, change: Partial<AgentRun> = {}): AgentRun => ({
  id,
  workspaceId: "ws-1",
  method: "repurpose",
  sourceType: "rag_project",
  ragProjectId: "project-1",
  ragAngle: null,
  ragPageId: null,
  sourceMediaId: null,
  sourceText: null,
  sourceTitle: null,
  status: "completed",
  currentStep: "done",
  contentBrief: null,
  editorialOutputs: null,
  videoOutputs: null,
  qaReport: null,
  pieces: null,
  derivedMediaIds: [],
  failureStep: null,
  errorMessage: null,
  workerLockId: null,
  lockedUntil: null,
  createdAt: "2026-12-04T09:00:00Z",
  updatedAt: "2026-12-04T09:08:00Z",
  completedAt: "2026-12-04T09:08:00Z",
  ...change,
});

test("each run is kept to what tells it apart: when it started, what it started from, its words and its state, in GeekAPI's order", () => {
  const listed = earlierRuns([
    run("run-3", { sourceType: "video", sourceTitle: "Cash flow Q&A", status: "in_progress", createdAt: "2026-12-05T10:30:00Z" }),
    run("run-2", { ragPageId: "page-1", ragAngle: "For contractors", status: "failed", createdAt: "2026-12-05T08:00:00Z" }),
    run("run-1"),
  ]);
  assert.deepEqual(listed, [
    { id: "run-3", createdAt: "2026-12-05T10:30:00Z", start: "A video", title: "Cash flow Q&A", state: "In progress" },
    { id: "run-2", createdAt: "2026-12-05T08:00:00Z", start: "A page", title: "For contractors", state: "Failed" },
    { id: "run-1", createdAt: "2026-12-04T09:00:00Z", start: "The brief", title: null, state: "Completed" },
  ]);
  assert.equal(earlierRunWords(listed[0], "5 Dec 2026, 10:30"), "5 Dec 2026, 10:30 · A video · Cash flow Q&A · In progress");
  assert.equal(earlierRunWords(listed[2], "4 Dec 2026, 09:00"), "4 Dec 2026, 09:00 · The brief · Completed");
});

test("a state this app has no words for is shown with its code, never hidden", () => {
  assert.equal(earlierRuns([run("run-1", { status: "paused" })])[0].state, "Unrecognised status (paused)");
});

test("the run a screen shows is always listed, last when GeekAPI's newest runs leave it out, and never twice", () => {
  const old = run("run-old", { createdAt: "2026-01-02T09:00:00Z" });
  assert.deepEqual(
    earlierRuns([run("run-2"), run("run-1")], old).map((listed) => listed.id),
    ["run-2", "run-1", "run-old"],
  );
  assert.deepEqual(
    earlierRuns([run("run-2"), run("run-1")], run("run-1")).map((listed) => listed.id),
    ["run-2", "run-1"],
  );
});
