import "@/test/set-env";
import "@/test/dom";
import assert from "node:assert/strict";
import { after, afterEach, before, test } from "node:test";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { LiveContext, type LiveEventName } from "@/components/LiveProvider";
import { ToastProvider } from "@/components/Toaster";
import {
  RenderProgressPanel,
  type RenderJobActionResult,
} from "@/components/videos/RenderProgressPanel";
import type {
  RenderJob,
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
const JOB_ID = "44444444-4444-4444-8444-444444444444";
const VIDEO_MEDIA_ID = "55555555-5555-4555-8555-555555555555";
const THUMB_MEDIA_ID = "66666666-6666-4666-8666-666666666666";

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
    title: "How Invoice Estimator Saves Hours Each Week",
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
        narrationText: "Stop typing invoices by hand.",
        visualPreset: "logo_intro",
        layers: [],
        titleOverlay: "Invoice Estimator",
        generatedVisualMediaId: null,
        shortCandidate: true,
        shortHookHint: null,
        estimatedDurationMs: 6000,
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

function makeJob(change: Partial<RenderJob> = {}): RenderJob {
  return {
    id: JOB_ID,
    workspaceId: WORKSPACE_ID,
    videoProjectId: PROJECT_ID,
    videoShortId: null,
    jobType: "long_form",
    renderSpec: {
      jobId: JOB_ID,
      workspaceId: WORKSPACE_ID,
      videoProjectId: PROJECT_ID,
      videoShortId: null,
      jobType: "long_form",
      voiceId: "am_mark",
      canvasColor: "#14213D",
      aspectRatio: "16:9",
      fps: 24,
      resolution: "1920x1080",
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
  initialJobs?: RenderJob[];
  jobsLoadError?: string | null;
  role?: string;
  demo?: boolean;
  onRenderLongForm?: (projectId: string, scenePadMs?: number) => Promise<RenderJobActionResult>;
  onReExport?: (projectId: string) => Promise<RenderJobActionResult>;
  onCancelJob?: (projectId: string, jobId: string) => Promise<RenderJobActionResult>;
  onProjectMediaReady?: (patch: {
    status?: VideoProject["status"];
    longFormMediaId?: string | null;
    localProjectPath?: string | null;
  }) => void;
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

  const view = render(
    <AppRouterContext.Provider value={router}>
      <LiveContext.Provider value={live}>
        <ToastProvider>
          <RenderProgressPanel
            project={options.project ?? makeProject()}
            storyboard={options.storyboard === undefined ? makeStoryboard() : options.storyboard}
            initialJobs={options.initialJobs ?? []}
            jobsLoadError={options.jobsLoadError ?? null}
            role={options.role ?? "owner"}
            demo={options.demo ?? false}
            onRenderLongForm={
              options.onRenderLongForm ??
              (async () => ({ ok: true, job: makeJob({ status: "queued", progressPct: 0 }) }))
            }
            onReExport={
              options.onReExport ??
              (async () => ({
                ok: true,
                job: makeJob({
                  id: "77777777-7777-4777-8777-777777777777",
                  jobType: "re_export",
                  status: "queued",
                  progressPct: 0,
                }),
              }))
            }
            onCancelJob={
              options.onCancelJob ??
              (async (_pid, jid) => ({
                ok: true,
                job: makeJob({ id: jid, status: "cancelled", progressPct: 25 }),
              }))
            }
            onProjectMediaReady={options.onProjectMediaReady}
          />
        </ToastProvider>
      </LiveContext.Provider>
    </AppRouterContext.Provider>,
  );

  return {
    ...view,
    getRefreshCount: () => refreshCount,
    subscribedEvents: () => [...listeners.keys()],
    emitLive: (name: LiveEventName, body: unknown) => {
      for (const listener of listeners.get(name) ?? []) listener(body);
    },
  };
}

test("gates Render long-form video on storyboard presence and zero blocker guardrail errors while allowing warnings", () => {
  // Missing storyboard blocks render.
  renderPanel({ storyboard: null });
  const missingBtn = screen.getByRole("button", { name: "Render long-form video" }) as HTMLButtonElement;
  assert.equal(missingBtn.disabled, true);
  screen.getByText(/Save or generate a storyboard first/i);
  cleanup();

  // Blocker guardrail error blocks render.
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
            code: "BANNED_TERM",
            message: "Replace banned copy in title.",
          },
        ],
      },
    }),
  });
  const blockedBtn = screen.getByRole("button", { name: "Render long-form video" }) as HTMLButtonElement;
  assert.equal(blockedBtn.disabled, true);
  screen.getByText(/Resolve all blocker guardrail errors before rendering/i);
  cleanup();

  // Warning-only guardrail does NOT block render.
  renderPanel({
    storyboard: makeStoryboard({
      guardrailReport: {
        passed: true,
        errorCount: 0,
        warningCount: 2,
        issues: [
          {
            field: "description",
            severity: "warning",
            code: "STYLE_NOTE",
            message: "Consider adding a CTA.",
          },
        ],
      },
    }),
  });
  const allowedBtn = screen.getByRole("button", { name: "Render long-form video" }) as HTMLButtonElement;
  assert.equal(allowedBtn.disabled, false);
});

test("displays demo_preview_only banner for demo workspaces, demo project status, and server 403 refusal", async () => {
  renderPanel({ demo: true });
  const banner = screen.getByTestId("demo-preview-banner");
  within(banner).getByText(/Demo workspaces preview sample renders only/i);
  assert.equal((screen.getByRole("button", { name: "Render long-form video" }) as HTMLButtonElement).disabled, true);
  cleanup();

  renderPanel({ project: makeProject({ status: "demo_preview_only" }) });
  screen.getByTestId("demo-preview-banner");
  assert.equal((screen.getByRole("button", { name: "Render long-form video" }) as HTMLButtonElement).disabled, true);
  cleanup();

  renderPanel({
    demo: false,
    onRenderLongForm: async () => ({
      ok: false,
      error: "Demo workspaces cannot queue live renders.",
      code: "demo_preview_only",
      status: 403,
    }),
  });

  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Render long-form video" }));
  });

  screen.getByTestId("demo-preview-banner");
  assert.equal((screen.getByRole("button", { name: "Render long-form video" }) as HTMLButtonElement).disabled, true);
});

test("updates stage stepper and progressbar live via SignalR events without polling and unlocks output on JobCompleted", async () => {
  const readyPatches: Array<{ status?: VideoProject["status"]; longFormMediaId?: string | null; localProjectPath?: string | null }> = [];
  const { subscribedEvents, emitLive, getRefreshCount } = renderPanel({
    onProjectMediaReady: (patch) => {
      readyPatches.push(patch);
    },
  });

  const events = subscribedEvents();
  for (const expected of [
    "JobQueued",
    "JobClaimed",
    "JobProgress",
    "JobCompleted",
    "JobFailed",
    "JobCancelled",
    "ProjectUpdated",
  ] as const) {
    assert.ok(events.includes(expected), `expected live subscription for ${expected}`);
  }

  // Queue a render.
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Render long-form video" }));
  });

  const progressbar = screen.getByRole("progressbar");
  assert.equal(progressbar.getAttribute("aria-valuenow"), "0");
  assert.equal((screen.getByRole("button", { name: "Render long-form video" }) as HTMLButtonElement).disabled, true);

  // Unrelated project event is ignored.
  act(() => {
    emitLive("JobProgress", {
      seq: 1,
      name: "JobProgress",
      workspaceId: WORKSPACE_ID,
      projectId: "other-project-id",
      shortId: null,
      jobId: "other-job-id",
      status: "exporting",
      progressPct: 88,
      outputMediaId: null,
      localProjectPath: null,
      errorMessage: null,
    });
  });
  assert.equal(screen.getByRole("progressbar").getAttribute("aria-valuenow"), "0");

  // Matching JobClaimed -> JobProgress events update progressbar and active step immediately.
  act(() => {
    emitLive("JobClaimed", {
      seq: 2,
      name: "JobClaimed",
      workspaceId: WORKSPACE_ID,
      projectId: PROJECT_ID,
      shortId: null,
      jobId: JOB_ID,
      status: "claimed",
      progressPct: 10,
      outputMediaId: null,
      localProjectPath: null,
      errorMessage: null,
    });
  });
  assert.equal(screen.getByRole("progressbar").getAttribute("aria-valuenow"), "10");

  act(() => {
    emitLive("JobProgress", {
      seq: 3,
      name: "JobProgress",
      workspaceId: WORKSPACE_ID,
      projectId: PROJECT_ID,
      shortId: null,
      jobId: JOB_ID,
      status: "exporting",
      progressPct: 72,
      outputMediaId: null,
      localProjectPath: null,
      errorMessage: null,
    });
  });

  assert.equal(screen.getByRole("progressbar").getAttribute("aria-valuenow"), "72");
  const currentStep = screen.getByTestId("render-stage-exporting");
  assert.equal(currentStep.getAttribute("aria-current"), "step");

  // JobCompleted updates output preview, localProjectPath, and triggers server refresh.
  act(() => {
    emitLive("JobCompleted", {
      seq: 4,
      name: "JobCompleted",
      workspaceId: WORKSPACE_ID,
      projectId: PROJECT_ID,
      shortId: null,
      jobId: JOB_ID,
      status: "ready",
      progressPct: 100,
      outputMediaId: VIDEO_MEDIA_ID,
      localProjectPath: "/Volumes/Seagate/concat/northstar/invoice-estimator/project.concat",
      errorMessage: null,
    });
  });

  assert.ok(getRefreshCount() >= 1);
  assert.equal(readyPatches.length, 1);
  assert.equal(readyPatches[0].longFormMediaId, VIDEO_MEDIA_ID);

  const videoEl = document.querySelector("video") as HTMLVideoElement | null;
  assert.ok(videoEl, "expected HTML5 video player after JobCompleted");
  assert.equal(videoEl.controls, true);
  assert.equal(videoEl.getAttribute("src"), `/api/videos/media/${VIDEO_MEDIA_ID}`);
  screen.getByText("/Volumes/Seagate/concat/northstar/invoice-estimator/project.concat");
});

test("cancels an active render job and displays failed job errors inside role=alert", async () => {
  const cancelled: Array<{ projectId: string; jobId: string }> = [];
  renderPanel({
    initialJobs: [makeJob({ status: "generating_speech", progressPct: 25 })],
    onCancelJob: async (projectId, jobId) => {
      cancelled.push({ projectId, jobId });
      return { ok: true, job: makeJob({ id: jobId, status: "cancelled", progressPct: 25 }) };
    },
  });

  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Cancel render" }));
  });

  assert.deepEqual(cancelled, [{ projectId: PROJECT_ID, jobId: JOB_ID }]);
  assert.equal(screen.queryByRole("button", { name: "Cancel render" }), null);
  cleanup();

  // Failed latest job displays errorMessage inside role="alert".
  renderPanel({
    initialJobs: [
      makeJob({
        status: "failed",
        progressPct: 60,
        errorMessage: "Concat export exited with code 1 while writing MP4.",
      }),
    ],
  });

  const alert = screen.getByRole("alert");
  within(alert).getByText("Concat export exited with code 1 while writing MP4.");
});

test("renders MP4 player, thumbnail preview, duration, copyable localProjectPath, job history, and Re-export button", async () => {
  const reExportCalls: string[] = [];
  const copiedValues: string[] = [];
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: {
      writeText: async (text: string) => {
        copiedValues.push(text);
      },
    },
  });

  renderPanel({
    project: makeProject({
      status: "rendered",
      longFormMediaId: VIDEO_MEDIA_ID,
      thumbnailMediaId: THUMB_MEDIA_ID,
      durationMs: 125_000,
      localProjectPath: "/Volumes/Seagate/concat/northstar/invoice-estimator/project.concat",
    }),
    initialJobs: [
      makeJob({
        status: "ready",
        progressPct: 100,
        outputMediaId: VIDEO_MEDIA_ID,
        thumbnailMediaId: THUMB_MEDIA_ID,
        localProjectPath: "/Volumes/Seagate/concat/northstar/invoice-estimator/project.concat",
        completedAt: "2026-12-10T12:04:00Z",
      }),
    ],
    onReExport: async (projectId) => {
      reExportCalls.push(projectId);
      return {
        ok: true,
        job: makeJob({
          id: "77777777-7777-4777-8777-777777777777",
          jobType: "re_export",
          status: "queued",
          progressPct: 0,
        }),
      };
    },
  });

  const videoEl = document.querySelector("video") as HTMLVideoElement | null;
  assert.ok(videoEl);
  assert.equal(videoEl.controls, true);
  assert.equal(videoEl.getAttribute("src"), `/api/videos/media/${VIDEO_MEDIA_ID}`);
  assert.equal(videoEl.getAttribute("poster"), `/api/videos/media/${THUMB_MEDIA_ID}`);

  const thumbImg = screen.getByAltText(/Rendered video thumbnail/i) as HTMLImageElement;
  assert.equal(thumbImg.getAttribute("src"), `/api/videos/media/${THUMB_MEDIA_ID}`);

  screen.getByText("02:05");
  screen.getByText("/Volumes/Seagate/concat/northstar/invoice-estimator/project.concat");

  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Copy path" }));
  });
  assert.deepEqual(copiedValues, ["/Volumes/Seagate/concat/northstar/invoice-estimator/project.concat"]);

  const reExportBtn = screen.getByRole("button", { name: "Re-export from Local Concat" }) as HTMLButtonElement;
  assert.equal(reExportBtn.disabled, false);

  await act(async () => {
    fireEvent.click(reExportBtn);
  });
  assert.deepEqual(reExportCalls, [PROJECT_ID]);
});

test("reviewer and client_guest roles see read-only status without render, cancel, or re-export buttons", () => {
  for (const role of ["reviewer", "client_guest", "observer"] as const) {
    renderPanel({
      role,
      project: makeProject({
        status: "rendered",
        longFormMediaId: VIDEO_MEDIA_ID,
        localProjectPath: "/Volumes/Seagate/concat/northstar/invoice-estimator/project.concat",
      }),
      initialJobs: [makeJob({ status: "exporting", progressPct: 50 })],
    });

    assert.equal(screen.queryByRole("button", { name: "Render long-form video" }), null);
    assert.equal(screen.queryByRole("button", { name: "Re-export from Local Concat" }), null);
    assert.equal(screen.queryByRole("button", { name: "Cancel render" }), null);
    assert.ok(document.querySelector("video"), `expected video player visible for ${role}`);
    cleanup();
  }
});

test("ignores live events with null projectId, validates ProjectUpdated status, and excludes preview_frame jobs from active stepper and long-form media", () => {
  const readyPatches: Array<{
    status?: VideoProject["status"];
    longFormMediaId?: string | null;
    localProjectPath?: string | null;
  }> = [];

  const PREVIEW_JOB_ID = "88888888-8888-4888-8888-888888888888";
  const PREVIEW_PNG_ID = "99999999-9999-4999-8999-999999999999";

  const { emitLive } = renderPanel({
    project: makeProject({ status: "storyboard_ready", longFormMediaId: null }),
    initialJobs: [
      makeJob({
        id: PREVIEW_JOB_ID,
        jobType: "preview_frame",
        status: "exporting",
        progressPct: 45,
      }),
    ],
    onProjectMediaReady: (patch) => {
      readyPatches.push(patch);
    },
  });

  // preview_frame job must not appear in the long-form active stepper.
  assert.equal(screen.queryByRole("progressbar"), null);

  // Event with null projectId must never mutate this project.
  act(() => {
    emitLive("JobCompleted", {
      seq: 10,
      name: "JobCompleted",
      workspaceId: WORKSPACE_ID,
      projectId: null,
      shortId: null,
      jobId: JOB_ID,
      status: "ready",
      progressPct: 100,
      outputMediaId: VIDEO_MEDIA_ID,
      localProjectPath: "/Volumes/Seagate/concat/other/project.concat",
      errorMessage: null,
    });
  });
  assert.equal(document.querySelector("video"), null);
  assert.equal(readyPatches.length, 0);

  // Completing a preview_frame job must never overwrite longFormMediaId or unlock YouTube draft.
  act(() => {
    emitLive("JobCompleted", {
      seq: 11,
      name: "JobCompleted",
      workspaceId: WORKSPACE_ID,
      projectId: PROJECT_ID,
      shortId: null,
      jobId: PREVIEW_JOB_ID,
      status: "ready",
      progressPct: 100,
      outputMediaId: PREVIEW_PNG_ID,
      localProjectPath: null,
      errorMessage: null,
    });
  });
  assert.equal(document.querySelector("video"), null);
  assert.equal(readyPatches.length, 0);

  // ProjectUpdated with unknown status is ignored.
  act(() => {
    emitLive("ProjectUpdated", {
      seq: 12,
      name: "ProjectUpdated",
      workspaceId: WORKSPACE_ID,
      projectId: PROJECT_ID,
      shortId: null,
      jobId: null,
      status: "not_a_real_status",
      progressPct: null,
      outputMediaId: null,
      localProjectPath: null,
      errorMessage: null,
    });
  });
  assert.equal(screen.queryByTestId("demo-preview-banner"), null);

  // ProjectUpdated with valid VIDEO_PROJECT_STATUSES updates live project status.
  act(() => {
    emitLive("ProjectUpdated", {
      seq: 13,
      name: "ProjectUpdated",
      workspaceId: WORKSPACE_ID,
      projectId: PROJECT_ID,
      shortId: null,
      jobId: null,
      status: "demo_preview_only",
      progressPct: null,
      outputMediaId: null,
      localProjectPath: null,
      errorMessage: null,
    });
  });
  screen.getByTestId("demo-preview-banner");
  assert.equal(readyPatches.at(-1)?.status, "demo_preview_only");
});
