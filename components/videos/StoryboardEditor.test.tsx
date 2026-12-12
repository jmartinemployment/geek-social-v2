import "@/test/set-env";
import "@/test/dom";
import assert from "node:assert/strict";
import { after, afterEach, before, test } from "node:test";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { LiveContext, type LiveEventName } from "@/components/LiveProvider";
import { ToastProvider } from "@/components/Toaster";
import {
  StoryboardEditor,
  type GenerateSceneVisualResult,
  type GenerateStoryboardResult,
  type GenerateThumbnailResult,
  type ReloadStoryboardResult,
  type SaveStoryboardResult,
} from "@/components/videos/StoryboardEditor";
import type { MediaItem } from "@/lib/geekapi/runs/types";
import type {
  GenerateSceneVisualInput,
  GenerateThumbnailInput,
  TenantBrand,
  UpsertVideoStoryboardInput,
  VideoProject,
  VideoStoryboard,
} from "@/lib/geekapi/video/types";

const originalFormData = globalThis.FormData;

before(() => {
  // Node's global undici FormData rejects jsdom HTMLFormElement when React 19
  // captures useFormStatus metadata during a submit transition.
  globalThis.FormData = window.FormData as unknown as typeof FormData;
});

after(() => {
  globalThis.FormData = originalFormData;
});

afterEach(cleanup);

const PROJECT_ID = "22222222-2222-4222-8222-222222222222";
const MEDIA_IMAGE_ID = "66666666-6666-4666-8666-666666666666";
const MEDIA_VIDEO_ID = "77777777-7777-4777-8777-777777777777";
const CUSTOM_UUID = "88888888-8888-4888-8888-888888888888";

function makeProject(change: Partial<VideoProject> = {}): VideoProject {
  return {
    id: PROJECT_ID,
    workspaceId: "11111111-1111-4111-8111-111111111111",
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

function makeBrand(change: Partial<TenantBrand> = {}): TenantBrand {
  return {
    workspaceId: "11111111-1111-4111-8111-111111111111",
    slug: "northstar-studio",
    customDomain: null,
    appName: "Northstar Studio",
    logoMediaId: null,
    faviconMediaId: null,
    watermarkMediaId: null,
    themeTokens: {
      canvasColor: "#14213D",
      accentColor: "#FCA311",
      accentHoverColor: null,
      headingFont: "Sora",
      bodyFont: "Figtree",
      footerText: "Built for small businesses.",
    },
    defaultVoiceId: "am_mark",
    defaultFps: 24,
    defaultResolution: "1920x1080",
    brandAssets: {
      logo_light: "Images/logo-light.png",
      mascot_front: "Images/robot/robot-facing-front.png",
      mascot_left: "Images/robot/robot-facing-left.png",
      mascot_right: "Images/robot/robot-facing-right.png",
      outro_card: "Images/outro-card.png",
    },
    updatedAt: "2026-12-10T09:00:00Z",
    ...change,
  };
}

function makeStoryboard(change: Partial<VideoStoryboard> = {}): VideoStoryboard {
  return {
    id: "33333333-3333-4333-8333-333333333333",
    workspaceId: "11111111-1111-4111-8111-111111111111",
    videoProjectId: PROJECT_ID,
    title: "How Invoice Estimator Saves Hours Each Week",
    description: "Walkthrough of our invoice estimator for small businesses.",
    tags: ["invoices", "small business"],
    voiceId: "am_mark",
    canvasColor: "#14213D",
    aspectRatio: "16:9",
    fps: 24,
    scenes: [
      {
        sceneId: "scene-1",
        chapterTitle: "Opening Hook",
        narrationText: "Stop typing customer invoices by hand every Friday afternoon.",
        visualPreset: "logo_intro",
        layers: [
          { kind: "brand_asset", assetSlot: "logo_light", mediaId: null, text: null, props: null },
          { kind: "callout", assetSlot: null, mediaId: null, text: "Save 3 hours weekly", props: null },
        ],
        titleOverlay: "Invoice Estimator",
        generatedVisualMediaId: null,
        shortCandidate: true,
        shortHookHint: "Stop typing invoices by hand.",
        estimatedDurationMs: 6000,
      },
      {
        sceneId: "scene-2",
        chapterTitle: "Live Breakdown",
        narrationText: "Enter line items once and export a clean estimate in seconds.",
        visualPreset: "feature_callout",
        layers: [
          { kind: "brand_asset", assetSlot: "mascot_front", mediaId: null, text: null, props: null },
        ],
        titleOverlay: "Instant Estimates",
        generatedVisualMediaId: null,
        shortCandidate: false,
        shortHookHint: null,
        estimatedDurationMs: 7000,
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

const WORKSPACE_MEDIA: MediaItem[] = [
  {
    mediaId: MEDIA_IMAGE_ID,
    kind: "source",
    contentType: "image/png",
    bytes: 42000,
    name: "invoice-screenshot.png",
    createdAt: "2026-12-09T10:00:00Z",
  },
  {
    mediaId: MEDIA_VIDEO_ID,
    kind: "source",
    contentType: "video/mp4",
    bytes: 920000,
    name: "tool-demo-clip.mp4",
    createdAt: "2026-12-09T11:00:00Z",
  },
];

function renderEditor(options: {
  project?: VideoProject;
  initialStoryboard?: VideoStoryboard | null;
  brand?: TenantBrand | null;
  workspaceMedia?: MediaItem[];
  role?: string;
  demo?: boolean;
  storyboardLoadError?: string | null;
  onGenerateStoryboard?: (projectId: string) => Promise<GenerateStoryboardResult>;
  onSaveStoryboard?: (
    projectId: string,
    payload: UpsertVideoStoryboardInput,
  ) => Promise<SaveStoryboardResult>;
  onReloadStoryboard?: (projectId: string) => Promise<ReloadStoryboardResult>;
  onGenerateSceneVisual?: (
    projectId: string,
    sceneId: string,
    input?: GenerateSceneVisualInput,
  ) => Promise<GenerateSceneVisualResult>;
  onGenerateThumbnail?: (
    projectId: string,
    input?: GenerateThumbnailInput,
  ) => Promise<GenerateThumbnailResult>;
  onThumbnailGenerated?: (thumbnailMediaId: string, projectVersion?: number) => void;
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
          <StoryboardEditor
            project={currentOptions.project ?? makeProject()}
            initialStoryboard={
              currentOptions.initialStoryboard === undefined
                ? makeStoryboard()
                : currentOptions.initialStoryboard
            }
            brand={currentOptions.brand === undefined ? makeBrand() : currentOptions.brand}
            workspaceMedia={currentOptions.workspaceMedia ?? WORKSPACE_MEDIA}
            role={currentOptions.role ?? "owner"}
            demo={currentOptions.demo ?? false}
            storyboardLoadError={currentOptions.storyboardLoadError ?? null}
            onGenerateStoryboard={
              currentOptions.onGenerateStoryboard ??
              (async () => ({ ok: true, storyboard: makeStoryboard({ version: 1 }) }))
            }
            onSaveStoryboard={
              currentOptions.onSaveStoryboard ??
              (async (_id, payload) => ({
                ok: true,
                storyboard: makeStoryboard({
                  title: payload.title,
                  description: payload.description,
                  tags: payload.tags ?? [],
                  voiceId: payload.voiceId ?? "am_mark",
                  canvasColor: payload.canvasColor ?? "#14213D",
                  fps: payload.fps ?? 24,
                  scenes: payload.scenes ?? [],
                  version: payload.expectedVersion + 1,
                }),
              }))
            }
            onReloadStoryboard={
              currentOptions.onReloadStoryboard ??
              (async () => ({ ok: true, storyboard: makeStoryboard({ version: 5 }) }))
            }
            onGenerateSceneVisual={currentOptions.onGenerateSceneVisual}
            onGenerateThumbnail={currentOptions.onGenerateThumbnail}
            onThumbnailGenerated={currentOptions.onThumbnailGenerated}
          />
        </ToastProvider>
      </LiveContext.Provider>
    </AppRouterContext.Provider>
  );

  const view = render(buildTree(options));

  return {
    ...view,
    rerenderWith: (nextOptions: typeof options) => view.rerender(buildTree({ ...options, ...nextOptions })),
    getRefreshCount: () => refreshCount,
    subscribedEvents: () => [...listeners.keys()],
    emitLive: (name: LiveEventName, body: unknown = {}) => {
      for (const listener of listeners.get(name) ?? []) listener(body);
    },
  };
}

test("generates grounded storyboard from empty state, populates fields and version, and handles 429 or missing crawl errors", async () => {
  const generatedIds: string[] = [];
  const generatedBoard = makeStoryboard({
    title: "Grounded Tool Walkthrough",
    description: "Generated directly from the crawled page for small businesses.",
    version: 1,
  });

  renderEditor({
    initialStoryboard: null,
    onGenerateStoryboard: async (projectId) => {
      generatedIds.push(projectId);
      return { ok: true, storyboard: generatedBoard };
    },
  });

  screen.getByText(/No storyboard has been saved for this project yet/);

  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Generate grounded storyboard" }));
  });

  assert.deepEqual(generatedIds, [PROJECT_ID]);
  assert.equal((screen.getByLabelText("YouTube title") as HTMLInputElement).value, "Grounded Tool Walkthrough");
  assert.equal(
    (screen.getByLabelText("Description") as HTMLTextAreaElement).value,
    "Generated directly from the crawled page for small businesses.",
  );
  screen.getByText("v1");

  cleanup();

  // Failure case: 429 rate limit preserves existing edits and displays role="alert".
  renderEditor({
    initialStoryboard: makeStoryboard({ title: "Operator Custom Title", version: 2 }),
    onGenerateStoryboard: async () => ({
      ok: false,
      error: "Daily storyboard generation limit reached. Try again later.",
      code: "rate_limited",
      status: 429,
    }),
  });

  fireEvent.change(screen.getByLabelText("YouTube title"), {
    target: { value: "Keep My Edited Title" },
  });

  // Regenerating over an existing storyboard asks for confirmation first.
  fireEvent.click(screen.getByRole("button", { name: "Generate grounded storyboard" }));
  const confirmButton = screen.getByRole("button", { name: "Confirm regenerate" });

  await act(async () => {
    fireEvent.click(confirmButton);
  });

  const alert = screen.getByRole("alert");
  within(alert).getByText("Daily storyboard generation limit reached. Try again later.");
  assert.equal((screen.getByLabelText("YouTube title") as HTMLInputElement).value, "Keep My Edited Title");
});

test("edits metadata and ordered scenes including preset, asset slot, manual mediaId, short candidate, add, reorder, and remove", async () => {
  const savedCalls: { projectId: string; payload: UpsertVideoStoryboardInput }[] = [];
  renderEditor({
    initialStoryboard: makeStoryboard({ version: 2 }),
    onSaveStoryboard: async (projectId, payload) => {
      savedCalls.push({ projectId, payload });
      return {
        ok: true,
        storyboard: makeStoryboard({
          title: payload.title,
          description: payload.description,
          tags: payload.tags ?? [],
          voiceId: payload.voiceId ?? "am_mark",
          canvasColor: payload.canvasColor ?? "#14213D",
          fps: payload.fps ?? 30,
          scenes: payload.scenes ?? [],
          version: payload.expectedVersion + 1,
        }),
      };
    },
  });

  // Edit metadata.
  fireEvent.change(screen.getByLabelText("YouTube title"), {
    target: { value: "Updated Estimator Guide" },
  });
  fireEvent.change(screen.getByLabelText("Description"), {
    target: { value: "Clear step-by-step invoice guide for small businesses." },
  });
  fireEvent.change(screen.getByLabelText("Tags"), {
    target: { value: "invoicing, billing, small businesses" },
  });
  fireEvent.change(screen.getByLabelText("Voice ID"), {
    target: { value: "af_bella" },
  });
  fireEvent.change(screen.getByLabelText("Canvas color"), {
    target: { value: "#102030" },
  });
  fireEvent.change(screen.getByLabelText("Frame rate (FPS)"), {
    target: { value: "30" },
  });

  // Unsaved indicator appears once edited.
  screen.getByText("Unsaved changes");

  // Edit Scene 1 fields.
  const scene1 = screen.getByTestId("scene-card-0");
  fireEvent.change(within(scene1).getByLabelText("Chapter title"), {
    target: { value: "Fast Hook" },
  });
  fireEvent.change(within(scene1).getByLabelText("Visual preset"), {
    target: { value: "mascot_explainer" },
  });
  fireEvent.change(within(scene1).getByLabelText("Narration"), {
    target: { value: "Send polished quotes in under one minute." },
  });
  fireEvent.change(within(scene1).getByLabelText("Title overlay"), {
    target: { value: "Quotes in 60s" },
  });
  fireEvent.change(within(scene1).getByLabelText("Brand asset slot"), {
    target: { value: "mascot_left" },
  });
  fireEvent.change(within(scene1).getByLabelText("Workspace media clip or image"), {
    target: { value: MEDIA_VIDEO_ID },
  });
  fireEvent.change(within(scene1).getByLabelText("Short hook hint"), {
    target: { value: "60 second quote builder" },
  });

  // Add a third scene, edit its manual media UUID and short candidate checkbox.
  fireEvent.click(screen.getByRole("button", { name: "Add scene" }));
  const scene3 = screen.getByTestId("scene-card-2");
  fireEvent.change(within(scene3).getByLabelText("Chapter title"), {
    target: { value: "Wrap Up CTA" },
  });
  fireEvent.change(within(scene3).getByLabelText("Visual preset"), {
    target: { value: "cta_outro" },
  });
  fireEvent.change(within(scene3).getByLabelText("Narration"), {
    target: { value: "Try the free estimator on our site today." },
  });
  fireEvent.change(within(scene3).getByLabelText("Manual media ID"), {
    target: { value: CUSTOM_UUID },
  });
  fireEvent.click(within(scene3).getByLabelText("Candidate for vertical Short"));
  fireEvent.change(within(scene3).getByLabelText("Short hook hint"), {
    target: { value: "Free estimator link" },
  });

  // Reorder: move Scene 2 down so Scene 3 becomes second.
  const scene2 = screen.getByTestId("scene-card-1");
  fireEvent.click(within(scene2).getByRole("button", { name: "Move down" }));

  // Remove the now-third scene (originally Scene 2: "Live Breakdown").
  const movedThird = screen.getByTestId("scene-card-2");
  assert.equal(
    (within(movedThird).getByLabelText("Chapter title") as HTMLInputElement).value,
    "Live Breakdown",
  );
  fireEvent.click(within(movedThird).getByRole("button", { name: "Remove scene" }));

  assert.equal(screen.queryByTestId("scene-card-2"), null);

  // Submit the native form via Save storyboard.
  const saveButtons = screen.getAllByRole("button", { name: "Save storyboard" });
  assert.equal(saveButtons[0].getAttribute("type"), "submit");
  await act(async () => {
    fireEvent.click(saveButtons[0]);
  });

  assert.equal(savedCalls.length, 1);
  assert.equal(savedCalls[0].projectId, PROJECT_ID);
  const payload = savedCalls[0].payload;
  assert.equal(payload.expectedVersion, 2);
  assert.equal(payload.title, "Updated Estimator Guide");
  assert.equal(payload.description, "Clear step-by-step invoice guide for small businesses.");
  assert.deepEqual(payload.tags, ["invoicing", "billing", "small businesses"]);
  assert.equal(payload.voiceId, "af_bella");
  assert.equal(payload.canvasColor, "#102030");
  assert.equal(payload.fps, 30);
  assert.equal(payload.scenes?.length, 2);

  const firstSavedScene = payload.scenes?.[0];
  assert.equal(firstSavedScene?.chapterTitle, "Fast Hook");
  assert.equal(firstSavedScene?.visualPreset, "mascot_explainer");
  assert.equal(firstSavedScene?.narrationText, "Send polished quotes in under one minute.");
  assert.equal(firstSavedScene?.titleOverlay, "Quotes in 60s");
  assert.equal(firstSavedScene?.shortCandidate, true);
  assert.equal(firstSavedScene?.shortHookHint, "60 second quote builder");
  assert.deepEqual(
    firstSavedScene?.layers?.map((layer) => ({
      kind: layer.kind,
      assetSlot: layer.assetSlot ?? null,
      mediaId: layer.mediaId ?? null,
      text: layer.text ?? null,
    })),
    [
      { kind: "brand_asset", assetSlot: "mascot_left", mediaId: null, text: null },
      { kind: "video", assetSlot: null, mediaId: MEDIA_VIDEO_ID, text: null },
      { kind: "callout", assetSlot: null, mediaId: null, text: "Save 3 hours weekly" },
    ],
  );

  const secondSavedScene = payload.scenes?.[1];
  assert.equal(secondSavedScene?.chapterTitle, "Wrap Up CTA");
  assert.equal(secondSavedScene?.visualPreset, "cta_outro");
  assert.equal(secondSavedScene?.shortCandidate, true);
  assert.equal(secondSavedScene?.shortHookHint, "Free estimator link");
  assert.deepEqual(
    secondSavedScene?.layers?.map((layer) => ({
      kind: layer.kind,
      mediaId: layer.mediaId ?? null,
    })),
    [{ kind: "image", mediaId: CUSTOM_UUID }],
  );

  // Version bumped to v3 and unsaved badge cleared.
  screen.getByText("v3");
  assert.equal(screen.queryByText("Unsaved changes"), null);
});

test("explicit save sends expectedVersion and displays inline field-level guardrailReport errors and warnings", async () => {
  const sentVersions: number[] = [];
  renderEditor({
    initialStoryboard: makeStoryboard({ version: 2 }),
    onSaveStoryboard: async (_projectId, payload) => {
      sentVersions.push(payload.expectedVersion);
      return {
        ok: true,
        storyboard: makeStoryboard({
          ...payload,
          tags: payload.tags ?? [],
          voiceId: payload.voiceId ?? "am_mark",
          canvasColor: payload.canvasColor ?? "#14213D",
          fps: payload.fps ?? 24,
          scenes: payload.scenes ?? [],
          version: payload.expectedVersion + 1,
          guardrailReport: {
            passed: false,
            errorCount: 2,
            warningCount: 2,
            issues: [
              {
                field: "title",
                severity: "blocker",
                code: "BANNED_REGEX",
                message: "Use small businesses instead of abbreviations in the title.",
                ruleId: null,
                suggestion: "Replace with small businesses.",
              },
              {
                field: "description",
                severity: "warning",
                code: "STYLE_NOTE",
                message: "Consider adding a clear call to action in the description.",
                ruleId: null,
                suggestion: "Mention the tool URL.",
              },
              {
                field: "scenes[0].narrationText",
                severity: "blocker",
                code: "DASH_CHARACTER",
                message: "Remove banned dash characters from scene narration.",
                ruleId: null,
                suggestion: "Use a comma or full stop instead.",
              },
              {
                field: "scenes[0].titleOverlay",
                severity: "warning",
                code: "LENGTH_NOTE",
                message: "Shorten the title overlay for cleaner legibility.",
                ruleId: null,
                suggestion: "Keep under 5 words.",
              },
            ],
          },
        }),
      };
    },
  });

  await act(async () => {
    fireEvent.click(screen.getAllByRole("button", { name: "Save storyboard" })[0]);
  });

  assert.deepEqual(sentVersions, [2]);

  // Top guardrail summary explicitly notes blocker errors prevent rendering.
  const summaryBanner = screen.getByTestId("guardrail-summary");
  within(summaryBanner).getByText(/2 blocker errors/i);
  within(summaryBanner).getByText(/2 warnings/i);
  within(summaryBanner).getByText(/prevent rendering until resolved/i);

  // Field-level inline guardrail messages appear directly under each targeted field.
  within(screen.getByTestId("guardrail-field-title")).getByText(
    "Use small businesses instead of abbreviations in the title.",
  );
  within(screen.getByTestId("guardrail-field-description")).getByText(
    "Consider adding a clear call to action in the description.",
  );
  within(screen.getByTestId("guardrail-field-scenes[0].narrationText")).getByText(
    "Remove banned dash characters from scene narration.",
  );
  within(screen.getByTestId("guardrail-field-scenes[0].titleOverlay")).getByText(
    "Shorten the title overlay for cleaner legibility.",
  );

  // Subsequent save sends incremented version 3.
  await act(async () => {
    fireEvent.click(screen.getAllByRole("button", { name: "Save storyboard" })[0]);
  });
  assert.deepEqual(sentVersions, [2, 3]);
});

test("409 conflict displays non-destructive banner keeping unsaved edits intact, and Reload latest refreshes to server version", async () => {
  const reloadedIds: string[] = [];
  const serverLatest = makeStoryboard({
    title: "Server Latest Storyboard Title",
    description: "Updated by another operator.",
    version: 5,
    scenes: [
      {
        sceneId: "scene-1",
        chapterTitle: "Server Scene 1",
        narrationText: "Fresh server narration.",
        visualPreset: "logo_intro",
        layers: [{ kind: "brand_asset", assetSlot: "logo_light", mediaId: null, text: null, props: null }],
        titleOverlay: "Latest Overlay",
        generatedVisualMediaId: null,
        shortCandidate: false,
        shortHookHint: null,
        estimatedDurationMs: 4000,
      },
    ],
  });

  renderEditor({
    initialStoryboard: makeStoryboard({ title: "Initial Title", version: 2 }),
    onSaveStoryboard: async () => ({
      ok: false,
      conflict: true,
      error: "Storyboard version mismatch. Expected version 2 but current version is 5.",
      code: "conflict",
      status: 409,
    }),
    onReloadStoryboard: async (projectId) => {
      reloadedIds.push(projectId);
      return { ok: true, storyboard: serverLatest };
    },
  });

  fireEvent.change(screen.getByLabelText("YouTube title"), {
    target: { value: "My Unsaved Draft Title" },
  });
  const scene1 = screen.getByTestId("scene-card-0");
  fireEvent.change(within(scene1).getByLabelText("Narration"), {
    target: { value: "My carefully edited narration line." },
  });

  await act(async () => {
    fireEvent.click(screen.getAllByRole("button", { name: "Save storyboard" })[0]);
  });

  // Conflict banner is shown and form inputs are NOT overwritten.
  const conflictBanner = screen.getByTestId("storyboard-conflict-banner");
  assert.equal(conflictBanner.getAttribute("role"), "alert");
  within(conflictBanner).getByText(/updated elsewhere since you opened it/i);
  within(conflictBanner).getByText(/unsaved edits are still intact/i);

  assert.equal((screen.getByLabelText("YouTube title") as HTMLInputElement).value, "My Unsaved Draft Title");
  assert.equal(
    (within(screen.getByTestId("scene-card-0")).getByLabelText("Narration") as HTMLTextAreaElement).value,
    "My carefully edited narration line.",
  );

  // Clicking Reload latest fetches latest storyboard and replaces form state + clears banner.
  await act(async () => {
    fireEvent.click(within(conflictBanner).getByRole("button", { name: "Reload latest" }));
  });

  assert.deepEqual(reloadedIds, [PROJECT_ID]);
  assert.equal(screen.queryByTestId("storyboard-conflict-banner"), null);
  assert.equal(
    (screen.getByLabelText("YouTube title") as HTMLInputElement).value,
    "Server Latest Storyboard Title",
  );
  assert.equal(
    (within(screen.getByTestId("scene-card-0")).getByLabelText("Narration") as HTMLTextAreaElement).value,
    "Fresh server narration.",
  );
  screen.getByText("v5");
  assert.equal(screen.queryByText("Unsaved changes"), null);
});

test("reviewer, client_guest, and unknown roles see read-only controls with edit and save actions hidden", () => {
  for (const role of ["reviewer", "client_guest", "observer"] as const) {
    renderEditor({ role });

    screen.getByText(/read-only access/i);
    assert.equal(
      (screen.getByLabelText("YouTube title") as HTMLInputElement).matches(":disabled"),
      true,
      `expected title input disabled for ${role}`,
    );
    assert.equal(screen.queryByRole("button", { name: "Generate grounded storyboard" }), null);
    assert.equal(screen.queryByRole("button", { name: "Save storyboard" }), null);
    assert.equal(screen.queryByRole("button", { name: "Add scene" }), null);
    assert.equal(screen.queryByRole("button", { name: "Remove scene" }), null);
    assert.equal(screen.queryByRole("button", { name: "Move up" }), null);
    assert.equal(screen.queryByRole("button", { name: "Move down" }), null);
    cleanup();
  }
});

test("empty new storyboard without brand kit contains zero hardcoded tenant names or brand hex colors", () => {
  renderEditor({
    initialStoryboard: null,
    brand: null,
    workspaceMedia: [],
  });

  assert.equal(document.body.textContent?.includes("Geek @ Your Spot"), false);
  assert.equal(document.body.textContent?.includes("Geek-Video"), false);

  const canvasInput = screen.getByLabelText("Canvas color") as HTMLInputElement;
  assert.equal(canvasInput.value, "");
  assert.equal(canvasInput.getAttribute("placeholder"), "#RRGGBB");

  const swatchInput = screen.getByLabelText("Canvas color swatch") as HTMLInputElement;
  assert.equal(swatchInput.value, "#000000");

  for (const input of document.querySelectorAll("input")) {
    const combined = `${input.value} ${input.getAttribute("placeholder") ?? ""}`.toLowerCase();
    for (const hex of ["#0b162a", "#c83803", "#a92f02"]) {
      assert.equal(combined.includes(hex), false, `expected no hardcoded tenant hex ${hex}`);
    }
  }
});

test("subscribes only to storyboard-scoped live events via LiveRefresh without refreshing on JobProgress heartbeats", () => {
  const { subscribedEvents, emitLive, getRefreshCount } = renderEditor();

  const events = subscribedEvents();
  for (const name of ["StoryboardUpdated", "Resync", "resync"] as const) {
    assert.ok(events.includes(name), `expected live subscription for ${name}`);
  }
  for (const excluded of ["JobQueued", "JobClaimed", "JobProgress"] as const) {
    assert.equal(
      events.includes(excluded),
      false,
      `did not expect StoryboardEditor LiveRefresh to subscribe to ${excluded}`,
    );
  }

  // Unrelated project event does not trigger refresh.
  act(() => {
    emitLive("StoryboardUpdated", { projectId: "other-project" });
  });
  assert.equal(getRefreshCount(), 0);

  // Matching project event triggers refresh.
  act(() => {
    emitLive("StoryboardUpdated", { projectId: PROJECT_ID });
  });
  assert.equal(getRefreshCount(), 1);
});

test("brand-new manual save sends expectedVersion 0 and conflict Dismiss preserves edits", async () => {
  const sentVersions: number[] = [];
  renderEditor({
    initialStoryboard: null,
    role: "editor",
    onSaveStoryboard: async (_projectId, payload) => {
      sentVersions.push(payload.expectedVersion);
      if (sentVersions.length === 1) {
        return {
          ok: false,
          conflict: true,
          error: "Storyboard was created in another session.",
          code: "conflict",
          status: 409,
        };
      }
      return {
        ok: true,
        storyboard: makeStoryboard({
          title: payload.title,
          description: payload.description,
          tags: payload.tags ?? [],
          scenes: payload.scenes ?? [],
          version: 1,
          guardrailReport: {
            passed: true,
            errorCount: 0,
            warningCount: 1,
            issues: [
              {
                field: "tags[0]",
                severity: "warning",
                code: "TAG_NOTE",
                message: "Consider using a more specific tag.",
                ruleId: null,
                suggestion: null,
              },
            ],
          },
        }),
      };
    },
  });

  fireEvent.change(screen.getByLabelText("YouTube title"), {
    target: { value: "Manual Authoring Title" },
  });
  fireEvent.change(screen.getByLabelText("Tags"), {
    target: { value: "tools" },
  });

  await act(async () => {
    fireEvent.click(screen.getAllByRole("button", { name: "Save storyboard" })[0]);
  });

  assert.deepEqual(sentVersions, [0]);
  const banner = screen.getByTestId("storyboard-conflict-banner");
  fireEvent.click(within(banner).getByRole("button", { name: "Dismiss" }));
  assert.equal(screen.queryByTestId("storyboard-conflict-banner"), null);
  assert.equal((screen.getByLabelText("YouTube title") as HTMLInputElement).value, "Manual Authoring Title");

  // Saving again after dismiss succeeds and shows warning-only guardrail summary + tags inline warning.
  await act(async () => {
    fireEvent.click(screen.getAllByRole("button", { name: "Save storyboard" })[0]);
  });

  const summary = screen.getByTestId("guardrail-summary");
  within(summary).getByText(/1 warning/i);
  within(screen.getByTestId("guardrail-field-tags")).getByText(
    "Consider using a more specific tag.",
  );
});

test("preserves existing image and video layer props and text when unchanged on save", async () => {
  const savedPayloads: UpsertVideoStoryboardInput[] = [];
  const originalMediaLayer = {
    kind: "video",
    assetSlot: null,
    mediaId: MEDIA_VIDEO_ID,
    text: "Trimmed demo clip",
    props: { trimStartMs: 1200, trimEndMs: 5400, opacity: 0.9 },
  };
  const boardWithRichMediaLayer = makeStoryboard({
    scenes: [
      {
        sceneId: "scene-1",
        chapterTitle: "Demo Clip",
        narrationText: "Watch the estimator calculate totals automatically.",
        visualPreset: "feature_callout",
        layers: [
          { kind: "brand_asset", assetSlot: "logo_light", mediaId: null, text: null, props: { corner: "top_left" } },
          originalMediaLayer,
        ],
        titleOverlay: "Auto Totals",
        generatedVisualMediaId: null,
        shortCandidate: false,
        shortHookHint: null,
        estimatedDurationMs: 5000,
      },
    ],
  });

  renderEditor({
    initialStoryboard: boardWithRichMediaLayer,
    onSaveStoryboard: async (_projectId, payload) => {
      savedPayloads.push(payload);
      return {
        ok: true,
        storyboard: makeStoryboard({
          ...payload,
          tags: payload.tags ?? [],
          voiceId: payload.voiceId ?? "am_mark",
          canvasColor: payload.canvasColor ?? "#14213D",
          fps: payload.fps ?? 24,
          scenes: payload.scenes ?? [],
          version: payload.expectedVersion + 1,
        }),
      };
    },
  });

  // Edit narration only; keep brand asset slot and manual media layer unchanged.
  const scene1 = screen.getByTestId("scene-card-0");
  fireEvent.change(within(scene1).getByLabelText("Narration"), {
    target: { value: "Watch the estimator compute line totals automatically." },
  });

  await act(async () => {
    fireEvent.click(screen.getAllByRole("button", { name: "Save storyboard" })[0]);
  });

  assert.equal(savedPayloads.length, 1);
  const savedLayers = savedPayloads[0].scenes?.[0]?.layers ?? [];
  assert.deepEqual(savedLayers[1], originalMediaLayer);
});

test("transient storyboardLoadError hides empty-state notice, blocks unguarded regeneration, and retries reload", async () => {
  const reloadedIds: string[] = [];
  const loadedStoryboard = makeStoryboard({
    title: "Recovered Storyboard Title",
    version: 4,
  });

  renderEditor({
    initialStoryboard: null,
    storyboardLoadError: "GeekAPI timed out while loading the storyboard.",
    onReloadStoryboard: async (projectId) => {
      reloadedIds.push(projectId);
      return { ok: true, storyboard: loadedStoryboard };
    },
  });

  // Load error alert is displayed and empty-state notice is suppressed.
  const alert = screen.getByRole("alert");
  within(alert).getByText("GeekAPI timed out while loading the storyboard.");
  assert.equal(
    Boolean(screen.queryByText(/No storyboard has been saved for this project yet/)),
    false,
    "expected empty-state notice to be hidden when storyboardLoadError is present",
  );

  // Generate grounded storyboard is disabled while the load error is unresolved.
  const generateButton = screen.getByRole("button", {
    name: "Generate grounded storyboard",
  }) as HTMLButtonElement;
  assert.equal(generateButton.disabled, true);

  // Clicking Retry inside the load error banner reloads the latest storyboard and clears the error.
  const retryButton = within(alert).getByRole("button", { name: "Retry" });
  await act(async () => {
    fireEvent.click(retryButton);
  });

  assert.deepEqual(reloadedIds, [PROJECT_ID]);
  assert.equal(screen.queryByText("GeekAPI timed out while loading the storyboard."), null);
  assert.equal(
    (screen.getByLabelText("YouTube title") as HTMLInputElement).value,
    "Recovered Storyboard Title",
  );
  screen.getByText("v4");
  assert.equal(generateButton.disabled, false);
});

test("rerender with newer initialStoryboard updates idle or read-only editor while leaving dirty edits untouched", () => {
  const initialBoard = makeStoryboard({
    title: "Version Two Title",
    version: 2,
  });
  const newerBoard = makeStoryboard({
    title: "Version Three Live Title",
    description: "Synced over live refresh.",
    version: 3,
    guardrailReport: {
      passed: true,
      errorCount: 0,
      warningCount: 1,
      issues: [
        {
          field: "title",
          severity: "warning",
          code: "LIVE_NOTE",
          message: "Live guardrail warning from version 3.",
          ruleId: null,
          suggestion: null,
        },
      ],
    },
  });

  // Idle / read-only viewer syncs immediately when initialStoryboard updates via LiveRefresh.
  const { rerenderWith } = renderEditor({
    initialStoryboard: initialBoard,
    role: "reviewer",
  });

  assert.equal((screen.getByLabelText("YouTube title") as HTMLInputElement).value, "Version Two Title");
  screen.getByText("v2");

  rerenderWith({ initialStoryboard: newerBoard, role: "reviewer" });

  assert.equal(
    (screen.getByLabelText("YouTube title") as HTMLInputElement).value,
    "Version Three Live Title",
  );
  assert.equal(
    (screen.getByLabelText("Description") as HTMLTextAreaElement).value,
    "Synced over live refresh.",
  );
  screen.getByText("v3");
  within(screen.getByTestId("guardrail-field-title")).getByText(
    "Live guardrail warning from version 3.",
  );

  cleanup();

  // Dirty editor keeps unsaved edits and savedVersion untouched on LiveRefresh rerender.
  const dirtyView = renderEditor({
    initialStoryboard: initialBoard,
    role: "editor",
  });

  fireEvent.change(screen.getByLabelText("YouTube title"), {
    target: { value: "Operator Unsaved Edit" },
  });
  screen.getByText("Unsaved changes");

  dirtyView.rerenderWith({ initialStoryboard: newerBoard, role: "editor" });

  assert.equal(
    (screen.getByLabelText("YouTube title") as HTMLInputElement).value,
    "Operator Unsaved Edit",
  );
  screen.getByText("v2");
  screen.getByText("Unsaved changes");
});

test("out-of-order rerender with an older initialStoryboard version after local save does not downgrade editor", async () => {
  const staleV2 = makeStoryboard({
    title: "Stale Version Two Title",
    description: "Older snapshot from in-flight refresh.",
    version: 2,
  });

  const { rerenderWith } = renderEditor({
    initialStoryboard: makeStoryboard({
      title: "Original Version Two Title",
      version: 2,
    }),
    role: "editor",
    onSaveStoryboard: async (_projectId, payload) => ({
      ok: true,
      storyboard: makeStoryboard({
        title: payload.title,
        description: payload.description,
        tags: payload.tags ?? [],
        voiceId: payload.voiceId ?? "am_mark",
        canvasColor: payload.canvasColor ?? "#14213D",
        fps: payload.fps ?? 24,
        scenes: payload.scenes ?? [],
        version: 3,
      }),
    }),
  });

  fireEvent.change(screen.getByLabelText("YouTube title"), {
    target: { value: "Freshly Saved Version Three Title" },
  });

  await act(async () => {
    fireEvent.click(screen.getAllByRole("button", { name: "Save storyboard" })[0]);
  });

  screen.getByText("v3");
  assert.equal(
    (screen.getByLabelText("YouTube title") as HTMLInputElement).value,
    "Freshly Saved Version Three Title",
  );
  assert.equal(screen.queryByText("Unsaved changes"), null);

  // Out-of-order in-flight router.refresh() resolves with a new v2 object reference.
  rerenderWith({ initialStoryboard: staleV2, role: "editor" });

  screen.getByText("v3");
  assert.equal(
    (screen.getByLabelText("YouTube title") as HTMLInputElement).value,
    "Freshly Saved Version Three Title",
  );
  assert.equal(screen.queryByText("v2"), null);
});

test("transient background storyboardLoadError after storyboard is loaded and dirty does not lock out editor or discard edits", async () => {
  const savedTitles: string[] = [];
  const loadedBoard = makeStoryboard({
    title: "Loaded Version Two Title",
    version: 2,
  });

  const { rerenderWith } = renderEditor({
    initialStoryboard: loadedBoard,
    role: "editor",
    onSaveStoryboard: async (_projectId, payload) => {
      savedTitles.push(payload.title);
      return {
        ok: true,
        storyboard: makeStoryboard({
          title: payload.title,
          description: payload.description,
          tags: payload.tags ?? [],
          scenes: payload.scenes ?? [],
          version: payload.expectedVersion + 1,
        }),
      };
    },
  });

  fireEvent.change(screen.getByLabelText("YouTube title"), {
    target: { value: "Dirty Unsaved Operator Title" },
  });
  screen.getByText("Unsaved changes");

  // Transient background refresh fails with storyboardLoadError while editor is loaded and dirty.
  rerenderWith({
    initialStoryboard: null,
    storyboardLoadError: "Transient gateway timeout during background refresh.",
    role: "editor",
  });

  // Editor must remain editable, edits preserved, no blocking load-error alert, Save enabled.
  const titleInput = screen.getByLabelText("YouTube title") as HTMLInputElement;
  assert.equal(titleInput.value, "Dirty Unsaved Operator Title");
  assert.equal(titleInput.matches(":disabled"), false);
  const saveButtons = screen.getAllByRole("button", { name: "Save storyboard" }) as HTMLButtonElement[];
  assert.equal(saveButtons[0].disabled, false);
  assert.equal(
    screen.queryByText("Transient gateway timeout during background refresh."),
    null,
  );

  // Operator can still save their dirty edits cleanly.
  await act(async () => {
    fireEvent.click(saveButtons[0]);
  });

  assert.deepEqual(savedTitles, ["Dirty Unsaved Operator Title"]);
  screen.getByText("v3");
});

test("StoryboardEditor generates per-scene mascot art without clobbering sibling edits and advances savedVersion", async () => {
  const GENERATED_SCENE_MEDIA_ID = "12121212-1212-4121-8121-121212121212";
  const visualCalls: Array<{
    projectId: string;
    sceneId: string;
    input: GenerateSceneVisualInput | undefined;
  }> = [];
  const savedPayloads: UpsertVideoStoryboardInput[] = [];

  renderEditor({
    initialStoryboard: makeStoryboard({ version: 2 }),
    onGenerateSceneVisual: async (projectId, sceneId, input) => {
      visualCalls.push({ projectId, sceneId, input });
      return {
        ok: true,
        visual: {
          projectId,
          sceneId,
          mediaId: GENERATED_SCENE_MEDIA_ID,
          contentType: "image/png",
          provider: "openai",
          storyboardVersion: 3,
          updatedAt: "2026-12-12T12:00:00Z",
        },
      };
    },
    onSaveStoryboard: async (_projectId, payload) => {
      savedPayloads.push(payload);
      return {
        ok: true,
        storyboard: makeStoryboard({
          title: payload.title,
          description: payload.description,
          tags: payload.tags ?? [],
          scenes: payload.scenes ?? [],
          version: payload.expectedVersion + 1,
        }),
      };
    },
  });

  // Edit scene-2 narration before generating art on scene-1.
  const scene2Card = screen.getByTestId("scene-card-1");
  fireEvent.change(within(scene2Card).getByLabelText("Narration"), {
    target: { value: "Keep this unsaved narration edit on scene two." },
  });

  // Open the scene-1 visual drawer and verify overlayTitle pre-fills from scene.titleOverlay.
  const scene1Card = screen.getByTestId("scene-card-0");
  fireEvent.click(within(scene1Card).getByRole("button", { name: "Generate mascot scene art" }));

  const drawer = within(scene1Card).getByTestId("scene-visual-drawer-scene-1");
  assert.equal(
    (within(drawer).getByLabelText("Scene overlay title") as HTMLInputElement).value,
    "Invoice Estimator",
  );
  assert.equal(
    (within(drawer).getByLabelText("Use workspace mascot reference") as HTMLInputElement).checked,
    true,
  );

  fireEvent.change(within(drawer).getByLabelText("Scene overlay subtitle"), {
    target: { value: "Built for small businesses" },
  });
  fireEvent.change(within(drawer).getByLabelText("Creative prompt"), {
    target: { value: "Friendly mascot holding a clean estimate sheet." },
  });

  await act(async () => {
    fireEvent.click(within(drawer).getByRole("button", { name: "Generate scene art" }));
  });

  assert.equal(visualCalls.length, 1);
  assert.equal(visualCalls[0]?.projectId, PROJECT_ID);
  assert.equal(visualCalls[0]?.sceneId, "scene-1");
  assert.deepEqual(visualCalls[0]?.input, {
    prompt: "Friendly mascot holding a clean estimate sheet.",
    overlayTitle: "Invoice Estimator",
    overlaySubtitle: "Built for small businesses",
    useMascotReference: true,
  });

  // Preview image renders via same-origin proxy and sibling edit on scene-2 is preserved.
  const previewImg = within(scene1Card).getByTestId("scene-visual-preview-scene-1") as HTMLImageElement;
  assert.equal(
    new URL(previewImg.src, window.location.href).pathname,
    `/api/videos/media/${GENERATED_SCENE_MEDIA_ID}`,
  );
  assert.equal(
    (within(screen.getByTestId("scene-card-1")).getByLabelText("Narration") as HTMLTextAreaElement).value,
    "Keep this unsaved narration edit on scene two.",
  );
  // Version badge advanced to v3 cleanly.
  screen.getByText("v3");

  // Saving storyboard now sends expectedVersion: 3 (no false 409) and includes scene-1 mediaId + scene-2 edit.
  await act(async () => {
    fireEvent.click(screen.getAllByRole("button", { name: "Save storyboard" })[0]);
  });

  assert.equal(savedPayloads.length, 1);
  assert.equal(savedPayloads[0]?.expectedVersion, 3);
  assert.equal(savedPayloads[0]?.scenes?.[0]?.generatedVisualMediaId, GENERATED_SCENE_MEDIA_ID);
  assert.equal(
    savedPayloads[0]?.scenes?.[1]?.narrationText,
    "Keep this unsaved narration edit on scene two.",
  );

  // Broken image fallback renders gracefully on image error.
  fireEvent.error(within(scene1Card).getByTestId("scene-visual-preview-scene-1"));
  within(scene1Card).getByTestId("scene-visual-preview-scene-1-fallback");
});

test("StoryboardEditor clears scene art back to brand-kit motion graphics and persists null on save", async () => {
  const EXISTING_MEDIA_ID = "13131313-1313-4131-8131-131313131313";
  const savedPayloads: UpsertVideoStoryboardInput[] = [];
  const board = makeStoryboard();
  board.scenes[0].generatedVisualMediaId = EXISTING_MEDIA_ID;

  renderEditor({
    initialStoryboard: board,
    onGenerateSceneVisual: async () => ({ ok: false, error: "not called" }),
    onSaveStoryboard: async (_projectId, payload) => {
      savedPayloads.push(payload);
      return {
        ok: true,
        storyboard: makeStoryboard({
          scenes: payload.scenes ?? [],
          version: payload.expectedVersion + 1,
        }),
      };
    },
  });

  const scene1Card = screen.getByTestId("scene-card-0");
  within(scene1Card).getByTestId("scene-visual-preview-scene-1");
  fireEvent.click(within(scene1Card).getByRole("button", { name: "Clear art" }));

  assert.equal(within(scene1Card).queryByTestId("scene-visual-preview-scene-1"), null);
  screen.getByText("Unsaved changes");

  await act(async () => {
    fireEvent.click(screen.getAllByRole("button", { name: "Save storyboard" })[0]);
  });

  assert.equal(savedPayloads.length, 1);
  assert.equal(savedPayloads[0]?.scenes?.[0]?.generatedVisualMediaId, null);
});

test("StoryboardEditor blocks inline copy hint violations before submitting and surfaces not_configured errors", async () => {
  let callCount = 0;
  renderEditor({
    initialStoryboard: makeStoryboard(),
    onGenerateSceneVisual: async () => {
      callCount += 1;
      return {
        ok: false,
        error: "Image generator provider is not configured for this environment.",
        code: "not_configured",
        status: 503,
      };
    },
  });

  const scene1Card = screen.getByTestId("scene-card-0");
  fireEvent.click(within(scene1Card).getByRole("button", { name: "Generate mascot scene art" }));
  const drawer = within(scene1Card).getByTestId("scene-visual-drawer-scene-1");

  // 1. Disallowed typographic dash (\u2014) is blocked locally before hitting the server action.
  fireEvent.change(within(drawer).getByLabelText("Scene overlay title"), {
    target: { value: `Invoice Estimator \u2014 Fast` },
  });
  await act(async () => {
    fireEvent.click(within(drawer).getByRole("button", { name: "Generate scene art" }));
  });
  assert.equal(callCount, 0);
  within(drawer).getByText(/long typographic dash/i);

  // 2. Disallowed shorthand abbreviation is blocked locally before hitting the server action.
  fireEvent.change(within(drawer).getByLabelText("Scene overlay title"), {
    target: { value: "Invoice Estimator" },
  });
  fireEvent.change(within(drawer).getByLabelText("Creative prompt"), {
    target: { value: "Built for local " + "SM" + "Bs." },
  });
  await act(async () => {
    fireEvent.click(within(drawer).getByRole("button", { name: "Generate scene art" }));
  });
  assert.equal(callCount, 0);
  within(drawer).getByText(/small businesses/i);

  // 3. Clean copy calls action and renders not_configured ErrorNote cleanly.
  fireEvent.change(within(drawer).getByLabelText("Creative prompt"), {
    target: { value: "Built for local small businesses." },
  });
  await act(async () => {
    fireEvent.click(within(drawer).getByRole("button", { name: "Generate scene art" }));
  });
  assert.equal(callCount, 1);
  within(drawer).getByText("Image generator provider is not configured for this environment.");
});

test("StoryboardEditor blocks scene art and thumbnail generation for demo workspaces and read-only viewers", () => {
  const EXISTING_MEDIA_ID = "14141414-1414-4141-8141-141414141414";
  const EXISTING_THUMB_ID = "15151515-1515-4151-8151-151515151515";
  const board = makeStoryboard();
  board.scenes[0].generatedVisualMediaId = EXISTING_MEDIA_ID;

  // Demo workspace editor: buttons are disabled and cannot open drawers.
  renderEditor({
    project: makeProject({ status: "demo_preview_only", thumbnailMediaId: EXISTING_THUMB_ID }),
    initialStoryboard: board,
    role: "editor",
    demo: true,
    onGenerateSceneVisual: async () => ({ ok: false, error: "must not be called" }),
    onGenerateThumbnail: async () => ({ ok: false, error: "must not be called" }),
  });

  const thumbBtn = screen.getByRole("button", { name: "Generate thumbnail" }) as HTMLButtonElement;
  assert.equal(thumbBtn.disabled, true);
  const scene1Card = screen.getByTestId("scene-card-0");
  const artBtn = within(scene1Card).getByRole("button", {
    name: "Generate mascot scene art",
  }) as HTMLButtonElement;
  assert.equal(artBtn.disabled, true);
  cleanup();

  // Read-only viewer: previews remain visible, while generation and Clear art buttons are hidden.
  renderEditor({
    project: makeProject({ thumbnailMediaId: EXISTING_THUMB_ID }),
    initialStoryboard: board,
    role: "viewer",
    onGenerateSceneVisual: async () => ({ ok: false, error: "must not be called" }),
    onGenerateThumbnail: async () => ({ ok: false, error: "must not be called" }),
  });

  assert.equal(screen.queryByRole("button", { name: "Generate thumbnail" }), null);
  assert.equal(screen.queryByRole("button", { name: "Generate mascot scene art" }), null);
  assert.equal(screen.queryByRole("button", { name: "Clear art" }), null);
  screen.getByTestId("project-thumbnail-preview");
  within(screen.getByTestId("scene-card-0")).getByTestId("scene-visual-preview-scene-1");
});

test("StoryboardEditor generates a 1280x720 thumbnail and notifies onThumbnailGenerated", async () => {
  const NEW_THUMB_ID = "16161616-1616-4161-8161-161616161616";
  const thumbCalls: Array<{ projectId: string; input: GenerateThumbnailInput | undefined }> = [];
  const notifiedIds: string[] = [];

  renderEditor({
    initialStoryboard: makeStoryboard({ title: "Automate Invoices in Minutes" }),
    onGenerateThumbnail: async (projectId, input) => {
      thumbCalls.push({ projectId, input });
      return {
        ok: true,
        thumbnail: {
          projectId,
          thumbnailMediaId: NEW_THUMB_ID,
          contentType: "image/png",
          provider: "google-imagen",
          projectVersion: 3,
          updatedAt: "2026-12-12T12:15:00Z",
        },
      };
    },
    onThumbnailGenerated: (mediaId) => {
      notifiedIds.push(mediaId);
    },
  });

  fireEvent.click(screen.getByRole("button", { name: "Generate thumbnail" }));
  const drawer = screen.getByTestId("thumbnail-generator-drawer");
  assert.equal(
    (within(drawer).getByLabelText("Thumbnail overlay title") as HTMLInputElement).value,
    "Automate Invoices in Minutes",
  );

  fireEvent.change(within(drawer).getByLabelText("Thumbnail overlay subtitle"), {
    target: { value: "For small businesses" },
  });

  await act(async () => {
    fireEvent.click(within(drawer).getByRole("button", { name: "Create thumbnail" }));
  });

  assert.equal(thumbCalls.length, 1);
  assert.deepEqual(thumbCalls[0], {
    projectId: PROJECT_ID,
    input: {
      overlayTitle: "Automate Invoices in Minutes",
      overlaySubtitle: "For small businesses",
      useMascotReference: true,
    },
  });
  assert.deepEqual(notifiedIds, [NEW_THUMB_ID]);
  const previewImg = screen.getByTestId("project-thumbnail-preview") as HTMLImageElement;
  assert.equal(
    new URL(previewImg.src, window.location.href).pathname,
    `/api/videos/media/${NEW_THUMB_ID}`,
  );
});

test("StoryboardEditor catches rejected scene art and thumbnail promises, shows inline ErrorNote, and clears spinners", async () => {
  renderEditor({
    initialStoryboard: makeStoryboard(),
    onGenerateSceneVisual: async () => {
      throw new Error("Network drop while generating scene art.");
    },
    onGenerateThumbnail: async () => {
      throw new Error("Upstream connection reset while generating thumbnail.");
    },
  });

  // 1) Rejected scene art promise surfaces inline ErrorNote and restores button state.
  const scene1Card = screen.getByTestId("scene-card-0");
  fireEvent.click(within(scene1Card).getByRole("button", { name: "Generate mascot scene art" }));
  const sceneDrawer = within(scene1Card).getByTestId("scene-visual-drawer-scene-1");

  await act(async () => {
    fireEvent.click(within(sceneDrawer).getByRole("button", { name: "Generate scene art" }));
  });

  within(sceneDrawer).getByText("Network drop while generating scene art.");
  const retrySceneBtn = within(sceneDrawer).getByRole("button", {
    name: "Generate scene art",
  }) as HTMLButtonElement;
  assert.equal(retrySceneBtn.disabled, false);

  // 2) Rejected thumbnail promise surfaces inline ErrorNote and restores button state.
  fireEvent.click(screen.getByRole("button", { name: "Generate thumbnail" }));
  const thumbDrawer = screen.getByTestId("thumbnail-generator-drawer");

  await act(async () => {
    fireEvent.click(within(thumbDrawer).getByRole("button", { name: "Create thumbnail" }));
  });

  within(thumbDrawer).getByText("Upstream connection reset while generating thumbnail.");
  const retryThumbBtn = within(thumbDrawer).getByRole("button", {
    name: "Create thumbnail",
  }) as HTMLButtonElement;
  assert.equal(retryThumbBtn.disabled, false);
});

test("StoryboardEditor resets cached scene visual drafts when reloading a storyboard", async () => {
  renderEditor({
    initialStoryboard: makeStoryboard({ version: 2 }),
    onGenerateSceneVisual: async () => ({ ok: false, error: "not called" }),
    onReloadStoryboard: async () => ({
      ok: true,
      storyboard: makeStoryboard({
        version: 3,
        scenes: [
          {
            sceneId: "scene-1",
            chapterTitle: "Fresh Reloaded Hook",
            narrationText: "Fresh narration.",
            visualPreset: "logo_intro",
            layers: [],
            titleOverlay: "Fresh Reloaded Overlay",
            generatedVisualMediaId: null,
            shortCandidate: false,
            shortHookHint: null,
            estimatedDurationMs: 5000,
          },
        ],
      }),
    }),
    onSaveStoryboard: async () => ({
      ok: false,
      conflict: true,
      error: "Version mismatch.",
      code: "conflict",
      status: 409,
    }),
  });

  const scene1Card = screen.getByTestId("scene-card-0");
  fireEvent.click(within(scene1Card).getByRole("button", { name: "Generate mascot scene art" }));
  const drawer = within(scene1Card).getByTestId("scene-visual-drawer-scene-1");
  fireEvent.change(within(drawer).getByLabelText("Creative prompt"), {
    target: { value: "Stale prompt from version two." },
  });

  // Trigger a conflict and reload latest storyboard -> scene visual draft must reset cleanly.
  await act(async () => {
    fireEvent.click(screen.getAllByRole("button", { name: "Save storyboard" })[0]);
  });
  const conflictBanner = screen.getByTestId("storyboard-conflict-banner");
  await act(async () => {
    fireEvent.click(within(conflictBanner).getByRole("button", { name: "Reload latest" }));
  });

  assert.equal(within(scene1Card).queryByTestId("scene-visual-drawer-scene-1"), null);
  fireEvent.click(within(scene1Card).getByRole("button", { name: "Generate mascot scene art" }));
  const freshDrawer = within(scene1Card).getByTestId("scene-visual-drawer-scene-1");
  assert.equal((within(freshDrawer).getByLabelText("Creative prompt") as HTMLTextAreaElement).value, "");
  assert.equal(
    (within(freshDrawer).getByLabelText("Scene overlay title") as HTMLInputElement).value,
    "Fresh Reloaded Overlay",
  );
});
