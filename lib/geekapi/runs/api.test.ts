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

const PAGE = { id: "page-1", type: "pillar", name: "Month-end close for service businesses", writtenAt: "2026-11-20T00:00:00Z" };
const NO_ADDRESS =
  'The newest crawl of your site holds no one page that is "Close your books in five days", so the short pieces would have nothing to link to. Once the page is published and the site is crawled again, write the pieces again.';

test("a project's pages are read with each one's address, or why it has none", async () => {
  const pages = await runsApi(
    answering({
      pages: [
        { ...PAGE, address: "https://juniperledger.example/month-end-close", noAddress: null },
        { ...PAGE, id: "page-2", type: "blog", name: "Close your books in five days", address: null, noAddress: NO_ADDRESS },
      ],
    }),
  ).ragPages("project-1");
  assert.deepEqual(
    pages.map((page) => [page.id, page.address, page.noAddress]),
    [
      ["page-1", "https://juniperledger.example/month-end-close", null],
      ["page-2", null, NO_ADDRESS],
    ],
  );
});

test("a page answered without its address is refused with the field named, and one with neither or both is refused, never read as no link", async () => {
  await assert.rejects(runsApi(answering({ pages: [{ ...PAGE, noAddress: null }] })).ragPages("project-1"), refusedNaming("pages.0.address"));
  await assert.rejects(
    runsApi(answering({ pages: [{ ...PAGE, address: null, noAddress: null }] })).ragPages("project-1"),
    refusedNaming("pages.0"),
  );
  await assert.rejects(
    runsApi(answering({ pages: [{ ...PAGE, address: "https://juniperledger.example/month-end-close", noAddress: NO_ADDRESS }] })).ragPages("project-1"),
    refusedNaming("pages.0"),
  );
});

test("a failed address lookup is GeekAPI's refusal of the whole answer, with its own sentence and code", async () => {
  const refusing = async () =>
    new Response(JSON.stringify({ error: "Where the page is published could not be read just now (HttpRequestException). Nothing was changed.", code: "store_unavailable" }), {
      status: 503,
    });
  await assert.rejects(runsApi(refusing).ragPages("project-1"), (err: unknown) => {
    assert.ok(err instanceof ApiError);
    assert.equal(err.status, 503);
    assert.equal(err.code, "store_unavailable");
    assert.equal(err.message, "Where the page is published could not be read just now (HttpRequestException). Nothing was changed.");
    return true;
  });
});

test("the pages of a project's site are read from its newest crawl, and an answer without the crawl is refused", async () => {
  const listed = await runsApi(
    answering({
      runId: "crawl-1",
      crawledAt: "2026-12-08T08:40:00Z",
      pages: [{ pageId: "page-9", title: "Ad Spend Optimization", url: "https://geekatyourspot.com/use-cases/ad-spend-optimization", section: "use-cases" }],
    }),
  ).sitePages("project-1");
  assert.deepEqual([listed.runId, listed.crawledAt, listed.pages[0]!.title], ["crawl-1", "2026-12-08T08:40:00Z", "Ad Spend Optimization"]);
  await assert.rejects(runsApi(answering({ pages: [] })).sitePages("project-1"));
});

const DAILY_DRAFT = {
  ...DRAFT,
  id: "daily-1",
  runId: null,
  method: "daily_post",
  platform: "google_business",
  postType: "graphic",
  title: "Leads go cold after five",
  bodyText: "Most small businesses lose a lead after 5 pm.",
  mediaId: "media-9",
  linkUrl: null,
  reviewState: "waiting",
  reviewedAt: null,
  plannedFor: "2026-12-09",
  postKind: "problem",
};

test("a daily draft is read with its review state, day and kind, and a draft from a GeekAPI before them is read without", async () => {
  const [daily, earlier] = await runsApi(answering([DAILY_DRAFT, { ...DRAFT, linkUrl: null }])).drafts();
  assert.deepEqual([daily.reviewState, daily.reviewedAt, daily.plannedFor, daily.postKind, daily.runId], ["waiting", null, "2026-12-09", "problem", null]);
  assert.deepEqual([earlier.reviewState, earlier.plannedFor, earlier.postKind], [undefined, undefined, undefined]);
});

test("a daily draft whose day is not a date is refused with the field named, never placed on a guessed day", async () => {
  await assert.rejects(runsApi(answering([{ ...DAILY_DRAFT, plannedFor: "2026-12-09T00:00:00Z" }])).drafts(), refusedNaming("0.plannedFor"));
});

test("approving a draft is a POST with no body to its approve route, and answers the draft approved", async () => {
  const sent: { path: string; init: RequestInit | undefined }[] = [];
  const send = async (path: string, init?: RequestInit) => {
    sent.push({ path, init });
    return new Response(JSON.stringify({ ...DAILY_DRAFT, reviewState: "approved", reviewedAt: "2026-12-08T11:00:00Z" }), { status: 200 });
  };
  const approved = await runsApi(send).approveDraft("daily 1/x");
  assert.equal(sent.length, 1);
  assert.equal(sent[0].path, "/api/geek-content-creator/drafts/daily%201%2Fx/approve");
  assert.equal(sent[0].init?.method, "POST");
  assert.equal(sent[0].init?.body, undefined);
  assert.equal(sent[0].init?.headers, undefined);
  assert.deepEqual([approved.reviewState, approved.reviewedAt], ["approved", "2026-12-08T11:00:00Z"]);
});

test("an approval GeekAPI refuses is its own sentence and code", async () => {
  const sentence = "This draft is being rewritten, so it cannot be approved now.";
  const refusing = async () => new Response(JSON.stringify({ error: sentence, code: "conflict" }), { status: 409 });
  await assert.rejects(runsApi(refusing).approveDraft("daily-1"), (err: unknown) => {
    assert.ok(err instanceof ApiError);
    assert.deepEqual([err.status, err.code, err.message], [409, "conflict", sentence]);
    return true;
  });
});

test("approving days is a POST of the first and last day to the range route, and answers the drafts approved", async () => {
  const sent: { path: string; init: RequestInit | undefined }[] = [];
  const send = async (path: string, init?: RequestInit) => {
    sent.push({ path, init });
    return new Response(JSON.stringify([{ ...DAILY_DRAFT, reviewState: "approved", reviewedAt: "2026-12-09T11:00:00Z" }]), { status: 200 });
  };
  const approved = await runsApi(send).approveDays("2026-12-10", "2026-12-16");
  assert.equal(sent.length, 1);
  assert.equal(sent[0].path, "/api/geek-content-creator/drafts/approve-range");
  assert.equal(sent[0].init?.method, "POST");
  assert.deepEqual(JSON.parse(String(sent[0].init?.body)), { from: "2026-12-10", to: "2026-12-16" });
  assert.deepEqual(approved.map((draft) => draft.reviewState), ["approved"]);
});

test("a campaign draft is read with its campaign, variant, callout, tool, Use Case and slot", async () => {
  const [draft] = await runsApi(
    answering([
      {
        ...DAILY_DRAFT,
        method: "campaign_post",
        campaign: "test-week-1",
        variant: "B",
        callout: "STILL DOING PAYROLL BY HAND",
        tool: "Gusto",
        useCase: "AI Payroll Tax",
        plannedAt: "2026-12-10T17:30:00+00:00",
      },
    ]),
  ).drafts();
  assert.deepEqual(
    [draft.campaign, draft.variant, draft.callout, draft.tool, draft.useCase, draft.plannedAt],
    ["test-week-1", "B", "STILL DOING PAYROLL BY HAND", "Gusto", "AI Payroll Tax", "2026-12-10T17:30:00+00:00"],
  );
});

test("moving a draft is a POST of its new instant to its reschedule route, and answers the draft at its new time", async () => {
  const sent: { path: string; init: RequestInit | undefined }[] = [];
  const send = async (path: string, init?: RequestInit) => {
    sent.push({ path, init });
    return new Response(
      JSON.stringify({
        ...DAILY_DRAFT,
        method: "campaign_post",
        plannedFor: "2026-12-11",
        plannedAt: "2026-12-11T17:30:00+00:00",
        reviewState: "approved",
        publishState: "scheduled",
        publishAt: "2026-12-11T17:30:00+00:00",
        postId: "post-7",
      }),
      { status: 200 },
    );
  };
  const moved = await runsApi(send).rescheduleDraft("daily 1/x", "2026-12-11T17:30:00.000Z");
  assert.equal(sent.length, 1);
  assert.equal(sent[0].path, "/api/geek-content-creator/drafts/daily%201%2Fx/reschedule");
  assert.equal(sent[0].init?.method, "POST");
  assert.deepEqual(sent[0].init?.headers, { "Content-Type": "application/json" });
  assert.deepEqual(JSON.parse(String(sent[0].init?.body)), { plannedAt: "2026-12-11T17:30:00.000Z" });
  assert.deepEqual(
    [moved.plannedFor, moved.plannedAt, moved.publishState, moved.publishAt, moved.postId],
    ["2026-12-11", "2026-12-11T17:30:00+00:00", "scheduled", "2026-12-11T17:30:00+00:00", "post-7"],
  );
});

test("a move GeekAPI refuses is its own sentence and code, and an answer that is not a draft is refused with the field named", async () => {
  const sentence = "Its new time has already passed, so it was not moved.";
  const refusing = async () => new Response(JSON.stringify({ error: sentence, code: "invalid_request" }), { status: 400 });
  await assert.rejects(runsApi(refusing).rescheduleDraft("daily-1", "2026-12-01T14:00:00.000Z"), (err: unknown) => {
    assert.ok(err instanceof ApiError);
    assert.deepEqual([err.status, err.code, err.message], [400, "invalid_request", sentence]);
    return true;
  });
  await assert.rejects(
    runsApi(answering({ ...DAILY_DRAFT, plannedFor: "Friday" })).rescheduleDraft("daily-1", "2026-12-11T14:00:00.000Z"),
    refusedNaming("plannedFor"),
  );
});

test("a daily plan is read for the hour its drafts publish at and its time zone, and an hour that is not one is refused", async () => {
  const plan = { id: "plan-1", workspaceId: "ws-1", projectId: "project-1", partnerUrl: "https://gusto.com", enabled: true, hour: 7, timeZone: "America/New_York" };
  assert.deepEqual(await runsApi(answering([plan])).dailyPlans(), [{ hour: 7, timeZone: "America/New_York" }]);
  assert.deepEqual(await runsApi(answering([])).dailyPlans(), []);
  await assert.rejects(runsApi(answering([{ ...plan, hour: 24 }])).dailyPlans(), refusedNaming("0.hour"));
});

test("editing a draft's words is a POST of only the words given to its edit route, and answers the draft with its new picture", async () => {
  const sent: { path: string; init: RequestInit | undefined }[] = [];
  const send = async (path: string, init?: RequestInit) => {
    sent.push({ path, init });
    return new Response(
      JSON.stringify({ ...DAILY_DRAFT, method: "campaign_post", mediaId: "media-9-v2", headline: "Payroll taxes, done right", callout: "DONE RIGHT" }),
      { status: 200 },
    );
  };
  const edited = await runsApi(send).editDraftWords("daily 1/x", { headline: "Payroll taxes, done right", callout: "DONE RIGHT", bodyText: undefined });
  assert.equal(sent.length, 1);
  assert.equal(sent[0].path, "/api/geek-content-creator/drafts/daily%201%2Fx/edit");
  assert.equal(sent[0].init?.method, "POST");
  assert.deepEqual(sent[0].init?.headers, { "Content-Type": "application/json" });
  assert.deepEqual(JSON.parse(String(sent[0].init?.body)), { headline: "Payroll taxes, done right", callout: "DONE RIGHT" });
  assert.deepEqual([edited.mediaId, edited.headline, edited.callout], ["media-9-v2", "Payroll taxes, done right", "DONE RIGHT"]);

  await runsApi(send).editDraftWords("daily-1", { bodyText: "" });
  assert.deepEqual(JSON.parse(String(sent[1].init?.body)), { bodyText: "" });
});

test("an edit GeekAPI refuses is its own sentence and code", async () => {
  const sentence = "The headline has a dash character. Use a comma, a colon or a full stop; never an em or en dash.";
  for (const status of [400, 409, 502]) {
    const refusing = async () => new Response(JSON.stringify({ error: sentence, code: "invalid_request" }), { status });
    await assert.rejects(runsApi(refusing).editDraftWords("daily-1", { headline: "x" }), (err: unknown) => {
      assert.ok(err instanceof ApiError);
      assert.deepEqual([err.status, err.message], [status, sentence]);
      return true;
    });
  }
});

test("a draft's headline is read when GeekAPI sends it, and a draft without one, or with a null or empty one, is read all the same", async () => {
  const [sent, absent, empty] = await runsApi(
    answering([
      { ...DAILY_DRAFT, headline: "Leads go cold after five" },
      DAILY_DRAFT,
      { ...DAILY_DRAFT, method: "campaign_post", headline: null, callout: "" },
    ]),
  ).drafts();
  assert.equal(sent.headline, "Leads go cold after five");
  assert.equal("headline" in absent, false);
  assert.deepEqual([empty.headline, empty.callout], [null, ""]);
});

test("a draft accepts sourceVideoProjectId and awaitingYouTubeUrl when valid, and refuses invalid values with the field named", async () => {
  const [linked, cleared, omitted] = await runsApi(
    answering([
      { ...DRAFT, linkUrl: null, sourceVideoProjectId: "vp-1", awaitingYouTubeUrl: true },
      { ...DRAFT, linkUrl: "https://www.youtube.com/watch?v=dQw4w9WgXcQ", sourceVideoProjectId: null, awaitingYouTubeUrl: false },
      { ...DRAFT, linkUrl: null },
    ]),
  ).drafts();

  assert.deepEqual([linked.sourceVideoProjectId, linked.awaitingYouTubeUrl], ["vp-1", true]);
  assert.deepEqual([cleared.sourceVideoProjectId, cleared.awaitingYouTubeUrl], [null, false]);
  assert.equal("sourceVideoProjectId" in omitted, false);
  assert.equal("awaitingYouTubeUrl" in omitted, false);

  await assert.rejects(
    runsApi(answering([{ ...DRAFT, linkUrl: null, sourceVideoProjectId: "" }])).drafts(),
    refusedNaming("0.sourceVideoProjectId"),
  );
  await assert.rejects(
    runsApi(answering([{ ...DRAFT, linkUrl: null, awaitingYouTubeUrl: "yes" }])).drafts(),
    refusedNaming("0.awaitingYouTubeUrl"),
  );
});
