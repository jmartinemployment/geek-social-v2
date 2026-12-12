import "@/test/set-env";
import "@/test/dom";
import assert from "node:assert/strict";
import { after, afterEach, before, test } from "node:test";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { ToastProvider } from "@/components/Toaster";
import {
  YouTubeDraftModal,
  type CreateYouTubeDraftActionResult,
} from "@/components/videos/YouTubeDraftModal";
import type {
  CreateYouTubeDraftInput,
  VideoDraft,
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
const VIDEO_MEDIA_ID = "55555555-5555-4555-8555-555555555555";
const THUMB_MEDIA_ID = "66666666-6666-4666-8666-666666666666";
const DRAFT_ID = "88888888-8888-4888-8888-888888888888";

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
    longFormMediaId: VIDEO_MEDIA_ID,
    thumbnailMediaId: THUMB_MEDIA_ID,
    durationMs: 125_000,
    localProjectPath: "/Volumes/Seagate/concat/northstar/invoice-estimator/project.concat",
    youTubeDraftId: null,
    youTubePostId: null,
    youTubeUrl: null,
    createdByUserId: "user-1",
    createdAt: "2026-12-10T10:00:00Z",
    updatedAt: "2026-12-10T12:00:00Z",
    ...change,
  };
}

function makeStoryboard(change: Partial<VideoStoryboard> = {}): VideoStoryboard {
  return {
    id: "33333333-3333-4333-8333-333333333333",
    workspaceId: WORKSPACE_ID,
    videoProjectId: PROJECT_ID,
    title: "How Invoice Estimator Saves Hours Each Week",
    description: "Walkthrough of our invoice estimator for small businesses.",
    tags: ["invoices", "small businesses"],
    voiceId: "am_mark",
    canvasColor: "#14213D",
    aspectRatio: "16:9",
    fps: 24,
    scenes: [],
    guardrailReport: {
      passed: true,
      errorCount: 0,
      warningCount: 0,
      issues: [],
    },
    version: 3,
    updatedAt: "2026-12-10T11:30:00Z",
    ...change,
  };
}

function makeDraft(change: Partial<VideoDraft> = {}): VideoDraft {
  return {
    id: DRAFT_ID,
    workspaceId: WORKSPACE_ID,
    runId: null,
    method: "geek_video",
    platform: "youtube",
    postType: "video_long_form",
    title: "How Invoice Estimator Saves Hours Each Week",
    bodyText: "Walkthrough of our invoice estimator for small businesses.",
    mediaId: VIDEO_MEDIA_ID,
    createdAt: "2026-12-10T12:10:00Z",
    updatedAt: "2026-12-10T12:10:00Z",
    sourceVideoProjectId: PROJECT_ID,
    awaitingYouTubeUrl: false,
    ...change,
  };
}

function renderModal(options: {
  project?: VideoProject;
  storyboard?: VideoStoryboard | null;
  role?: string;
  demo?: boolean;
  onCreateYouTubeDraft?: (
    projectId: string,
    input: CreateYouTubeDraftInput,
  ) => Promise<CreateYouTubeDraftActionResult>;
  onDraftCreated?: (draft: VideoDraft) => void;
} = {}) {
  return render(
    <ToastProvider>
      <YouTubeDraftModal
        project={options.project ?? makeProject()}
        storyboard={options.storyboard === undefined ? makeStoryboard() : options.storyboard}
        role={options.role ?? "owner"}
        demo={options.demo ?? false}
        onCreateYouTubeDraft={
          options.onCreateYouTubeDraft ?? (async () => ({ ok: true, draft: makeDraft() }))
        }
        onDraftCreated={options.onDraftCreated}
      />
    </ToastProvider>,
  );
}

test("trigger is disabled before render completes and links to /planner when a YouTube draft already exists", () => {
  renderModal({
    project: makeProject({ longFormMediaId: null, status: "storyboard_ready" }),
  });

  const trigger = screen.getByRole("button", { name: "Create YouTube draft" }) as HTMLButtonElement;
  assert.equal(trigger.disabled, true);
  screen.getByText(/Render the long-form video before creating a YouTube draft/i);
  cleanup();

  renderModal({
    project: makeProject({ youTubeDraftId: DRAFT_ID }),
  });

  const plannerLink = screen.getByRole("link", { name: /Open in Calendar/i });
  assert.equal(plannerLink.getAttribute("href"), "/planner");
});

test("keeps submit disabled until privacy, madeForKids, and alteredContent are all explicitly selected, shows 1,600-unit quota note, and submits exact disclosures", async () => {
  const submitted: Array<{ projectId: string; input: CreateYouTubeDraftInput }> = [];
  const createdDrafts: VideoDraft[] = [];

  renderModal({
    onCreateYouTubeDraft: async (projectId, input) => {
      submitted.push({ projectId, input });
      return { ok: true, draft: makeDraft({ title: input.title ?? null }) };
    },
    onDraftCreated: (draft) => {
      createdDrafts.push(draft);
    },
  });

  fireEvent.click(screen.getByRole("button", { name: "Create YouTube draft" }));

  const dialog = screen.getByRole("dialog");
  assert.equal(dialog.getAttribute("aria-modal"), "true");

  // Pre-filled metadata from storyboard.
  const titleInput = within(dialog).getByLabelText(/YouTube title/i) as HTMLInputElement;
  assert.equal(titleInput.value, "How Invoice Estimator Saves Hours Each Week");
  within(dialog).getByText(/43\s*\/\s*100/);

  const descriptionInput = within(dialog).getByLabelText("Description") as HTMLTextAreaElement;
  assert.equal(descriptionInput.value, "Walkthrough of our invoice estimator for small businesses.");

  const tagsInput = within(dialog).getByLabelText("Tags") as HTMLInputElement;
  assert.equal(tagsInput.value, "invoices, small businesses");

  // Quota guidance clearly shown.
  within(dialog).getByText(/1,600/);
  within(dialog).getByText(/50/);

  // None of the three disclosures are pre-selected.
  for (const radio of within(dialog).getAllByRole("radio") as HTMLInputElement[]) {
    assert.equal(radio.checked, false, `expected radio ${radio.value} to start unchecked`);
  }

  const submitButton = within(dialog).getByRole("button", {
    name: "Create YouTube draft",
  }) as HTMLButtonElement;
  assert.equal(submitButton.disabled, true);

  // Pick only privacy -> still disabled.
  fireEvent.click(within(dialog).getByLabelText("Unlisted"));
  assert.equal(submitButton.disabled, true);

  // Pick privacy + madeForKids -> still disabled.
  fireEvent.click(within(dialog).getByLabelText("No, not made for kids"));
  assert.equal(submitButton.disabled, true);

  // Pick alteredContent -> now enabled.
  fireEvent.click(within(dialog).getByLabelText("Yes, includes synthetic or altered content"));
  assert.equal(submitButton.disabled, false);

  // Clearing title re-disables submit.
  fireEvent.change(titleInput, { target: { value: "   " } });
  assert.equal(submitButton.disabled, true);

  // Enter updated metadata and submit.
  fireEvent.change(titleInput, { target: { value: "Invoice Estimator Demo for Small Businesses" } });
  fireEvent.change(descriptionInput, {
    target: { value: "Full walkthrough with step-by-step setup." },
  });
  fireEvent.change(tagsInput, { target: { value: "invoices, small businesses, quotes" } });
  assert.equal(submitButton.disabled, false);

  await act(async () => {
    fireEvent.click(submitButton);
  });

  assert.equal(submitted.length, 1);
  assert.equal(submitted[0].projectId, PROJECT_ID);
  assert.deepEqual(submitted[0].input, {
    privacy: "unlisted",
    madeForKids: false,
    alteredContent: true,
    title: "Invoice Estimator Demo for Small Businesses",
    description: "Full walkthrough with step-by-step setup.",
    tags: ["invoices", "small businesses", "quotes"],
    thumbnailMediaId: THUMB_MEDIA_ID,
  });
  assert.equal(createdDrafts.length, 1);

  const plannerLink = within(dialog).getByRole("link", { name: "Open in Calendar to schedule" });
  assert.equal(plannerLink.getAttribute("href"), "/planner");
});

test("closes modal on Escape key and displays role=alert on server error without losing form state", async () => {
  renderModal({
    onCreateYouTubeDraft: async () => ({
      ok: false,
      error: "YouTube draft creation was refused because quota is exhausted.",
      code: "quota_exceeded",
      status: 429,
    }),
  });

  fireEvent.click(screen.getByRole("button", { name: "Create YouTube draft" }));
  const dialog = screen.getByRole("dialog");

  fireEvent.click(within(dialog).getByLabelText("Private"));
  fireEvent.click(within(dialog).getByLabelText("Yes, made for kids"));
  fireEvent.click(within(dialog).getByLabelText("No, no synthetic or altered content"));

  await act(async () => {
    fireEvent.click(within(dialog).getByRole("button", { name: "Create YouTube draft" }));
  });

  const alert = within(dialog).getByRole("alert");
  within(alert).getByText("YouTube draft creation was refused because quota is exhausted.");

  // Escape closes the modal cleanly.
  fireEvent.keyDown(window, { key: "Escape" });
  assert.equal(screen.queryByRole("dialog"), null);
});

test("hides create button for read-only roles and disables trigger in demo workspaces", () => {
  renderModal({ role: "reviewer" });
  assert.equal(screen.queryByRole("button", { name: "Create YouTube draft" }), null);
  cleanup();

  renderModal({ role: "owner", demo: true });
  const trigger = screen.getByRole("button", { name: "Create YouTube draft" }) as HTMLButtonElement;
  assert.equal(trigger.disabled, true);
});

test("disables submit with inline message when YouTube title exceeds 100 characters and blocks unsafe youTubeUrl hrefs", () => {
  // Unsafe javascript: URL must not render an anchor link.
  renderModal({
    project: makeProject({ youTubeUrl: "javascript:alert(1)" }),
  });
  assert.equal(screen.queryByRole("link", { name: "Published on YouTube" }), null);
  cleanup();

  // Safe https: URL renders Published on YouTube link.
  renderModal({
    project: makeProject({ youTubeUrl: "https://www.youtube.com/watch?v=dQw4w9WgXcQ" }),
  });
  const ytLink = screen.getByRole("link", { name: "Published on YouTube" });
  assert.equal(ytLink.getAttribute("href"), "https://www.youtube.com/watch?v=dQw4w9WgXcQ");

  fireEvent.click(screen.getByRole("button", { name: "Create YouTube draft" }));
  const dialog = screen.getByRole("dialog");

  fireEvent.click(within(dialog).getByLabelText("Public"));
  fireEvent.click(within(dialog).getByLabelText("No, not made for kids"));
  fireEvent.click(within(dialog).getByLabelText("No, no synthetic or altered content"));

  const titleInput = within(dialog).getByLabelText(/YouTube title/i) as HTMLInputElement;
  const submitButton = within(dialog).getByRole("button", {
    name: "Create YouTube draft",
  }) as HTMLButtonElement;
  assert.equal(submitButton.disabled, false);

  // 101-character title disables submit and displays clear inline message.
  fireEvent.change(titleInput, { target: { value: "A".repeat(101) } });
  assert.equal(submitButton.disabled, true);
  within(dialog).getByText(/100 characters or fewer/i);

  // Leading/trailing whitespace does not inflate the trimmed counter past 100.
  fireEvent.change(titleInput, { target: { value: `  ${"A".repeat(100)}  ` } });
  assert.equal(submitButton.disabled, false);
  within(dialog).getByText("100/100 characters");
  assert.equal(within(dialog).queryByText("104/100 characters"), null);

  // Exactly 100 characters re-enables submit.
  fireEvent.change(titleInput, { target: { value: "A".repeat(100) } });
  assert.equal(submitButton.disabled, false);
});
