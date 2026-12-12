import assert from "node:assert/strict";
import { test } from "node:test";
import { ApiError } from "@/lib/api-error";
import { videoApi } from "@/lib/geekapi/video/api";
import type { VideoStoryboard } from "@/lib/geekapi/video/types";

const WS_ID = "11111111-1111-4111-8111-111111111111";
const PROJECT_ID = "22222222-2222-4222-8222-222222222222";
const STORYBOARD_ID = "33333333-3333-4333-8333-333333333333";
const JOB_ID = "44444444-4444-4444-8444-444444444444";
const SHORT_ID = "55555555-5555-4555-8555-555555555555";
const MEDIA_ID = "66666666-6666-4666-8666-666666666666";
const DRAFT_ID = "77777777-7777-4777-8777-777777777777";
const RAG_PROJECT_ID = "88888888-8888-4888-8888-888888888888";
const RUN_ID = "99999999-9999-4999-8999-999999999999";
const SITE_PAGE_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const RULE_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

const BRAND = {
  workspaceId: WS_ID,
  slug: "acme-studio",
  customDomain: null,
  appName: "Acme Video Studio",
  logoMediaId: MEDIA_ID,
  faviconMediaId: null,
  watermarkMediaId: null,
  themeTokens: {
    canvasColor: "#101820",
    accentColor: "#f2aa4c",
    accentHoverColor: null,
    headingFont: "Sora",
    bodyFont: "Inter",
    footerText: "Acme",
  },
  defaultVoiceId: "am_mark",
  defaultFps: 24,
  defaultResolution: "1920x1080",
  brandAssets: {
    mascot_idle: MEDIA_ID,
  },
  updatedAt: "2026-12-12T10:00:00Z",
};

const TOOLS_PAGES = {
  pathPrefix: "/tools/",
  totalCount: 1,
  pages: [
    {
      ragProjectId: RAG_PROJECT_ID,
      runId: RUN_ID,
      sitePageId: SITE_PAGE_ID,
      url: "https://example.com/tools/invoice-scanner",
      title: "Invoice Scanner",
      section: "tools",
      crawledAt: "2026-12-12T08:00:00Z",
    },
  ],
};

const PROJECT = {
  id: PROJECT_ID,
  workspaceId: WS_ID,
  sourceType: "site_page",
  ragProjectId: RAG_PROJECT_ID,
  sourcePageId: SITE_PAGE_ID,
  sourceUrl: "https://example.com/tools/invoice-scanner",
  sourceTitle: "Invoice Scanner",
  contentAngle: "tool_overview",
  status: "storyboard_ready",
  version: 2,
  longFormMediaId: null,
  thumbnailMediaId: null,
  durationMs: null,
  localProjectPath: null,
  youTubeDraftId: null,
  youTubePostId: null,
  youTubeUrl: null,
  createdByUserId: null,
  createdAt: "2026-12-12T09:00:00Z",
  updatedAt: "2026-12-12T09:30:00Z",
};

const STORYBOARD: VideoStoryboard = {
  id: STORYBOARD_ID,
  workspaceId: WS_ID,
  videoProjectId: PROJECT_ID,
  title: "How Invoice Scanner saves hours each week",
  description: "A walkthrough of automated invoice capture for small businesses.",
  tags: ["invoices", "automation"],
  voiceId: "am_mark",
  canvasColor: "#101820",
  aspectRatio: "16:9",
  fps: 24,
  scenes: [
    {
      sceneId: "scene-1",
      chapterTitle: "Hook",
      narrationText: "Stop typing invoices by hand.",
      visualPreset: "logo_intro",
      layers: [{ kind: "brand_asset", assetSlot: "mascot_idle", mediaId: MEDIA_ID, text: null, props: null }],
      titleOverlay: "Invoice Scanner",
      generatedVisualMediaId: null,
      shortCandidate: true,
      shortHookHint: "Stop typing invoices by hand.",
      estimatedDurationMs: 5000,
    },
  ],
  guardrailReport: {
    passed: true,
    errorCount: 0,
    warningCount: 1,
    issues: [
      {
        field: "scenes[0].narrationText",
        severity: "warning",
        code: "style_note",
        message: "Consider shortening the opening sentence.",
        ruleId: RULE_ID,
        suggestion: "Keep it under ten words.",
      },
    ],
  },
  version: 2,
  updatedAt: "2026-12-12T09:30:00Z",
};

const RENDER_JOB = {
  id: JOB_ID,
  workspaceId: WS_ID,
  videoProjectId: PROJECT_ID,
  videoShortId: null,
  jobType: "long_form",
  renderSpec: {
    jobId: JOB_ID,
    workspaceId: WS_ID,
    videoProjectId: PROJECT_ID,
    videoShortId: null,
    jobType: "long_form",
    voiceId: "am_mark",
    canvasColor: "#101820",
    aspectRatio: "16:9",
    fps: 24,
    resolution: "1920x1080",
    scenePadMs: 300,
    scenes: STORYBOARD.scenes,
    brandAssets: { mascot_idle: MEDIA_ID },
    captionStyle: null,
    ctaText: null,
    hookText: null,
    localProjectPath: null,
    sourceMediaId: null,
    startMs: null,
    endMs: null,
    cropMode: null,
    appName: "Acme Video Studio",
    logoMediaId: MEDIA_ID,
    watermarkMediaId: null,
  },
  status: "queued",
  progressPct: 0,
  workerId: null,
  leaseExpiresAt: null,
  localProjectPath: null,
  outputMediaId: null,
  thumbnailMediaId: null,
  errorMessage: null,
  createdAt: "2026-12-12T09:35:00Z",
  updatedAt: "2026-12-12T09:35:00Z",
  completedAt: null,
};

const SHORT = {
  id: SHORT_ID,
  workspaceId: WS_ID,
  videoProjectId: PROJECT_ID,
  title: "Invoice Scanner in 30 Seconds",
  hookText: "Stop typing invoices by hand.",
  sourceMode: "native_scenes",
  sceneIds: ["scene-1"],
  startMs: null,
  endMs: null,
  cropMode: "native_vertical",
  captionStyle: "word_highlight",
  ctaText: "Watch the full walkthrough.",
  localProjectPath: null,
  outputMediaId: null,
  thumbnailMediaId: null,
  status: "planned",
  createdAt: "2026-12-12T09:40:00Z",
  updatedAt: "2026-12-12T09:40:00Z",
};

const VIDEO_DRAFT = {
  id: DRAFT_ID,
  workspaceId: WS_ID,
  runId: null,
  method: "geek_video",
  platform: "youtube",
  postType: "video",
  title: "How Invoice Scanner saves hours each week",
  bodyText: "A walkthrough of automated invoice capture for small businesses.",
  mediaId: MEDIA_ID,
  carouselSlides: null,
  hashtags: ["invoices"],
  createdAt: "2026-12-12T09:50:00Z",
  updatedAt: "2026-12-12T09:50:00Z",
  linkUrl: null,
  sourceVideoProjectId: PROJECT_ID,
  awaitingYouTubeUrl: false,
};

const LIVE_TICKET = {
  ticket: "opaque-single-use-ticket",
  hubPath: "/hubs/video-realtime",
  expiresInSeconds: 60,
};

function recorder(body: unknown, status = 200) {
  const calls: { path: string; init: RequestInit | undefined }[] = [];
  const send = async (path: string, init?: RequestInit) => {
    calls.push({ path, init });
    return new Response(JSON.stringify(body), { status });
  };
  return { api: videoApi(send), calls };
}

const refusedNaming = (field: string) => (err: unknown) => {
  assert.ok(err instanceof ApiError);
  assert.match(err.message, new RegExp(`is not what this app reads \\(.*${field.replace(/\./g, "\\.")}: `));
  return true;
};

test("videoBrand and updateVideoBrand parse strict TenantBrand payloads and send PUT JSON", async () => {
  const get = recorder(BRAND);
  assert.deepEqual(await get.api.videoBrand(), BRAND);
  assert.equal(get.calls[0]?.path, "/api/geek-video/brand");

  const put = recorder(BRAND);
  const updated = await put.api.updateVideoBrand({
    slug: "acme-studio",
    appName: "Acme Video Studio",
    defaultVoiceId: "am_mark",
    defaultFps: 24,
    defaultResolution: "1920x1080",
    themeTokens: { canvasColor: "#101820", accentColor: "#f2aa4c" },
    brandAssets: { mascot_idle: MEDIA_ID },
  });
  assert.equal(updated.slug, "acme-studio");
  assert.equal(put.calls[0]?.path, "/api/geek-video/brand");
  assert.equal(put.calls[0]?.init?.method, "PUT");
  assert.deepEqual(put.calls[0]?.init?.headers, { "Content-Type": "application/json" });

  await assert.rejects(recorder({ ...BRAND, defaultFps: 0 }).api.videoBrand(), refusedNaming("defaultFps"));
});

test("videoToolsPages forwards optional query filters and validates response shape", async () => {
  const def = recorder(TOOLS_PAGES);
  assert.deepEqual(await def.api.videoToolsPages(), TOOLS_PAGES);
  assert.equal(def.calls[0]?.path, "/api/geek-video/tools-pages");

  const filtered = recorder(TOOLS_PAGES);
  await filtered.api.videoToolsPages({ pathPrefix: "/tools/", ragProjectId: RAG_PROJECT_ID, search: "invoice" });
  assert.equal(
    filtered.calls[0]?.path,
    `/api/geek-video/tools-pages?pathPrefix=%2Ftools%2F&ragProjectId=${RAG_PROJECT_ID}&search=invoice`,
  );

  await assert.rejects(recorder({ ...TOOLS_PAGES, totalCount: -1 }).api.videoToolsPages(), refusedNaming("totalCount"));
});

test("project CRUD methods call exact GeekAPI routes and enforce strict schemas", async () => {
  const list = recorder([PROJECT]);
  assert.equal((await list.api.videoProjects("storyboard_ready")).length, 1);
  assert.equal(list.calls[0]?.path, "/api/geek-video/projects?status=storyboard_ready");

  const create = recorder(PROJECT, 201);
  const created = await create.api.createVideoProject({
    sourceType: "site_page",
    sourceTitle: "Invoice Scanner",
    contentAngle: "tool_overview",
    ragProjectId: RAG_PROJECT_ID,
    sourcePageId: SITE_PAGE_ID,
    sourceUrl: "https://example.com/tools/invoice-scanner",
  });
  assert.equal(created.id, PROJECT_ID);
  assert.equal(create.calls[0]?.path, "/api/geek-video/projects");
  assert.equal(create.calls[0]?.init?.method, "POST");

  const get = recorder(PROJECT);
  assert.equal((await get.api.videoProject(PROJECT_ID)).version, 2);
  assert.equal(get.calls[0]?.path, `/api/geek-video/projects/${PROJECT_ID}`);

  const patch = recorder({ ...PROJECT, version: 3 });
  assert.equal((await patch.api.updateVideoProject(PROJECT_ID, { expectedVersion: 2, sourceTitle: "Updated" })).version, 3);
  assert.equal(patch.calls[0]?.init?.method, "PATCH");

  const del = recorder(true);
  assert.equal(await del.api.deleteVideoProject(PROJECT_ID), true);
  assert.equal(del.calls[0]?.init?.method, "DELETE");

  await assert.rejects(recorder({ ...PROJECT, status: "unknown_status" }).api.videoProject(PROJECT_ID), refusedNaming("status"));
});

test("storyboard get, save, and generate parse scenes and guardrailReport and preserve 409 conflicts", async () => {
  const get = recorder(STORYBOARD);
  const sb = await get.api.videoStoryboard(PROJECT_ID);
  assert.equal(sb.guardrailReport.warningCount, 1);
  assert.equal(get.calls[0]?.path, `/api/geek-video/projects/${PROJECT_ID}/storyboard`);

  const save = recorder({ ...STORYBOARD, version: 3 });
  const saved = await save.api.saveVideoStoryboard(PROJECT_ID, {
    expectedVersion: 2,
    title: STORYBOARD.title,
    description: STORYBOARD.description,
    scenes: STORYBOARD.scenes,
  });
  assert.equal(saved.version, 3);
  assert.equal(save.calls[0]?.init?.method, "PATCH");
  assert.equal(JSON.parse(String(save.calls[0]?.init?.body)).expectedVersion, 2);

  const gen = recorder(STORYBOARD);
  await gen.api.generateVideoStoryboard(PROJECT_ID);
  assert.equal(gen.calls[0]?.path, `/api/geek-video/projects/${PROJECT_ID}/storyboard/generate`);
  assert.equal(gen.calls[0]?.init?.method, "POST");
  assert.equal(gen.calls[0]?.init?.body, "{}");

  const conflict = recorder({ error: "Storyboard changed since version 2.", code: "conflict" }, 409);
  await assert.rejects(
    conflict.api.saveVideoStoryboard(PROJECT_ID, { expectedVersion: 2, title: "T", description: "D" }),
    (err: unknown) => {
      assert.ok(err instanceof ApiError);
      assert.equal(err.status, 409);
      assert.equal(err.code, "conflict");
      return true;
    },
  );

  await assert.rejects(
    recorder({ ...STORYBOARD, guardrailReport: { passed: true } }).api.videoStoryboard(PROJECT_ID),
    refusedNaming("guardrailReport.errorCount"),
  );
});

test("render, re-export, job listing, job lookup, and cancel always send JSON {} when body options are omitted", async () => {
  const render = recorder(RENDER_JOB, 201);
  const job = await render.api.renderLongFormVideo(PROJECT_ID);
  assert.equal(job.id, JOB_ID);
  assert.equal(render.calls[0]?.path, `/api/geek-video/projects/${PROJECT_ID}/render`);
  assert.equal(render.calls[0]?.init?.method, "POST");
  assert.equal(render.calls[0]?.init?.body, "{}");
  assert.deepEqual(render.calls[0]?.init?.headers, { "Content-Type": "application/json" });

  const renderWithPad = recorder(RENDER_JOB, 201);
  await renderWithPad.api.renderLongFormVideo(PROJECT_ID, { scenePadMs: 450 });
  assert.deepEqual(JSON.parse(String(renderWithPad.calls[0]?.init?.body)), { scenePadMs: 450 });

  const reExport = recorder({ ...RENDER_JOB, jobType: "re_export" }, 201);
  assert.equal((await reExport.api.reExportVideoProject(PROJECT_ID)).jobType, "re_export");
  assert.equal(reExport.calls[0]?.path, `/api/geek-video/projects/${PROJECT_ID}/re-export`);
  assert.equal(reExport.calls[0]?.init?.body, "{}");

  const jobs = recorder([RENDER_JOB]);
  assert.equal((await jobs.api.videoProjectJobs(PROJECT_ID)).length, 1);
  assert.equal(jobs.calls[0]?.path, `/api/geek-video/projects/${PROJECT_ID}/jobs`);

  const oneJob = recorder(RENDER_JOB);
  assert.equal((await oneJob.api.videoRenderJob(JOB_ID)).status, "queued");
  assert.equal(oneJob.calls[0]?.path, `/api/geek-video/jobs/${JOB_ID}`);

  const cancel = recorder({ ...RENDER_JOB, status: "cancelled" });
  assert.equal((await cancel.api.cancelVideoRenderJob(JOB_ID)).status, "cancelled");
  assert.equal(cancel.calls[0]?.path, `/api/geek-video/jobs/${JOB_ID}/cancel`);
  assert.equal(cancel.calls[0]?.init?.body, "{}");

  await assert.rejects(recorder({ ...RENDER_JOB, progressPct: 101 }).api.videoRenderJob(JOB_ID), refusedNaming("progressPct"));
});

test("shorts planning, CRUD, render, YouTube draft, short drafts, and live ticket follow strict contracts", async () => {
  const listShorts = recorder([SHORT]);
  assert.equal((await listShorts.api.videoShorts(PROJECT_ID)).length, 1);
  assert.equal(listShorts.calls[0]?.path, `/api/geek-video/projects/${PROJECT_ID}/shorts`);

  const plan = recorder({ projectId: PROJECT_ID, aspectRatio: "9:16", scenePadMs: 300, shorts: [SHORT] });
  const planned = await plan.api.planVideoShorts(PROJECT_ID);
  assert.equal(planned.shorts.length, 1);
  assert.equal(plan.calls[0]?.path, `/api/geek-video/projects/${PROJECT_ID}/shorts/plan`);
  assert.equal(plan.calls[0]?.init?.body, "{}");
  assert.deepEqual(plan.calls[0]?.init?.headers, { "Content-Type": "application/json" });

  const updateShort = recorder({ ...SHORT, title: "Updated Short" });
  assert.equal((await updateShort.api.updateVideoShort(PROJECT_ID, SHORT_ID, { title: "Updated Short" })).title, "Updated Short");
  assert.equal(updateShort.calls[0]?.init?.method, "PATCH");

  const deleteShort = recorder(true);
  assert.equal(await deleteShort.api.deleteVideoShort(PROJECT_ID, SHORT_ID), true);
  assert.equal(deleteShort.calls[0]?.init?.method, "DELETE");

  const renderShort = recorder({ ...RENDER_JOB, videoShortId: SHORT_ID, jobType: "short_repurpose" }, 201);
  assert.equal((await renderShort.api.renderVideoShort(PROJECT_ID, SHORT_ID)).videoShortId, SHORT_ID);
  assert.equal(renderShort.calls[0]?.path, `/api/geek-video/projects/${PROJECT_ID}/shorts/${SHORT_ID}/render`);
  assert.equal(renderShort.calls[0]?.init?.body, "{}");

  const yt = recorder(VIDEO_DRAFT, 201);
  const ytDraft = await yt.api.createYouTubeDraft(PROJECT_ID, {
    privacy: "unlisted",
    madeForKids: false,
    alteredContent: false,
  });
  assert.equal(ytDraft.id, DRAFT_ID);
  assert.equal(yt.calls[0]?.path, `/api/geek-video/projects/${PROJECT_ID}/youtube-draft`);
  assert.equal(yt.calls[0]?.init?.method, "POST");

  const shortDrafts = recorder([{ ...VIDEO_DRAFT, platform: "linkedin", awaitingYouTubeUrl: true }]);
  const createdDrafts = await shortDrafts.api.createShortDrafts(PROJECT_ID, SHORT_ID);
  assert.equal(createdDrafts[0]?.awaitingYouTubeUrl, true);
  assert.equal(shortDrafts.calls[0]?.path, `/api/geek-video/projects/${PROJECT_ID}/shorts/${SHORT_ID}/drafts`);
  assert.equal(shortDrafts.calls[0]?.init?.body, "{}");
  assert.deepEqual(shortDrafts.calls[0]?.init?.headers, { "Content-Type": "application/json" });

  const ticket = recorder(LIVE_TICKET);
  assert.deepEqual(await ticket.api.videoLiveTicket(), LIVE_TICKET);
  assert.equal(ticket.calls[0]?.path, "/api/geek-video/live/ticket");
  assert.equal(ticket.calls[0]?.init?.method, "POST");
  assert.equal(ticket.calls[0]?.init?.body, "{}");

  await assert.rejects(recorder({ ticket: "" }).api.videoLiveTicket(), refusedNaming("ticket"));
});

test("videoMediaUrl fetches signed media address from /api/geek-video/media/{mediaId}/url and validates shape", async () => {
  const payload = {
    mediaId: MEDIA_ID,
    url: "https://geek-media.geekatyourspot.com/m/aaa.bbb.ccc",
    expiresAt: "2026-12-12T19:50:00Z",
  };
  const ok = recorder(payload);
  const result = await ok.api.videoMediaUrl(MEDIA_ID);
  assert.deepEqual(result, payload);
  assert.equal(ok.calls[0]?.path, `/api/geek-video/media/${MEDIA_ID}/url`);

  await assert.rejects(
    recorder({ ...payload, expiresAt: "not-a-date" }).api.videoMediaUrl(MEDIA_ID),
    refusedNaming("expiresAt"),
  );
});

test("generateSceneVisual and generateThumbnail call exact GeekAPI routes, encode sceneId, and validate schemas", async () => {
  const sceneVisualPayload = {
    projectId: PROJECT_ID,
    sceneId: "scene/1 hero",
    mediaId: MEDIA_ID,
    contentType: "image/png",
    provider: "openai",
    storyboardVersion: 3,
    updatedAt: "2026-12-12T10:15:00Z",
  };
  const sceneCall = recorder(sceneVisualPayload);
  const visual = await sceneCall.api.generateSceneVisual(PROJECT_ID, "scene/1 hero", {
    prompt: "Mascot demonstrating automated invoice tracking.",
    overlayTitle: "Invoice Scanner",
    overlaySubtitle: "Built for small businesses",
    useMascotReference: true,
  });
  assert.deepEqual(visual, sceneVisualPayload);
  assert.equal(
    sceneCall.calls[0]?.path,
    `/api/geek-video/projects/${PROJECT_ID}/scenes/scene%2F1%20hero/generate-visual`,
  );
  assert.equal(sceneCall.calls[0]?.init?.method, "POST");
  assert.deepEqual(sceneCall.calls[0]?.init?.headers, { "Content-Type": "application/json" });
  assert.deepEqual(JSON.parse(String(sceneCall.calls[0]?.init?.body)), {
    prompt: "Mascot demonstrating automated invoice tracking.",
    overlayTitle: "Invoice Scanner",
    overlaySubtitle: "Built for small businesses",
    useMascotReference: true,
  });

  const defaultSceneCall = recorder({ ...sceneVisualPayload, sceneId: "scene-1" });
  await defaultSceneCall.api.generateSceneVisual(PROJECT_ID, "scene-1");
  assert.equal(defaultSceneCall.calls[0]?.init?.body, "{}");

  await assert.rejects(
    recorder({ ...sceneVisualPayload, storyboardVersion: -1 }).api.generateSceneVisual(PROJECT_ID, "scene-1"),
    refusedNaming("storyboardVersion"),
  );

  const notConfigured = recorder(
    { error: "No image provider is configured.", code: "not_configured" },
    503,
  );
  await assert.rejects(
    notConfigured.api.generateSceneVisual(PROJECT_ID, "scene-1"),
    (err: unknown) => {
      assert.ok(err instanceof ApiError);
      assert.equal(err.status, 503);
      assert.equal(err.code, "not_configured");
      return true;
    },
  );

  const thumbnailPayload = {
    projectId: PROJECT_ID,
    thumbnailMediaId: MEDIA_ID,
    contentType: "image/png",
    provider: "google-imagen",
    projectVersion: 3,
    updatedAt: "2026-12-12T10:20:00Z",
  };
  const thumbCall = recorder(thumbnailPayload);
  const thumb = await thumbCall.api.generateThumbnail(PROJECT_ID, {
    overlayTitle: "Invoice Scanner Guide",
    overlaySubtitle: "Save hours each week",
    useMascotReference: true,
  });
  assert.deepEqual(thumb, thumbnailPayload);
  assert.equal(thumbCall.calls[0]?.path, `/api/geek-video/projects/${PROJECT_ID}/thumbnail/generate`);
  assert.equal(thumbCall.calls[0]?.init?.method, "POST");
  assert.deepEqual(JSON.parse(String(thumbCall.calls[0]?.init?.body)), {
    overlayTitle: "Invoice Scanner Guide",
    overlaySubtitle: "Save hours each week",
    useMascotReference: true,
  });

  const defaultThumbCall = recorder(thumbnailPayload);
  await defaultThumbCall.api.generateThumbnail(PROJECT_ID);
  assert.equal(defaultThumbCall.calls[0]?.init?.body, "{}");

  await assert.rejects(
    recorder({ ...thumbnailPayload, thumbnailMediaId: "" }).api.generateThumbnail(PROJECT_ID),
    refusedNaming("thumbnailMediaId"),
  );
});
