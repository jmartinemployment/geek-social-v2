import "@/test/set-env";
import "@/test/dom";
import assert from "node:assert/strict";
import { after, afterEach, before, test } from "node:test";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { LiveContext, type LiveEventName } from "@/components/LiveProvider";
import { ToastProvider } from "@/components/Toaster";
import { VideoStudioClient } from "@/components/videos/VideoStudioClient";
import type {
  CreateYouTubeDraftInput,
  GenerateSceneVisualInput,
  GenerateThumbnailInput,
  RenderJob,
  UpsertVideoStoryboardInput,
  VideoProject,
  VideoShort,
  VideoStoryboard,
} from "@/lib/geekapi/video/types";
import type {
  GenerateSceneVisualResult,
  GenerateThumbnailResult,
} from "@/components/videos/StoryboardEditor";
import type { CreateYouTubeDraftActionResult } from "@/components/videos/YouTubeDraftModal";

const originalFormData = globalThis.FormData;

before(() => {
  globalThis.FormData = window.FormData as unknown as typeof FormData;
});

after(() => {
  globalThis.FormData = originalFormData;
});

afterEach(cleanup);

const PROJECT_ID = "22222222-2222-4222-8222-222222222222";
const WORKSPACE_ID = "11111111-1111-4111-8111-111111111111";
const SHORT_A_ID = "aaaaaaa1-aaaa-4aaa-8aaa-aaaaaaaaaaa1";
const SHORT_B_ID = "bbbbbbb2-bbbb-4bbb-8bbb-bbbbbbbbbbb2";

function makeProject(change: Partial<VideoProject> = {}): VideoProject {
  return {
    id: PROJECT_ID,
    workspaceId: WORKSPACE_ID,
    sourceType: "site_page",
    ragProjectId: "99999999-9999-4999-8999-999999999999",
    sourcePageId: "page-1",
    sourceUrl: "https://example.com/tools/invoice-estimator",
    sourceTitle: "Invoice Estimator Walkthrough",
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
    createdByUserId: "user-1",
    createdAt: "2026-12-10T10:00:00Z",
    updatedAt: "2026-12-10T11:00:00Z",
    ...change,
  };
}

function makeStoryboard(change: Partial<VideoStoryboard> = {}): VideoStoryboard {
  return {
    id: "33333333-3333-4333-8333-333333333333",
    workspaceId: WORKSPACE_ID,
    videoProjectId: PROJECT_ID,
    title: "Version Two Storyboard",
    description: "Storyboard walkthrough description.",
    tags: ["invoices"],
    voiceId: "am_mark",
    canvasColor: "#14213D",
    aspectRatio: "16:9",
    fps: 24,
    scenes: [
      {
        sceneId: "scene-1",
        chapterTitle: "Opening",
        narrationText: "Welcome to the walkthrough.",
        visualPreset: "logo_intro",
        layers: [],
        titleOverlay: "Walkthrough",
        generatedVisualMediaId: null,
        shortCandidate: true,
        shortHookHint: "Start fast",
        estimatedDurationMs: 5000,
      },
    ],
    guardrailReport: {
      passed: true,
      errorCount: 0,
      warningCount: 0,
      issues: [],
    },
    version: 2,
    updatedAt: "2026-12-10T11:00:00Z",
    ...change,
  };
}

function makeShort(change: Partial<VideoShort> = {}): VideoShort {
  return {
    id: SHORT_A_ID,
    workspaceId: WORKSPACE_ID,
    videoProjectId: PROJECT_ID,
    title: "Quick Estimator Clip",
    hookText: "Estimate jobs in seconds",
    sourceMode: "native_scenes",
    sceneIds: ["scene-1"],
    startMs: null,
    endMs: null,
    cropMode: "native_vertical",
    captionStyle: "word_highlight",
    ctaText: "Try it today",
    localProjectPath: null,
    outputMediaId: null,
    thumbnailMediaId: null,
    status: "planned",
    createdAt: "2026-12-10T11:10:00Z",
    updatedAt: "2026-12-10T11:15:00Z",
    ...change,
  };
}

function renderStudio(options: {
  initialProject?: VideoProject;
  initialStoryboard?: VideoStoryboard | null;
  initialJobs?: RenderJob[];
  initialShorts?: VideoShort[];
  storyboardLoadError?: string | null;
  shortsLoadError?: string | null;
  onSaveStoryboard?: (
    projectId: string,
    payload: UpsertVideoStoryboardInput,
  ) => Promise<{ ok: true; storyboard: VideoStoryboard }>;
  onGenerateSceneVisual?: (
    projectId: string,
    sceneId: string,
    input?: GenerateSceneVisualInput,
  ) => Promise<GenerateSceneVisualResult>;
  onGenerateThumbnail?: (
    projectId: string,
    input?: GenerateThumbnailInput,
  ) => Promise<GenerateThumbnailResult>;
  onCreateYouTubeDraft?: (
    projectId: string,
    input: CreateYouTubeDraftInput,
  ) => Promise<CreateYouTubeDraftActionResult>;
} = {}) {
  let refreshCount = 0;
  const listeners = new Map<LiveEventName, Set<(body: unknown) => void>>();

  const router = {
    push: () => {},
    replace: () => {},
    refresh: () => {
      refreshCount += 1;
    },
    prefetch: () => {},
    back: () => {},
    forward: () => {},
  } as never;

  const live = {
    state: { kind: "live" as const },
    subscribe: (name: LiveEventName, listener: (body: unknown) => void) => {
      let set = listeners.get(name);
      if (!set) {
        set = new Set();
        listeners.set(name, set);
      }
      set.add(listener);
      return () => {
        listeners.get(name)?.delete(listener);
      };
    },
    reconnect: () => {},
  };

  const buildTree = (currentOptions: typeof options) => (
    <AppRouterContext.Provider value={router}>
      <LiveContext.Provider value={live}>
        <ToastProvider>
          <VideoStudioClient
            initialProject={currentOptions.initialProject ?? makeProject()}
            initialStoryboard={
              currentOptions.initialStoryboard === undefined
                ? makeStoryboard()
                : currentOptions.initialStoryboard
            }
            initialJobs={currentOptions.initialJobs ?? []}
            initialShorts={currentOptions.initialShorts ?? []}
            brand={null}
            workspaceMedia={[]}
            role="owner"
            demo={false}
            storyboardLoadError={currentOptions.storyboardLoadError ?? null}
            jobsLoadError={null}
            shortsLoadError={currentOptions.shortsLoadError ?? null}
            onGenerateStoryboard={async () => ({ ok: true, storyboard: makeStoryboard({ version: 1 }) })}
            onSaveStoryboard={
              currentOptions.onSaveStoryboard ??
              (async (_projectId, payload) => ({
                ok: true,
                storyboard: makeStoryboard({
                  title: payload.title,
                  description: payload.description,
                  tags: payload.tags ?? [],
                  scenes: payload.scenes ?? [],
                  version: payload.expectedVersion + 1,
                }),
              }))
            }
            onReloadStoryboard={async () => ({ ok: true, storyboard: makeStoryboard({ version: 4 }) })}
            onGenerateSceneVisual={currentOptions.onGenerateSceneVisual}
            onGenerateThumbnail={currentOptions.onGenerateThumbnail}
            onRenderLongForm={async () => ({ ok: false, error: "not mocked" })}
            onReExport={async () => ({ ok: false, error: "not mocked" })}
            onCancelJob={async () => ({ ok: false, error: "not mocked" })}
            onCreateYouTubeDraft={
              currentOptions.onCreateYouTubeDraft ??
              (async () => ({ ok: false, error: "not mocked" }))
            }
            onPlanShorts={async () => ({ ok: false, error: "not mocked" })}
            onUpdateShort={async () => ({ ok: false, conflict: false, error: "not mocked" })}
            onDeleteShort={async () => ({ ok: false, error: "not mocked" })}
            onRenderShort={async () => ({ ok: false, error: "not mocked" })}
            onCreateShortDrafts={async () => ({ ok: false, error: "not mocked" })}
          />
        </ToastProvider>
      </LiveContext.Provider>
    </AppRouterContext.Provider>
  );

  const view = render(buildTree(options));

  const emit = (name: LiveEventName, body: unknown) => {
    const set = listeners.get(name);
    if (!set) return;
    for (const listener of [...set]) {
      listener(body);
    }
  };

  return {
    ...view,
    emit,
    getRefreshCount: () => refreshCount,
    rerenderWith: (nextOptions: typeof options) =>
      view.rerender(buildTree({ ...options, ...nextOptions })),
  };
}

test("VideoStudioClient ignores stale storyboard downgrades and preserves loaded storyboard during transient load errors", async () => {
  const blockedV2 = makeStoryboard({
    title: "Blocked Version Two",
    version: 2,
    guardrailReport: {
      passed: false,
      errorCount: 1,
      warningCount: 0,
      issues: [
        {
          field: "title",
          severity: "blocker",
          code: "BANNED",
          message: "Blocker error in v2.",
          ruleId: null,
          suggestion: null,
        },
      ],
    },
  });

  const cleanV3 = makeStoryboard({
    title: "Clean Version Three",
    version: 3,
    guardrailReport: {
      passed: true,
      errorCount: 0,
      warningCount: 0,
      issues: [],
    },
  });

  const { rerenderWith } = renderStudio({
    initialStoryboard: blockedV2,
    onSaveStoryboard: async () => ({ ok: true, storyboard: cleanV3 }),
  });

  // Render button starts disabled because v2 has a blocker error.
  const renderButton = screen.getByRole("button", { name: "Render long-form video" }) as HTMLButtonElement;
  assert.equal(renderButton.disabled, true);

  // Save locally -> advances VideoStudioClient storyboard state to clean v3, unlocking render.
  fireEvent.change(screen.getByLabelText("YouTube title"), {
    target: { value: "Clean Version Three" },
  });
  await act(async () => {
    fireEvent.click(screen.getAllByRole("button", { name: "Save storyboard" })[0]);
  });

  assert.equal(renderButton.disabled, false);
  screen.getByText("v3");

  // 1) Out-of-order refresh carrying stale v2 must NOT downgrade studio storyboard or re-block render.
  rerenderWith({
    initialStoryboard: makeStoryboard({
      ...blockedV2,
      title: "Stale V2 Snapshot",
    }),
  });

  assert.equal(renderButton.disabled, false);
  screen.getByText("v3");
  assert.equal((screen.getByLabelText("YouTube title") as HTMLInputElement).value, "Clean Version Three");

  // 2) Transient background refresh returning null + storyboardLoadError must preserve loaded v3 storyboard.
  rerenderWith({
    initialStoryboard: null,
    storyboardLoadError: "Transient API 503 during background refresh.",
  });

  assert.equal(renderButton.disabled, false);
  screen.getByText("v3");
  assert.equal(
    (screen.getByLabelText("YouTube title") as HTMLInputElement).matches(":disabled"),
    false,
  );
  assert.equal(
    screen.queryByText("Transient API 503 during background refresh."),
    null,
  );
});

test("VideoStudioClient switches between Long-Form Studio and Shorts tabs while preserving unsaved edits and showing status badges", () => {
  const shortRendered = makeShort({
    id: SHORT_A_ID,
    title: "Rendered Clip",
    status: "rendered",
    outputMediaId: "55555555-5555-4555-8555-555555555555",
  });
  const shortStale = makeShort({
    id: SHORT_B_ID,
    title: "Stale Clip",
    status: "source_changed",
    outputMediaId: "66666666-6666-4666-8666-666666666666",
  });

  const { rerenderWith } = renderStudio({
    initialShorts: [shortRendered, shortStale],
  });

  const tablist = screen.getByRole("tablist", { name: "Video studio workspace sections" });
  const longFormTab = within(tablist).getByRole("tab", { name: "Long-Form Studio" });
  const shortsTab = within(tablist).getByRole("tab", { name: "Shorts (2)" });

  // Defaults to Long-Form Studio and displays rendered + source_changed badges.
  assert.equal(longFormTab.getAttribute("aria-selected"), "true");
  assert.equal(shortsTab.getAttribute("aria-selected"), "false");
  assert.ok(screen.getAllByText("1 rendered").length >= 1);
  assert.ok(screen.getAllByText("1 Short needs re-render").length >= 1);

  // Switch to Shorts tab and make an unsaved edit on Short A.
  fireEvent.click(shortsTab);
  assert.equal(shortsTab.getAttribute("aria-selected"), "true");

  const cardA = screen.getByTestId(`short-card-${SHORT_A_ID}`);
  fireEvent.change(within(cardA).getByLabelText("Short title"), {
    target: { value: "Dirty Short Draft Title" },
  });
  screen.getByText("Unsaved Short edits");

  // Switch back to Long-Form Studio, simulate RSC refresh of initialShorts, then return to Shorts tab.
  fireEvent.click(longFormTab);
  assert.equal(longFormTab.getAttribute("aria-selected"), "true");

  rerenderWith({
    initialShorts: [
      makeShort({ ...shortRendered, title: "Server Refreshed Title" }),
      shortStale,
    ],
  });

  fireEvent.click(shortsTab);
  assert.equal(
    (within(screen.getByTestId(`short-card-${SHORT_A_ID}`)).getByLabelText("Short title") as HTMLInputElement).value,
    "Dirty Short Draft Title",
  );
});

test("VideoStudioClient subscribes LiveRefresh to ShortsPlanned, ShortUpdated, and ShortRemoved for this project", () => {
  const { emit, getRefreshCount } = renderStudio({
    initialShorts: [makeShort()],
  });

  act(() => {
    emit("ShortsPlanned", { projectId: PROJECT_ID });
  });
  assert.equal(getRefreshCount(), 1);

  act(() => {
    emit("ShortUpdated", { projectId: PROJECT_ID, shortId: SHORT_A_ID, status: "source_changed" });
  });
  assert.equal(getRefreshCount(), 2);

  act(() => {
    emit("ShortRemoved", { projectId: PROJECT_ID, shortId: SHORT_A_ID });
  });
  assert.equal(getRefreshCount(), 3);

  // Different project must not trigger refresh.
  act(() => {
    emit("ShortUpdated", {
      projectId: "99999999-9999-4999-8999-999999999998",
      shortId: SHORT_A_ID,
    });
  });
  assert.equal(getRefreshCount(), 3);
});

test("VideoStudioClient propagates generated thumbnail across StoryboardEditor, RenderProgressPanel, and YouTubeDraftModal", async () => {
  const LONG_FORM_MEDIA_ID = "77777777-7777-4777-8777-777777777777";
  const GENERATED_THUMB_ID = "88888888-8888-4888-8888-888888888888";
  const draftInputs: CreateYouTubeDraftInput[] = [];

  renderStudio({
    initialProject: makeProject({
      status: "rendered",
      longFormMediaId: LONG_FORM_MEDIA_ID,
      thumbnailMediaId: null,
      version: 2,
    }),
    onGenerateThumbnail: async (projectId) => ({
      ok: true,
      thumbnail: {
        projectId,
        thumbnailMediaId: GENERATED_THUMB_ID,
        contentType: "image/png",
        provider: "openai",
        projectVersion: 3,
        updatedAt: "2026-12-12T12:30:00Z",
      },
    }),
    onCreateYouTubeDraft: async (_projectId, input) => {
      draftInputs.push(input);
      return {
        ok: true,
        draft: {
          id: "99999999-9999-4999-8999-999999999991",
          workspaceId: WORKSPACE_ID,
          runId: null,
          method: "geek_video",
          platform: "youtube",
          postType: "video",
          title: input.title ?? "Version Two Storyboard",
          bodyText: input.description ?? "",
          mediaId: LONG_FORM_MEDIA_ID,
          carouselSlides: null,
          hashtags: null,
          createdAt: "2026-12-12T12:35:00Z",
          updatedAt: "2026-12-12T12:35:00Z",
          linkUrl: null,
          sourceVideoProjectId: PROJECT_ID,
          awaitingYouTubeUrl: false,
        },
      };
    },
  });

  // Generate thumbnail from StoryboardEditor.
  fireEvent.click(screen.getByRole("button", { name: "Generate thumbnail" }));
  const drawer = screen.getByTestId("thumbnail-generator-drawer");
  await act(async () => {
    fireEvent.click(within(drawer).getByRole("button", { name: "Create thumbnail" }));
  });

  const expectedSrc = `/api/videos/media/${GENERATED_THUMB_ID}`;

  // 1) StoryboardEditor shows the generated thumbnail preview.
  assert.equal(
    new URL(
      (screen.getByTestId("project-thumbnail-preview") as HTMLImageElement).src,
      window.location.href,
    ).pathname,
    expectedSrc,
  );

  // 2) RenderProgressPanel immediately reflects the new thumbnail on its preview image and video poster.
  const renderThumbImg = screen.getByAltText(
    "Rendered video thumbnail for Invoice Estimator Walkthrough",
  ) as HTMLImageElement;
  assert.equal(
    new URL(renderThumbImg.src, window.location.href).pathname,
    expectedSrc,
  );

  // 3) YouTubeDraftModal submits the new project.thumbnailMediaId immediately.
  fireEvent.click(screen.getByRole("button", { name: "Create YouTube draft" }));
  const dialog = screen.getByRole("dialog");
  fireEvent.click(within(dialog).getByLabelText("Unlisted"));
  fireEvent.click(within(dialog).getByLabelText("No, not made for kids"));
  fireEvent.click(within(dialog).getByLabelText("No, no synthetic or altered content"));

  await act(async () => {
    fireEvent.click(within(dialog).getByRole("button", { name: "Create YouTube draft" }));
  });

  assert.equal(draftInputs.length, 1);
  assert.equal(draftInputs[0]?.thumbnailMediaId, GENERATED_THUMB_ID);
});
