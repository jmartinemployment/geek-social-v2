import assert from "node:assert/strict";
import { test } from "node:test";
import { ApiError } from "@/lib/api-error";
import { publishingApi } from "@/lib/geekapi/publishing/api";
import { runsApi } from "@/lib/geekapi/runs/api";

const RUN = {
  id: "run-1",
  workspaceId: "ws-1",
  method: "repurpose",
  sourceType: "text",
  ragProjectId: null,
  ragAngle: null,
  ragPageId: null,
  sourceMediaId: null,
  sourceText: "Our close takes five days.",
  sourceTitle: null,
  status: "queued",
  currentStep: "ingestion_agent",
  contentBrief: null,
  editorialOutputs: null,
  videoOutputs: null,
  qaReport: null,
  derivedMediaIds: [],
  failureStep: null,
  errorMessage: null,
  workerLockId: null,
  lockedUntil: null,
  createdAt: "2026-12-04T09:00:00Z",
  updatedAt: "2026-12-04T09:00:00Z",
  completedAt: null,
};

const DRAFT = {
  id: "draft-1",
  workspaceId: "ws-1",
  runId: "run-1",
  method: "repurpose",
  platform: "facebook",
  postType: "authority_post",
  title: null,
  bodyText: "Close by day five.",
  mediaId: null,
  carouselSlides: null,
  hashtags: null,
  createdAt: "2026-12-04T09:08:00Z",
  updatedAt: "2026-12-04T09:08:00Z",
};

const answering = (body: unknown) => async () => new Response(JSON.stringify(body), { status: 200 });

const refusedNaming = (field: string) => (err: unknown) => {
  assert.ok(err instanceof ApiError);
  assert.match(err.message, new RegExp(`is not what this app reads \\(.*${field.replace(/\./g, "\\.")}: `));
  return true;
};

test("a run's pieces are read, and null is a run started before it was asked what to make", async () => {
  const asked = { counts: { text_post: 3 }, places: ["linkedin"], linkPageId: null, ctaId: null };
  assert.deepEqual((await runsApi(answering({ ...RUN, pieces: asked })).run("run-1")).pieces, asked);
  assert.equal((await runsApi(answering({ ...RUN, pieces: null })).run("run-1")).pieces, null);
});

test("a run answer without pieces is refused with the field named, never read as an old run", async () => {
  await assert.rejects(runsApi(answering(RUN)).run("run-1"), refusedNaming("pieces"));
  await assert.rejects(runsApi(answering([RUN])).runs(), refusedNaming("0.pieces"));
});

test("a draft or a post answer without its link is refused with the field named, never read as no link", async () => {
  assert.equal((await runsApi(answering([{ ...DRAFT, linkUrl: null }])).drafts())[0].linkUrl, null);
  await assert.rejects(runsApi(answering([DRAFT])).drafts(), refusedNaming("0.linkUrl"));

  const post = {
    ...DRAFT,
    draftId: "draft-1",
    status: "scheduled",
    scheduledFor: "2026-12-05T15:00:00Z",
    publishedAt: null,
    errorMessage: null,
    accountId: "acc-1",
    platformPostId: null,
    preparedAt: null,
    youTubePrivacy: null,
    youTubeMadeForKids: null,
    youTubeAlteredContent: null,
  };
  assert.equal((await publishingApi(answering([{ ...post, linkUrl: "https://juniperledger.example/blog" }])).posts())[0].linkUrl, "https://juniperledger.example/blog");
  await assert.rejects(publishingApi(answering([post])).posts(), refusedNaming("0.linkUrl"));
});
