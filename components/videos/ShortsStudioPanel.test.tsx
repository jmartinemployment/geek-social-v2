import "@/test/set-env";
import "@/test/dom";
import assert from "node:assert/strict";
import { after, afterEach, before, test } from "node:test";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { LiveContext, type LiveEventName } from "@/components/LiveProvider";
import { ToastProvider } from "@/components/Toaster";
import type { RenderJobActionResult } from "@/components/videos/RenderProgressPanel";
import {
  ShortsStudioPanel,
  type CreateShortDraftsActionResult,
  type DeleteShortActionResult,
  type PlanShortsActionResult,
  type UpdateShortActionResult,
} from "@/components/videos/ShortsStudioPanel";
import type {
  CreateShortDraftsInput,
  PlanVideoShortsInput,
  RenderJob,
  UpdateVideoShortInput,
  VideoProject,
  VideoShort,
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

const WORKSPACE_ID = "11111111-1111-4111-8111-111111111111";
const PROJECT_ID = "22222222-2222-4222-8222-222222222222";
const OTHER_PROJECT_ID = "88888888-8888-4888-8888-888888888888";
const SHORT_A_ID = "aaaaaaa1-aaaa-4aaa-8aaa-aaaaaaaaaaa1";
const SHORT_B_ID = "bbbbbbb2-bbbb-4bbb-8bbb-bbbbbbbbbbb2";
const JOB_SHORT_A_ID = "44444444-4444-4444-8444-444444444444";
const JOB_LONG_ID = "44444444-4444-4444-8444-444444444499";
const SHORT_MEDIA_ID = "55555555-5555-4555-8555-555555555555";
const SHORT_THUMB_ID = "66666666-6666-4666-8666-666666666666";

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
    status: "rendered",
    version: 3,
    longFormMediaId: "77777777-7777-4777-8777-777777777777",
    thumbnailMediaId: null,
    durationMs: 120000,
    localProjectPath: "/Users/render/concat/invoice-estimator",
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
    title: "Invoice Estimator Walkthrough",
    description: "Walkthrough for small businesses.",
    tags: ["invoices", "small businesses"],
    voiceId: "am_mark",
    canvasColor: "#14213D",
    aspectRatio: "16:9",
    fps: 24,
    scenes: [
      {
        sceneId: "scene-1",
        chapterTitle: "Opening Hook",
        narrationText: "Stop estimating invoices by hand.",
        visualPreset: "logo_intro",
        layers: [],
        titleOverlay: "Invoice Estimator",
        generatedVisualMediaId: null,
        shortCandidate: true,
        shortHookHint: "Cut estimate time in half",
        estimatedDurationMs: 6000,
      },
      {
        sceneId: "scene-2",
        chapterTitle: "Live Demo Steps",
        narrationText: "Pick your line items and send.",
        visualPreset: "feature_callout",
        layers: [],
        titleOverlay: "3 Simple Steps",
        generatedVisualMediaId: null,
        shortCandidate: true,
        shortHookHint: "Three clicks to a clean quote",
        estimatedDurationMs: 9000,
      },
      {
        sceneId: "scene-3",
        chapterTitle: "Closing Offer",
        narrationText: "Try it free today.",
        visualPreset: "cta_outro",
        layers: [],
        titleOverlay: "Try It Free",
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

function makeShort(change: Partial<VideoShort> = {}): VideoShort {
  return {
    id: SHORT_A_ID,
    workspaceId: WORKSPACE_ID,
    videoProjectId: PROJECT_ID,
    title: "Fast Invoice Quotes",
    hookText: "Stop typing invoices by hand",
    sourceMode: "native_scenes",
    sceneIds: ["scene-1", "scene-2"],
    startMs: null,
    endMs: null,
    cropMode: "native_vertical",
    captionStyle: "word_highlight",
    ctaText: "Try the free estimator",
    localProjectPath: null,
    outputMediaId: null,
    thumbnailMediaId: null,
    status: "planned",
    createdAt: "2026-12-10T11:10:00Z",
    updatedAt: "2026-12-10T11:15:00Z",
    ...change,
  };
}

function makeShortJob(change: Partial<RenderJob> = {}): RenderJob {
  return {
    id: JOB_SHORT_A_ID,
    workspaceId: WORKSPACE_ID,
    videoProjectId: PROJECT_ID,
    videoShortId: SHORT_A_ID,
    jobType: "short_repurpose",
    renderSpec: {
      jobId: JOB_SHORT_A_ID,
      workspaceId: WORKSPACE_ID,
      videoProjectId: PROJECT_ID,
      videoShortId: SHORT_A_ID,
      jobType: "short_repurpose",
      voiceId: "am_mark",
      canvasColor: "#14213D",
      aspectRatio: "9:16",
      fps: 24,
      resolution: "1080x1920",
      scenePadMs: 300,
      scenes: [],
      brandAssets: {},
    },
    status: "queued",
    progressPct: 0,
    workerId: null,
    leaseExpiresAt: null,
    localProjectPath: null,
    outputMediaId: null,
    thumbnailMediaId: null,
    errorMessage: null,
    createdAt: "2026-12-10T12:00:00Z",
    updatedAt: "2026-12-10T12:00:00Z",
    completedAt: null,
    ...change,
  };
}

function renderPanel(options: {
  project?: VideoProject;
  storyboard?: VideoStoryboard | null;
  initialShorts?: VideoShort[];
  initialJobs?: RenderJob[];
  jobsLoadError?: string | null;
  shortsLoadError?: string | null;
  role?: string;
  demo?: boolean;
  onPlanShorts?: (projectId: string, input?: PlanVideoShortsInput) => Promise<PlanShortsActionResult>;
  onUpdateShort?: (
    projectId: string,
    shortId: string,
    input: UpdateVideoShortInput,
  ) => Promise<UpdateShortActionResult>;
  onDeleteShort?: (projectId: string, shortId: string) => Promise<DeleteShortActionResult>;
  onRenderShort?: (
    projectId: string,
    shortId: string,
    scenePadMs?: number,
  ) => Promise<RenderJobActionResult>;
  onCancelJob?: (projectId: string, jobId: string) => Promise<RenderJobActionResult>;
  onCreateShortDrafts?: (
    projectId: string,
    shortId: string,
    input?: CreateShortDraftsInput,
  ) => Promise<CreateShortDraftsActionResult>;
  renderSendToPlannerButton?: (short: VideoShort) => React.ReactNode;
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
          <ShortsStudioPanel
            project={currentOptions.project ?? makeProject()}
            storyboard={
              currentOptions.storyboard === undefined
                ? makeStoryboard()
                : currentOptions.storyboard
            }
            initialShorts={currentOptions.initialShorts ?? []}
            initialJobs={currentOptions.initialJobs ?? []}
            jobsLoadError={currentOptions.jobsLoadError ?? null}
            shortsLoadError={currentOptions.shortsLoadError ?? null}
            role={currentOptions.role ?? "owner"}
            demo={currentOptions.demo ?? false}
            onPlanShorts={
              currentOptions.onPlanShorts ??
              (async () => ({
                ok: true,
                result: {
                  projectId: PROJECT_ID,
                  aspectRatio: "9:16",
                  scenePadMs: 300,
                  shorts: [makeShort()],
                },
              }))
            }
            onUpdateShort={
              currentOptions.onUpdateShort ??
              (async (_projectId, _shortId, input) => ({
                ok: true,
                short: makeShort({
                  title: input.title ?? "Updated",
                  hookText: input.hookText ?? "",
                  sceneIds: input.sceneIds ?? ["scene-1"],
                  cropMode: input.cropMode ?? "native_vertical",
                  captionStyle: input.captionStyle ?? "word_highlight",
                  ctaText: input.ctaText ?? null,
                  updatedAt: "2026-12-10T12:05:00Z",
                }),
              }))
            }
            onDeleteShort={
              currentOptions.onDeleteShort ?? (async () => ({ ok: true, deleted: true }))
            }
            onRenderShort={
              currentOptions.onRenderShort ??
              (async (_projectId, shortId) => ({
                ok: true,
                job: makeShortJob({ videoShortId: shortId }),
              }))
            }
            onCancelJob={
              currentOptions.onCancelJob ??
              (async () => ({
                ok: true,
                job: makeShortJob({ status: "cancelled" }),
              }))
            }
            onCreateShortDrafts={currentOptions.onCreateShortDrafts}
            renderSendToPlannerButton={currentOptions.renderSendToPlannerButton}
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

test("plans native 9:16 Shorts from storyboard candidate scenes with caption style and replace flag", async () => {
  const planCalls: Array<{ projectId: string; input?: PlanVideoShortsInput }> = [];

  renderPanel({
    onPlanShorts: async (projectId, input) => {
      planCalls.push({ projectId, input });
      return {
        ok: true,
        result: {
          projectId,
          aspectRatio: "9:16",
          scenePadMs: 300,
          shorts: [makeShort({ title: "Planned Short One", captionStyle: "bold_boxed" })],
        },
      };
    },
  });

  // Candidate scenes from storyboard are shown before planning.
  const candidatesSection = screen.getByRole("region", {
    name: "Storyboard Short candidate scenes",
  });
  within(candidatesSection).getByText("Opening Hook");
  within(candidatesSection).getByText("Live Demo Steps");
  assert.equal(within(candidatesSection).queryByText("Closing Offer"), null);

  fireEvent.change(screen.getByLabelText("Default caption style"), {
    target: { value: "bold_boxed" },
  });
  fireEvent.click(screen.getByLabelText("Replace existing planned Shorts"));

  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Plan native 9:16 Shorts" }));
  });

  assert.deepEqual(planCalls, [
    {
      projectId: PROJECT_ID,
      input: { captionStyle: "bold_boxed", replaceExistingPlanned: true },
    },
  ]);

  const card = screen.getByTestId(`short-card-${SHORT_A_ID}`);
  assert.equal(
    (within(card).getByLabelText("Short title") as HTMLInputElement).value,
    "Planned Short One",
  );
  assert.equal(
    (within(card).getByLabelText("Caption style") as HTMLSelectElement).value,
    "bold_boxed",
  );
});

test("disables Plan native 9:16 Shorts with a clear reason when storyboard has no scenes", () => {
  renderPanel({
    storyboard: makeStoryboard({ scenes: [] }),
  });

  const planButton = screen.getByRole("button", {
    name: "Plan native 9:16 Shorts",
  }) as HTMLButtonElement;
  assert.equal(planButton.disabled, true);
  screen.getByText(/at least one scene before planning native 9:16 Shorts/i);
});

test("edits scene selection, hook, caption style, CTA, and saves with expectedUpdatedAt", async () => {
  const savedCalls: Array<{
    projectId: string;
    shortId: string;
    input: UpdateVideoShortInput;
  }> = [];

  renderPanel({
    initialShorts: [makeShort()],
    onUpdateShort: async (projectId, shortId, input) => {
      savedCalls.push({ projectId, shortId, input });
      return {
        ok: true,
        short: makeShort({
          title: input.title ?? "Saved",
          hookText: input.hookText ?? "",
          sceneIds: input.sceneIds ?? [],
          captionStyle: input.captionStyle ?? "word_highlight",
          ctaText: input.ctaText ?? null,
          updatedAt: "2026-12-10T12:30:00Z",
        }),
      };
    },
  });

  const card = screen.getByTestId(`short-card-${SHORT_A_ID}`);
  fireEvent.change(within(card).getByLabelText("Short title"), {
    target: { value: "  Updated Estimator Short  " },
  });
  fireEvent.change(within(card).getByLabelText("Hook overlay"), {
    target: { value: "Quote jobs in 60 seconds" },
  });
  fireEvent.change(within(card).getByLabelText("Caption style"), {
    target: { value: "clean_lower_third" },
  });
  fireEvent.change(within(card).getByLabelText("Call to action (optional)"), {
    target: { value: "Visit our tools page" },
  });

  // Uncheck scene-2 and check scene-3.
  fireEvent.click(within(card).getByLabelText(/Live Demo Steps/i));
  fireEvent.click(within(card).getByLabelText(/Closing Offer/i));

  await act(async () => {
    fireEvent.click(within(card).getByRole("button", { name: "Save Short" }));
  });

  assert.equal(savedCalls.length, 1);
  assert.deepEqual(savedCalls[0], {
    projectId: PROJECT_ID,
    shortId: SHORT_A_ID,
    input: {
      title: "Updated Estimator Short",
      hookText: "Quote jobs in 60 seconds",
      sceneIds: ["scene-1", "scene-3"],
      cropMode: "native_vertical",
      captionStyle: "clean_lower_third",
      ctaText: "Visit our tools page",
      expectedUpdatedAt: "2026-12-10T11:15:00Z",
    },
  });
});

test("shows center_reframe and branded_split crop options for video_crop Shorts", () => {
  renderPanel({
    initialShorts: [
      makeShort({
        id: SHORT_B_ID,
        sourceMode: "video_crop",
        sceneIds: [],
        cropMode: "center_reframe",
      }),
    ],
  });

  const card = screen.getByTestId(`short-card-${SHORT_B_ID}`);
  const cropSelect = within(card).getByLabelText("Crop mode") as HTMLSelectElement;
  const optionValues = Array.from(cropSelect.options).map((opt) => opt.value);
  assert.deepEqual(optionValues, ["center_reframe", "branded_split"]);
});

test("handles 409 expectedUpdatedAt conflict non-destructively and reloads latest on prompt", async () => {
  const initialShort = makeShort({
    title: "Original Short Title",
    updatedAt: "2026-12-10T11:15:00Z",
  });
  const serverUpdatedShort = makeShort({
    title: "Teammate Saved Title",
    updatedAt: "2026-12-10T11:45:00Z",
  });

  const { rerenderWith, getRefreshCount } = renderPanel({
    initialShorts: [initialShort],
    onUpdateShort: async () => ({
      ok: false,
      conflict: true,
      status: 409,
      code: "conflict",
      error: "This Short was modified by another teammate.",
    }),
  });

  const card = screen.getByTestId(`short-card-${SHORT_A_ID}`);
  fireEvent.change(within(card).getByLabelText("Short title"), {
    target: { value: "My Unsaved Local Edit" },
  });

  // Simulate background RSC refresh arriving while user is dirty: must NOT clobber dirty edit.
  rerenderWith({ initialShorts: [serverUpdatedShort] });
  assert.equal(
    (within(card).getByLabelText("Short title") as HTMLInputElement).value,
    "My Unsaved Local Edit",
  );

  // Saving sends original baseUpdatedAt and receives 409 conflict.
  await act(async () => {
    fireEvent.click(within(card).getByRole("button", { name: "Save Short" }));
  });

  const conflictBanner = screen.getByTestId(`short-conflict-banner-${SHORT_A_ID}`);
  within(conflictBanner).getByText("This Short was modified by another teammate.");
  // Non-destructive: typed text is still intact until Reload latest is clicked.
  assert.equal(
    (within(card).getByLabelText("Short title") as HTMLInputElement).value,
    "My Unsaved Local Edit",
  );

  await act(async () => {
    fireEvent.click(within(conflictBanner).getByRole("button", { name: "Reload latest" }));
  });

  assert.equal(screen.queryByTestId(`short-conflict-banner-${SHORT_A_ID}`), null);
  assert.equal(
    (within(card).getByLabelText("Short title") as HTMLInputElement).value,
    "Teammate Saved Title",
  );
  assert.equal(getRefreshCount(), 1);
});

test("displays inline copy guardrail hints for em dash, en dash, and business abbreviation", () => {
  renderPanel({
    initialShorts: [makeShort()],
  });

  const card = screen.getByTestId(`short-card-${SHORT_A_ID}`);
  assert.equal(screen.queryByTestId(`short-copy-hints-${SHORT_A_ID}`), null);

  fireEvent.change(within(card).getByLabelText("Short title"), {
    target: { value: `Fast estimates \u2014 built for SMBs` },
  });
  fireEvent.change(within(card).getByLabelText("Hook overlay"), {
    target: { value: `Save 3\u20135 hours every week` },
  });

  const hints = screen.getByTestId(`short-copy-hints-${SHORT_A_ID}`);
  within(hints).getByText(/Avoid em dashes/i);
  within(hints).getByText(/Avoid en dashes/i);
  within(hints).getByText(/Write "small businesses" in full/i);
});

test("requires two-step confirmation for Delete Short and disables delete while render job is active", async () => {
  const deletedIds: string[] = [];
  const { rerenderWith } = renderPanel({
    initialShorts: [makeShort()],
    initialJobs: [makeShortJob({ status: "exporting", progressPct: 60 })],
    onDeleteShort: async (_projectId, shortId) => {
      deletedIds.push(shortId);
      return { ok: true, deleted: true };
    },
  });

  const card = screen.getByTestId(`short-card-${SHORT_A_ID}`);
  const disabledDelete = within(card).getByRole("button", {
    name: "Delete Short",
  }) as HTMLButtonElement;
  assert.equal(disabledDelete.disabled, true);

  // Once job finishes, delete is enabled and requires two-step confirmation.
  rerenderWith({
    initialShorts: [makeShort()],
    initialJobs: [makeShortJob({ status: "ready", progressPct: 100 })],
  });

  fireEvent.click(within(card).getByRole("button", { name: "Delete Short" }));
  assert.equal(deletedIds.length, 0);
  within(card).getByText("Delete this Short?");

  await act(async () => {
    fireEvent.click(within(card).getByRole("button", { name: "Confirm delete" }));
  });

  assert.deepEqual(deletedIds, [SHORT_A_ID]);
  assert.equal(screen.queryByTestId(`short-card-${SHORT_A_ID}`), null);
});

test("enforces read-only view for reviewer and client_guest roles", () => {
  for (const role of ["reviewer", "client_guest"] as const) {
    renderPanel({
      role,
      initialShorts: [makeShort({ status: "source_changed", outputMediaId: SHORT_MEDIA_ID })],
    });

    screen.getByText(/Signed in as .* with read-only access/i);
    const planButton = screen.getByRole("button", {
      name: "Plan native 9:16 Shorts",
    }) as HTMLButtonElement;
    assert.equal(planButton.disabled, true);

    const card = screen.getByTestId(`short-card-${SHORT_A_ID}`);
    assert.equal(
      (within(card).getByLabelText("Short title") as HTMLInputElement).disabled,
      true,
    );
    assert.equal(within(card).queryByRole("button", { name: "Save Short" }), null);
    assert.equal(within(card).queryByRole("button", { name: "Delete Short" }), null);
    assert.equal(within(card).queryByRole("button", { name: "Render 9:16 Short" }), null);
    assert.equal(within(card).queryByRole("button", { name: "Re-render 9:16 Short" }), null);
    cleanup();
  }
});

test("blocks rendering in demo workspaces, when storyboard has blocker errors, or when no scenes are selected, and clamps scenePadMs", async () => {
  const renderCalls: Array<{ shortId: string; scenePadMs?: number }> = [];

  // 1) Demo workspace blocks render.
  renderPanel({
    demo: true,
    initialShorts: [makeShort()],
  });
  screen.getByTestId("shorts-demo-preview-banner");
  assert.equal(
    (screen.getByRole("button", { name: "Render 9:16 Short" }) as HTMLButtonElement).disabled,
    true,
  );
  cleanup();

  // 2) Storyboard blocker guardrail error blocks render.
  renderPanel({
    storyboard: makeStoryboard({
      guardrailReport: {
        passed: false,
        errorCount: 1,
        warningCount: 0,
        issues: [
          {
            field: "title",
            severity: "blocker",
            code: "BANNED",
            message: "Blocker issue.",
            ruleId: null,
            suggestion: null,
          },
        ],
      },
    }),
    initialShorts: [makeShort()],
  });
  assert.equal(
    (screen.getByRole("button", { name: "Render 9:16 Short" }) as HTMLButtonElement).disabled,
    true,
  );
  cleanup();

  // 3) Empty sceneIds blocks render, and valid render clamps scenePadMs to 0..60000.
  renderPanel({
    initialShorts: [makeShort({ sceneIds: ["scene-1"] })],
    onRenderShort: async (_projectId, shortId, scenePadMs) => {
      renderCalls.push({ shortId, scenePadMs });
      return {
        ok: true,
        job: makeShortJob({ videoShortId: shortId }),
      };
    },
  });

  const card = screen.getByTestId(`short-card-${SHORT_A_ID}`);
  const renderBtn = within(card).getByRole("button", {
    name: "Render 9:16 Short",
  }) as HTMLButtonElement;
  assert.equal(renderBtn.disabled, false);

  // Unselect the only scene -> disables Render and Save.
  fireEvent.click(within(card).getByLabelText(/Opening Hook/i));
  assert.equal(renderBtn.disabled, true);

  // Re-select scene and set out-of-range scenePadMs -> clamped to 60000.
  fireEvent.click(within(card).getByLabelText(/Opening Hook/i));
  fireEvent.change(within(card).getByLabelText("Scene padding (ms)"), {
    target: { value: "95000" },
  });

  await act(async () => {
    fireEvent.click(renderBtn);
  });

  assert.deepEqual(renderCalls, [{ shortId: SHORT_A_ID, scenePadMs: 60000 }]);
});

test("streams live SignalR JobProgress to JobCompleted strictly by projectId and shortId, ignores long-form jobs, and renders 9:16 video player", async () => {
  const { emit } = renderPanel({
    initialShorts: [
      makeShort({ id: SHORT_A_ID, title: "Short Alpha" }),
      makeShort({ id: SHORT_B_ID, title: "Short Beta" }),
    ],
    initialJobs: [
      // Long-form job must never appear as an active Short job.
      {
        ...makeShortJob({
          id: JOB_LONG_ID,
          videoShortId: null,
          jobType: "long_form",
          status: "exporting",
          progressPct: 75,
        }),
      },
    ],
    renderSendToPlannerButton: (short) =>
      short.outputMediaId ? (
        <button type="button">Send {short.title} to Planner</button>
      ) : null,
  });

  const cardA = screen.getByTestId(`short-card-${SHORT_A_ID}`);
  const cardB = screen.getByTestId(`short-card-${SHORT_B_ID}`);
  assert.equal(within(cardA).queryByRole("progressbar"), null);
  assert.equal(within(cardB).queryByRole("progressbar"), null);

  // Long-form live event (shortId: null) and other project event must be ignored.
  act(() => {
    emit("JobProgress", {
      projectId: PROJECT_ID,
      shortId: null,
      jobId: JOB_LONG_ID,
      jobType: "long_form",
      status: "exporting",
      progressPct: 85,
    });
    emit("JobProgress", {
      projectId: OTHER_PROJECT_ID,
      shortId: SHORT_A_ID,
      jobId: "other-job",
      jobType: "short_repurpose",
      status: "assembling",
      progressPct: 40,
    });
  });

  assert.equal(within(cardA).queryByRole("progressbar"), null);

  // Matching Short A job progresses live.
  act(() => {
    emit("JobQueued", {
      projectId: PROJECT_ID,
      shortId: SHORT_A_ID,
      jobId: JOB_SHORT_A_ID,
      jobType: "short_repurpose",
      status: "queued",
      progressPct: 0,
    });
    emit("JobProgress", {
      projectId: PROJECT_ID,
      shortId: SHORT_A_ID,
      jobId: JOB_SHORT_A_ID,
      jobType: "short_repurpose",
      status: "exporting",
      progressPct: 68,
    });
  });

  const barA = within(cardA).getByRole("progressbar");
  assert.equal(barA.getAttribute("aria-valuenow"), "68");
  within(cardA).getByText("Exporting");
  within(cardA).getByText("68%");
  // Short B remains unaffected.
  assert.equal(within(cardB).queryByRole("progressbar"), null);

  // JobCompleted unlocks vertical 9:16 video player and Send to Planner slot on Short A only.
  act(() => {
    emit("JobCompleted", {
      projectId: PROJECT_ID,
      shortId: SHORT_A_ID,
      jobId: JOB_SHORT_A_ID,
      jobType: "short_repurpose",
      status: "ready",
      progressPct: 100,
      outputMediaId: SHORT_MEDIA_ID,
      localProjectPath: "/Users/render/concat/short-a",
    });
  });

  assert.equal(within(cardA).queryByRole("progressbar"), null);
  const video = cardA.querySelector("video");
  assert.ok(video, "expected 9:16 video element after JobCompleted");
  assert.equal(
    video.getAttribute("src"),
    `/api/videos/media/${encodeURIComponent(SHORT_MEDIA_ID)}`,
  );
  assert.equal(video.getAttribute("preload"), "metadata");
  assert.equal(video.className.includes("aspect-[9/16]"), true);
  assert.equal(video.className.includes("max-w-[260px]"), true);
  within(cardA).getByRole("button", { name: "Send Short Alpha to Planner" });
  assert.equal(cardB.querySelector("video"), null);
});

test("renders prominent source_changed amber warning notice with Re-render 9:16 Short button and thumbnail preview", async () => {
  const renderCalls: string[] = [];

  renderPanel({
    initialShorts: [
      makeShort({
        status: "source_changed",
        outputMediaId: SHORT_MEDIA_ID,
        thumbnailMediaId: SHORT_THUMB_ID,
      }),
    ],
    onRenderShort: async (_projectId, shortId) => {
      renderCalls.push(shortId);
      return { ok: true, job: makeShortJob({ videoShortId: shortId }) };
    },
  });

  const card = screen.getByTestId(`short-card-${SHORT_A_ID}`);
  within(card).getByText("Source changed");
  const warning = screen.getByTestId(`short-source-changed-${SHORT_A_ID}`);
  within(warning).getByText(
    "The long-form video was re-exported after this Short was rendered. Re-render this 9:16 Short to pick up the latest edits.",
  );

  // Thumbnail preview is rendered alongside the 9:16 player.
  const thumb = within(card).getByAltText("Rendered 9:16 Short thumbnail for Fast Invoice Quotes");
  assert.equal(
    thumb.getAttribute("src"),
    `/api/videos/media/${encodeURIComponent(SHORT_THUMB_ID)}`,
  );

  await act(async () => {
    fireEvent.click(within(warning).getByRole("button", { name: "Re-render 9:16 Short" }));
  });

  assert.deepEqual(renderCalls, [SHORT_A_ID]);
});

test("cancels an active Short render job and displays failed Short job errors in an alert", async () => {
  const cancelledJobs: Array<{ projectId: string; jobId: string }> = [];

  const { emit } = renderPanel({
    initialShorts: [makeShort({ status: "rendering" })],
    initialJobs: [makeShortJob({ status: "generating_speech", progressPct: 35 })],
    onCancelJob: async (projectId, jobId) => {
      cancelledJobs.push({ projectId, jobId });
      return {
        ok: true,
        job: makeShortJob({ status: "cancelled", progressPct: 35 }),
      };
    },
  });

  const card = screen.getByTestId(`short-card-${SHORT_A_ID}`);
  within(card).getByText("Generating speech");

  await act(async () => {
    fireEvent.click(within(card).getByRole("button", { name: "Cancel render" }));
  });

  assert.deepEqual(cancelledJobs, [{ projectId: PROJECT_ID, jobId: JOB_SHORT_A_ID }]);
  assert.equal(within(card).queryByRole("progressbar"), null);

  // Subsequent failed job live event shows error inside role="alert".
  act(() => {
    emit("JobFailed", {
      projectId: PROJECT_ID,
      shortId: SHORT_A_ID,
      jobId: "44444444-4444-4444-8444-444444444555",
      jobType: "short_repurpose",
      status: "failed",
      progressPct: 42,
      errorMessage: "Worker ran out of disk space while exporting 9:16 MP4.",
    });
  });

  const alert = within(card).getByRole("alert");
  within(alert).getByText("Worker ran out of disk space while exporting 9:16 MP4.");
});

test("wires ShortDraftsModal into each Short card when onCreateShortDrafts is provided", async () => {
  const createdCalls: Array<{
    projectId: string;
    shortId: string;
    input?: CreateShortDraftsInput;
  }> = [];

  renderPanel({
    initialShorts: [
      makeShort({
        id: SHORT_A_ID,
        status: "rendered",
        outputMediaId: SHORT_MEDIA_ID,
        thumbnailMediaId: SHORT_THUMB_ID,
      }),
    ],
    onCreateShortDrafts: async (projectId, shortId, input) => {
      createdCalls.push({ projectId, shortId, input });
      return {
        ok: true,
        drafts: [
          {
            id: "draft-1",
            workspaceId: WORKSPACE_ID,
            runId: null,
            method: "geek_video",
            platform: "linkedin",
            postType: "short_video",
            title: "Fast Invoice Quotes",
            bodyText: "Watch the full walkthrough.",
            mediaId: SHORT_MEDIA_ID,
            createdAt: "2026-12-10T12:15:00Z",
            updatedAt: "2026-12-10T12:15:00Z",
            linkUrl: null,
            sourceVideoProjectId: PROJECT_ID,
            awaitingYouTubeUrl: true,
          },
        ],
      };
    },
  });

  const card = screen.getByTestId(`short-card-${SHORT_A_ID}`);
  fireEvent.click(within(card).getByRole("button", { name: "Send to Planner" }));

  const dialog = screen.getByRole("dialog");
  await act(async () => {
    fireEvent.click(within(dialog).getByRole("button", { name: "Create 4 Planner drafts" }));
  });

  assert.equal(createdCalls.length, 1);
  assert.equal(createdCalls[0].projectId, PROJECT_ID);
  assert.equal(createdCalls[0].shortId, SHORT_A_ID);
  assert.deepEqual(createdCalls[0].input, {
    platforms: ["linkedin", "facebook", "instagram", "google_business"],
    ctaText: "Try the free estimator",
  });

  const plannerLink = within(dialog).getByRole("link", { name: "Open Planner" });
  assert.equal(plannerLink.getAttribute("href"), "/planner?view=list");
});

test("clearing an existing Short CTA sends an empty string so the backend clears ctaText", async () => {
  const savedCalls: UpdateVideoShortInput[] = [];

  renderPanel({
    initialShorts: [makeShort({ ctaText: "Try the free estimator" })],
    onUpdateShort: async (_projectId, _shortId, input) => {
      savedCalls.push(input);
      return {
        ok: true,
        short: makeShort({
          ctaText: input.ctaText?.trim() ? input.ctaText.trim() : null,
          updatedAt: "2026-12-10T12:40:00Z",
        }),
      };
    },
  });

  const card = screen.getByTestId(`short-card-${SHORT_A_ID}`);
  const ctaInput = within(card).getByLabelText("Call to action (optional)") as HTMLInputElement;
  assert.equal(ctaInput.value, "Try the free estimator");

  fireEvent.change(ctaInput, { target: { value: "   " } });
  await act(async () => {
    fireEvent.click(within(card).getByRole("button", { name: "Save Short" }));
  });

  assert.equal(savedCalls.length, 1);
  assert.equal(savedCalls[0].ctaText, "");
  assert.equal((within(card).getByLabelText("Call to action (optional)") as HTMLInputElement).value, "");
});

test("preserves unknown custom captionStyle values in the Short caption style select", () => {
  renderPanel({
    initialShorts: [makeShort({ captionStyle: "bold_brand" })],
  });

  const card = screen.getByTestId(`short-card-${SHORT_A_ID}`);
  const captionSelect = within(card).getByLabelText("Caption style") as HTMLSelectElement;
  assert.equal(captionSelect.value, "bold_brand");
  const optionValues = Array.from(captionSelect.options).map((opt) => opt.value);
  assert.equal(optionValues.includes("bold_brand"), true);
});

test("handlePlanShorts uses functional state update so concurrent live JobCompleted events are not overwritten", async () => {
  let resolvePlan!: (value: PlanShortsActionResult) => void;
  const planPromise = new Promise<PlanShortsActionResult>((resolve) => {
    resolvePlan = resolve;
  });

  const { emit } = renderPanel({
    initialShorts: [makeShort({ id: SHORT_A_ID, title: "Rendering Short", status: "rendering" })],
    onPlanShorts: () => planPromise,
  });

  // Kick off planning while Short A is still rendering.
  fireEvent.click(screen.getByRole("button", { name: "Plan native 9:16 Shorts" }));

  // Live JobCompleted arrives for Short A while onPlanShorts is in-flight.
  act(() => {
    emit("JobCompleted", {
      projectId: PROJECT_ID,
      shortId: SHORT_A_ID,
      jobId: JOB_SHORT_A_ID,
      jobType: "short_repurpose",
      status: "ready",
      progressPct: 100,
      outputMediaId: SHORT_MEDIA_ID,
    });
  });

  // Now resolve onPlanShorts returning a new planned Short B.
  await act(async () => {
    resolvePlan({
      ok: true,
      result: {
        projectId: PROJECT_ID,
        aspectRatio: "9:16",
        scenePadMs: 300,
        shorts: [makeShort({ id: SHORT_B_ID, title: "Newly Planned Short" })],
      },
    });
    await planPromise;
  });

  // Short A must retain its live JobCompleted state (rendered + MP4 player) alongside Short B.
  const cardA = screen.getByTestId(`short-card-${SHORT_A_ID}`);
  within(cardA).getByText("Rendered");
  assert.ok(cardA.querySelector("video"), "expected Short A to keep its live rendered video");

  const cardB = screen.getByTestId(`short-card-${SHORT_B_ID}`);
  assert.equal(
    (within(cardB).getByLabelText("Short title") as HTMLInputElement).value,
    "Newly Planned Short",
  );
});

test("guards transient jobsLoadError during RSC refresh so active Short jobs are not wiped", () => {
  const { rerenderWith } = renderPanel({
    initialShorts: [makeShort({ id: SHORT_A_ID, status: "rendering" })],
    initialJobs: [makeShortJob({ status: "exporting", progressPct: 55 })],
  });

  const card = screen.getByTestId(`short-card-${SHORT_A_ID}`);
  assert.equal(within(card).getByRole("progressbar").getAttribute("aria-valuenow"), "55");

  // Transient /jobs failure returns initialJobs: [] with jobsLoadError -> must keep active job visible.
  rerenderWith({
    initialShorts: [makeShort({ id: SHORT_A_ID, status: "rendering" })],
    initialJobs: [],
    jobsLoadError: "Transient 503 reading render jobs",
  });

  assert.equal(within(card).getByRole("progressbar").getAttribute("aria-valuenow"), "55");
  within(card).getByText("Exporting");
});
