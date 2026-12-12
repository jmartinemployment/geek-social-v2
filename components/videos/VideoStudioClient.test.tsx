import "@/test/set-env";
import "@/test/dom";
import assert from "node:assert/strict";
import { after, afterEach, before, test } from "node:test";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { LiveContext } from "@/components/LiveProvider";
import { ToastProvider } from "@/components/Toaster";
import { VideoStudioClient } from "@/components/videos/VideoStudioClient";
import type {
  RenderJob,
  UpsertVideoStoryboardInput,
  VideoProject,
  VideoStoryboard,
} from "@/lib/geekapi/video/types";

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
        shortCandidate: false,
        shortHookHint: null,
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

function renderStudio(options: {
  initialProject?: VideoProject;
  initialStoryboard?: VideoStoryboard | null;
  initialJobs?: RenderJob[];
  storyboardLoadError?: string | null;
  onSaveStoryboard?: (
    projectId: string,
    payload: UpsertVideoStoryboardInput,
  ) => Promise<{ ok: true; storyboard: VideoStoryboard }>;
} = {}) {
  const router = {
    push: () => {},
    replace: () => {},
    refresh: () => {},
    prefetch: () => {},
    back: () => {},
    forward: () => {},
  } as never;

  const live = {
    state: { kind: "live" as const },
    subscribe: () => () => {},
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
            brand={null}
            workspaceMedia={[]}
            role="owner"
            demo={false}
            storyboardLoadError={currentOptions.storyboardLoadError ?? null}
            jobsLoadError={null}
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
            onRenderLongForm={async () => ({ ok: false, error: "not mocked" })}
            onReExport={async () => ({ ok: false, error: "not mocked" })}
            onCancelJob={async () => ({ ok: false, error: "not mocked" })}
            onCreateYouTubeDraft={async () => ({ ok: false, error: "not mocked" })}
          />
        </ToastProvider>
      </LiveContext.Provider>
    </AppRouterContext.Provider>
  );

  const view = render(buildTree(options));
  return {
    ...view,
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
    storyboardLoadError: "Transient GeekAPI 503 during background refresh.",
  });

  assert.equal(renderButton.disabled, false);
  screen.getByText("v3");
  assert.equal(
    (screen.getByLabelText("YouTube title") as HTMLInputElement).matches(":disabled"),
    false,
  );
  assert.equal(
    screen.queryByText("Transient GeekAPI 503 during background refresh."),
    null,
  );
});
