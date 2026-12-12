import assert from "node:assert/strict";
import { test } from "node:test";
import { ApiError } from "@/lib/api-error";
import { publishingApi } from "@/lib/geekapi/publishing/api";

/** A GeekAPI that answers every call with the status and body given, and records the path and method of each call. */
function answering(status: number, body: unknown) {
  const asked: { path: string; method: string | undefined }[] = [];
  const send = async (path: string, init?: RequestInit) => {
    asked.push({ path, method: init?.method });
    return new Response(JSON.stringify(body), { status });
  };
  return { api: publishingApi(send), asked };
}

test("a release answers the outcome GeekAPI sent, sent by a POST to the post's release route", async () => {
  const { api, asked } = answering(200, { status: "published", platformPostId: "urn:li:share:7", error: null });
  assert.deepEqual(await api.release("post-1"), {
    ok: true,
    outcome: { status: "published", platformPostId: "urn:li:share:7", error: null, failureKind: null },
  });
  assert.deepEqual(asked, [{ path: "/api/publishing/posts/post-1/release", method: "POST" }]);
});

test("a sign-in that came back to a /connect callback is finished by a POST naming the callback, and answers GeekAPI's platform", async () => {
  const outcome = { connected: [], choices: [], choiceId: null, choiceExpiresAt: null, notices: [] };
  const { api, asked } = answering(200, { platform: "instagram", outcome });
  assert.deepEqual(await api.completeAtCallback("meta", "CODE1", "STATE1"), { platform: "instagram", outcome });
  assert.deepEqual(asked, [{ path: "/api/publishing/accounts/callbacks/meta/complete", method: "POST" }]);
  await answering(200, { platform: "linkedin_member", outcome }).api.completeAtCallback("linkedin-profile", "CODE1", "STATE1");
});

test("a failed post or a demo account's not-sent post is an outcome too, with GeekAPI's reason", async () => {
  assert.deepEqual(
    await answering(200, { status: "failed", platformPostId: null, error: "Instagram was still processing it.", failureKind: "still_processing" }).api.release("post-1"),
    {
      ok: true,
      outcome: { status: "failed", platformPostId: null, error: "Instagram was still processing it.", failureKind: "still_processing" },
    },
  );
  assert.deepEqual(await answering(200, { status: "not_sent", platformPostId: null, error: null }).api.release("post-1"), {
    ok: true,
    outcome: { status: "not_sent", platformPostId: null, error: null, failureKind: null },
  });
});

test("a 409 is a typed answer, not a thrown error, carrying GeekAPI's own sentence", async () => {
  const { api } = answering(409, {
    error: "A Reel is prepared 30 minutes before its time, and this one has not been prepared yet, so nothing was sent.",
    code: "conflict",
  });
  assert.deepEqual(await api.release("post-1"), {
    ok: false,
    reason: "refused",
    message: "A Reel is prepared 30 minutes before its time, and this one has not been prepared yet, so nothing was sent.",
  });
});

test("a 404 is a typed answer, not a thrown error: there is no such post", async () => {
  const { api } = answering(404, { error: "No such post.", code: "not_found" });
  assert.deepEqual(await api.release("post-1"), { ok: false, reason: "not_found" });
});

test("any other refusal is thrown as GeekAPI's own ApiError", async () => {
  const { api } = answering(500, { error: "The publisher is unavailable just now.", code: "store_unavailable" });
  await assert.rejects(api.release("post-1"), (err: unknown) => {
    assert.ok(err instanceof ApiError);
    assert.equal(err.status, 500);
    assert.equal(err.code, "store_unavailable");
    assert.equal(err.message, "The publisher is unavailable just now.");
    return true;
  });
});

test("an answer with a status this app does not read is refused with the field named, never read as sent", async () => {
  const { api } = answering(200, { status: "scheduled", platformPostId: null, error: null });
  await assert.rejects(api.release("post-1"), (err: unknown) => {
    assert.ok(err instanceof ApiError);
    assert.match(err.message, /is not what this app reads \(status: /);
    return true;
  });
});

test("scheduling a draft forwards allowWithoutYouTubeUrl when provided", async () => {
  const sent: { path: string; method: string | undefined; body: unknown }[] = [];
  const scheduledPost = {
    id: "post-1",
    workspaceId: "ws-1",
    draftId: "draft-1",
    platform: "linkedin",
    postType: "short_video",
    title: "Short hook",
    bodyText: "Watch the full walkthrough.",
    mediaId: "media-1",
    carouselSlides: null,
    hashtags: null,
    status: "scheduled",
    scheduledFor: "2026-12-15T14:00:00Z",
    publishedAt: null,
    errorMessage: null,
    failureKind: null,
    createdAt: "2026-12-12T10:00:00Z",
    updatedAt: "2026-12-12T10:00:00Z",
    accountId: "acc-1",
    platformPostId: null,
    preparedAt: null,
    youTubePrivacy: null,
    youTubeMadeForKids: null,
    youTubeAlteredContent: null,
    linkUrl: null,
  };
  const api = publishingApi(async (path, init) => {
    sent.push({ path, method: init?.method, body: init?.body ? JSON.parse(String(init.body)) : undefined });
    return new Response(JSON.stringify(scheduledPost), { status: 200 });
  });

  const result = await api.schedule({
    draftId: "draft-1",
    accountId: "acc-1",
    scheduledFor: "2026-12-15T14:00:00Z",
    allowWithoutYouTubeUrl: true,
  });

  assert.equal(result.id, "post-1");
  assert.deepEqual(sent, [
    {
      path: "/api/publishing/posts",
      method: "POST",
      body: {
        draftId: "draft-1",
        accountId: "acc-1",
        scheduledFor: "2026-12-15T14:00:00Z",
        allowWithoutYouTubeUrl: true,
      },
    },
  ]);
});
