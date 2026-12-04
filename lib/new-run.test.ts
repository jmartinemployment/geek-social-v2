import assert from "node:assert/strict";
import { test } from "node:test";
import type { ProjectBriefView } from "@/lib/geekapi/runs/types";
import { readiness } from "@/lib/new-run";

const finished: ProjectBriefView = {
  id: "project-1",
  name: "Juniper Ledger",
  siteUrl: null,
  partnerUrls: [],
  competitorUrls: [],
  readable: true,
  fields: [],
  eeat: [],
  failures: [],
  unfinished: [],
  refusal: null,
};
const page = { id: "page-1", type: "pillar", name: "Month-end close", writtenAt: "2026-11-20T00:00:00Z" };
const project = (brief: ProjectBriefView, pages = [page]) => ({
  projectId: "project-1",
  brief: { ok: true as const, value: brief },
  pages: { ok: true as const, value: pages },
});

test("a project run is offered once a project is chosen and its brief is finished", () => {
  assert.equal(readiness("brief", { projectId: null, brief: null, pages: null }, null), "Choose a project to run.");
  assert.equal(readiness("brief", project(finished), null), null);
  assert.equal(readiness("page", project(finished), null), null);
});

test("an unfinished brief is said before the form is filled, in GeekAPI's own words, and Run is not offered", () => {
  const refusal = "Finish this project's brief in Content Creator: Buying stage, Tone of voice.";
  assert.equal(readiness("brief", project({ ...finished, unfinished: ["Buying stage", "Tone of voice"], refusal }), null), refusal);
  assert.equal(readiness("page", project({ ...finished, readable: false, refusal: "This project's brief cannot be read." }), null), "This project's brief cannot be read.");
});

test("a brief that could not be read never lets a run start", () => {
  const failed = { ok: false as const, error: { message: "GeekAPI is down", status: 503, code: null } };
  assert.equal(readiness("brief", { projectId: "project-1", brief: failed, pages: null }, null), "The project's brief could not be read, so the run cannot start.");
});

test("a run from a page needs the project to have a published page", () => {
  assert.equal(readiness("page", project(finished, []), null), "This project has no published long-form page yet. Start from the brief instead.");
  assert.equal(readiness("brief", project(finished, []), null), null);
});

test("text needs nothing more, and a video needs one on the media server", () => {
  assert.equal(readiness("text", { projectId: null, brief: null, pages: null }, null), null);
  assert.equal(readiness("video", { projectId: null, brief: null, pages: null }, 0), "There is no video on the media server to start from.");
  assert.equal(readiness("video", { projectId: null, brief: null, pages: null }, 2), null);
});
