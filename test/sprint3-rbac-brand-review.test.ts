import "@/test/set-env";
import assert from "node:assert/strict";
import { test } from "node:test";
import { approveProblem, REVIEW_TONE } from "@/components/planner/DailyDraftDialog";
import { publishingApi } from "@/lib/geekapi/publishing/api";
import { parseValidationReport } from "@/lib/geekapi/review-types";
import { runsApi } from "@/lib/geekapi/runs/api";
import {
  canApproveBrandFacts,
  canApproveOrRequestChanges,
  canCreateReviewLinks,
  canManageBrandBrain,
  canManageMembers,
  canProposeBrandFacts,
  canReleasePosts,
  canSubmitForReview,
} from "@/lib/geekapi/team-types";
import { workspaceApi } from "@/lib/geekapi/workspace";
import { NOT_FOR_CRAWLERS, SIGNED_IN_AREAS } from "@/lib/site-areas";
import { config as proxyConfig } from "@/proxy";

function mockSend(responder: (path: string, init?: RequestInit) => unknown) {
  const calls: Array<{ path: string; method: string; body: string | null }> = [];
  const send = async (path: string, init?: RequestInit) => {
    calls.push({
      path,
      method: init?.method ?? "GET",
      body: typeof init?.body === "string" ? init.body : null,
    });
    const payload = responder(path, init);
    return new Response(JSON.stringify(payload), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  };
  return { send, calls };
}

const SAMPLE_DRAFT = {
  id: "11111111-1111-1111-1111-111111111111",
  workspaceId: "22222222-2222-2222-2222-222222222222",
  runId: null,
  method: "daily_post",
  platform: "linkedin",
  postType: "graphic",
  title: "Headline",
  bodyText: "Small businesses win with steady follow up.",
  mediaId: "33333333-3333-3333-3333-333333333333",
  carouselSlides: null,
  hashtags: null,
  createdAt: "2026-12-10T12:00:00Z",
  updatedAt: "2026-12-10T12:00:00Z",
  linkUrl: null,
  reviewState: "in_review",
  validationReport: {
    schemaVersion: "copy-guardrail.v1",
    passed: true,
    contentHash: "sha256:abc123",
    evaluatedAtUtc: "2026-12-10T12:00:00Z",
    violations: [],
  },
  validationContentHash: "sha256:abc123",
};

test("workspaceApi BFF wrappers call Brand Brain and Team routes", async () => {
  const { send, calls } = mockSend((path) => {
    if (path === "/api/workspace/brand") return { baseProfile: null, activeRules: [], facts: [] };
    if (path === "/api/workspace/members") return [];
    return { ok: true };
  });
  const api = workspaceApi(send);

  await api.brandSummary();
  await api.upsertBrandProfile({
    displayName: "Acme",
    canonicalBrandName: "Acme",
    canonicalDomain: "acme.com",
    primaryCtaText: null,
    primaryCtaUrl: null,
  });
  await api.createBrandRule({
    brandProfileId: "44444444-4444-4444-4444-444444444444",
    ruleType: "banned_phrase",
    pattern: "hypothetical",
    platformScope: null,
    replacementOrHint: "Use a real example.",
    severity: "blocker",
  });
  await api.deleteBrandRule("55555555-5555-5555-5555-555555555555");
  await api.createBrandFact({
    brandProfileId: "44444444-4444-4444-4444-444444444444",
    category: "product_spec",
    claimText: "Runs on standard cloud infrastructure.",
    sourceUrl: null,
  });
  await api.updateBrandFactStatus("66666666-6666-6666-6666-666666666666", "approved");
  await api.members();
  await api.upsertMember("77777777-7777-7777-7777-777777777777", "reviewer");
  await api.removeMember("77777777-7777-7777-7777-777777777777");

  assert.deepEqual(
    calls.map((c) => `${c.method} ${c.path}`),
    [
      "GET /api/workspace/brand",
      "PUT /api/workspace/brand/profile",
      "POST /api/workspace/brand/rules",
      "DELETE /api/workspace/brand/rules/55555555-5555-5555-5555-555555555555",
      "POST /api/workspace/brand/facts",
      "PUT /api/workspace/brand/facts/66666666-6666-6666-6666-666666666666/status",
      "GET /api/workspace/members",
      "PUT /api/workspace/members",
      "DELETE /api/workspace/members/77777777-7777-7777-7777-777777777777",
    ],
  );
});

test("runsApi and publishingApi BFF wrappers call approval, comment and review-link routes", async () => {
  const { send, calls } = mockSend((path) => {
    if (path.endsWith("/comments")) return [];
    if (path.includes("/comments/")) return { id: "c1" };
    if (path.includes("/review-links")) return { link: { id: "l1" }, token: "tok", reviewPath: "/review/tok" };
    return SAMPLE_DRAFT;
  });

  const runs = runsApi(send);
  const pub = publishingApi(send);

  const submitted = await runs.submitDraftForReview(SAMPLE_DRAFT.id);
  assert.equal(submitted.reviewState, "in_review");
  await runs.requestDraftChanges(SAMPLE_DRAFT.id, "Shorten paragraph two.");
  await runs.reviewApproveDraft(SAMPLE_DRAFT.id);
  await runs.draftComments(SAMPLE_DRAFT.id);
  await runs.addDraftComment(SAMPLE_DRAFT.id, "Looks clean.");
  await runs.resolveDraftComment(SAMPLE_DRAFT.id, "c1", true);
  await pub.createReviewLink([SAMPLE_DRAFT.id], "Client A", 7);

  assert.deepEqual(
    calls.map((c) => `${c.method} ${c.path}`),
    [
      `POST /api/geek-content-creator/drafts/${SAMPLE_DRAFT.id}/submit-for-review`,
      `POST /api/geek-content-creator/drafts/${SAMPLE_DRAFT.id}/request-changes`,
      `POST /api/geek-content-creator/drafts/${SAMPLE_DRAFT.id}/review-approve`,
      `GET /api/geek-content-creator/drafts/${SAMPLE_DRAFT.id}/comments`,
      `POST /api/geek-content-creator/drafts/${SAMPLE_DRAFT.id}/comments`,
      `PUT /api/geek-content-creator/drafts/${SAMPLE_DRAFT.id}/comments/c1`,
      "POST /api/publishing/review-links",
    ],
  );
});

test("RBAC UI helpers enforce exact role capability matrix", () => {
  assert.equal(canManageMembers("owner"), true);
  assert.equal(canManageMembers("admin"), true);
  assert.equal(canManageMembers("editor"), false);
  assert.equal(canManageMembers("reviewer"), false);
  assert.equal(canManageMembers("client_guest"), false);

  assert.equal(canManageBrandBrain("admin"), true);
  assert.equal(canManageBrandBrain("editor"), false);
  assert.equal(canProposeBrandFacts("editor"), true);
  assert.equal(canProposeBrandFacts("reviewer"), false);
  assert.equal(canApproveBrandFacts("reviewer"), true);
  assert.equal(canApproveBrandFacts("editor"), false);

  assert.equal(canSubmitForReview("editor"), true);
  assert.equal(canSubmitForReview("reviewer"), false);
  assert.equal(canApproveOrRequestChanges("reviewer"), true);
  assert.equal(canApproveOrRequestChanges("editor"), false);
  assert.equal(canApproveOrRequestChanges("client_guest"), true);
  assert.equal(canCreateReviewLinks("client_guest"), false);
  assert.equal(canReleasePosts("editor"), false);
  assert.equal(canReleasePosts("reviewer"), true);
});

test("DailyDraftDialog approval helpers and validation report parser handle all Sprint 3 states", () => {
  assert.equal(approveProblem("waiting", true, "owner"), null);
  assert.equal(approveProblem("in_review", true, "reviewer"), null);
  assert.match(approveProblem("in_review", true, "editor") ?? "", /cannot approve/i);
  assert.match(approveProblem("changes_requested", true, "owner") ?? "", /Changes were requested/i);
  assert.equal(REVIEW_TONE.in_review, "busy");
  assert.equal(REVIEW_TONE.changes_requested, "bad");

  const parsed = parseValidationReport(SAMPLE_DRAFT.validationReport);
  assert.ok(parsed);
  assert.equal(parsed.passed, true);
  assert.equal(parsed.contentHash, "sha256:abc123");
  assert.equal(parseValidationReport(null), null);
});

test("external client review route is noindex and accessible without sign-in redirect", () => {
  assert.ok(SIGNED_IN_AREAS.includes("/brand"));
  assert.ok(SIGNED_IN_AREAS.includes("/team"));
  assert.ok(!SIGNED_IN_AREAS.includes("/review" as never));
  assert.ok(NOT_FOR_CRAWLERS.includes("/review"));
  assert.ok(!proxyConfig.matcher.some((m) => m.startsWith("/review")));
  assert.ok(proxyConfig.matcher.includes("/brand/:path*"));
  assert.ok(proxyConfig.matcher.includes("/team/:path*"));
});
