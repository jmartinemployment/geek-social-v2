import "@/test/set-env";
import "@/test/dom";
import assert from "node:assert/strict";
import { after, afterEach, before, test } from "node:test";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { ToastProvider } from "@/components/Toaster";
import {
  ShortDraftsModal,
  type CreateShortDraftsActionResult,
} from "@/components/videos/ShortDraftsModal";
import type {
  CreateShortDraftsInput,
  VideoDraft,
  VideoProject,
  VideoShort,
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
const SHORT_ID = "aaaaaaa1-aaaa-4aaa-8aaa-aaaaaaaaaaa1";
const OUTPUT_MEDIA_ID = "55555555-5555-4555-8555-555555555555";
const SHORT_THUMB_ID = "66666666-6666-4666-8666-666666666666";
const PROJECT_THUMB_ID = "77777777-7777-4777-8777-777777777777";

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
    longFormMediaId: "44444444-4444-4444-8444-444444444444",
    thumbnailMediaId: PROJECT_THUMB_ID,
    durationMs: 120_000,
    localProjectPath: "/Users/render/concat/invoice-estimator",
    youTubeDraftId: null,
    youTubePostId: null,
    youTubeUrl: null,
    createdByUserId: "user-1",
    createdAt: "2026-12-10T10:00:00Z",
    updatedAt: "2026-12-10T12:00:00Z",
    ...change,
  };
}

function makeShort(change: Partial<VideoShort> = {}): VideoShort {
  return {
    id: SHORT_ID,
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
    localProjectPath: "/Users/render/concat/short-1",
    outputMediaId: OUTPUT_MEDIA_ID,
    thumbnailMediaId: SHORT_THUMB_ID,
    status: "rendered",
    createdAt: "2026-12-10T11:10:00Z",
    updatedAt: "2026-12-10T11:30:00Z",
    ...change,
  };
}

function makeDraft(change: Partial<VideoDraft> = {}): VideoDraft {
  return {
    id: "88888888-8888-4888-8888-888888888881",
    workspaceId: WORKSPACE_ID,
    runId: null,
    method: "geek_video",
    platform: "linkedin",
    postType: "short_video",
    title: "Fast Invoice Quotes",
    bodyText: "Cut invoice estimate time for small businesses.",
    mediaId: OUTPUT_MEDIA_ID,
    createdAt: "2026-12-10T12:15:00Z",
    updatedAt: "2026-12-10T12:15:00Z",
    linkUrl: null,
    sourceVideoProjectId: PROJECT_ID,
    awaitingYouTubeUrl: true,
    ...change,
  };
}

function renderModal(options: {
  project?: VideoProject;
  short?: VideoShort;
  role?: string;
  demo?: boolean;
  onCreateShortDrafts?: (
    projectId: string,
    shortId: string,
    input?: CreateShortDraftsInput,
  ) => Promise<CreateShortDraftsActionResult>;
  onDraftsCreated?: (drafts: VideoDraft[]) => void;
} = {}) {
  return render(
    <ToastProvider>
      <ShortDraftsModal
        project={options.project ?? makeProject()}
        short={options.short ?? makeShort()}
        role={options.role ?? "owner"}
        demo={options.demo ?? false}
        onCreateShortDrafts={
          options.onCreateShortDrafts ??
          (async () => ({
            ok: true,
            drafts: [makeDraft()],
          }))
        }
        onDraftsCreated={options.onDraftsCreated}
      />
    </ToastProvider>,
  );
}

test("selects all 4 platforms by default, disables GBP without thumbnail, and disables video platforms without outputMediaId", () => {
  // 1) Video + thumbnail present -> all 4 platforms eligible and checked by default.
  renderModal();
  fireEvent.click(screen.getByRole("button", { name: "Send to Planner" }));

  const dialog = screen.getByRole("dialog");
  assert.equal(dialog.getAttribute("aria-modal"), "true");

  for (const label of ["LinkedIn", "Facebook", "Instagram", "Google Business Profile"]) {
    const checkbox = within(dialog).getByRole("checkbox", { name: label }) as HTMLInputElement;
    assert.equal(checkbox.disabled, false, `expected ${label} to be enabled`);
    assert.equal(checkbox.checked, true, `expected ${label} to be checked by default`);
  }
  cleanup();

  // 2) No short or project thumbnail -> GBP disabled with explanation, 3 video platforms checked.
  renderModal({
    project: makeProject({ thumbnailMediaId: null }),
    short: makeShort({ thumbnailMediaId: null }),
  });
  fireEvent.click(screen.getByRole("button", { name: "Send to Planner" }));
  const noThumbDialog = screen.getByRole("dialog");

  for (const label of ["LinkedIn", "Facebook", "Instagram"]) {
    const checkbox = within(noThumbDialog).getByRole("checkbox", { name: label }) as HTMLInputElement;
    assert.equal(checkbox.disabled, false);
    assert.equal(checkbox.checked, true);
  }
  const gbpCheckbox = within(noThumbDialog).getByRole("checkbox", {
    name: "Google Business Profile",
  }) as HTMLInputElement;
  assert.equal(gbpCheckbox.disabled, true);
  assert.equal(gbpCheckbox.checked, false);
  within(noThumbDialog).getByText(
    /Generate a Short thumbnail or project thumbnail before creating a Google Business Profile draft/i,
  );
  cleanup();

  // 3) No outputMediaId but project thumbnail present -> video platforms disabled, GBP enabled and checked.
  renderModal({
    project: makeProject({ thumbnailMediaId: PROJECT_THUMB_ID }),
    short: makeShort({ outputMediaId: null, thumbnailMediaId: null }),
  });
  const triggerWithThumbOnly = screen.getByRole("button", {
    name: "Send to Planner",
  }) as HTMLButtonElement;
  assert.equal(triggerWithThumbOnly.disabled, false);
  fireEvent.click(triggerWithThumbOnly);

  const thumbOnlyDialog = screen.getByRole("dialog");
  for (const label of ["LinkedIn", "Facebook", "Instagram"]) {
    const checkbox = within(thumbOnlyDialog).getByRole("checkbox", { name: label }) as HTMLInputElement;
    assert.equal(checkbox.disabled, true);
    assert.equal(checkbox.checked, false);
  }
  const gbpOnlyCheckbox = within(thumbOnlyDialog).getByRole("checkbox", {
    name: "Google Business Profile",
  }) as HTMLInputElement;
  assert.equal(gbpOnlyCheckbox.disabled, false);
  assert.equal(gbpOnlyCheckbox.checked, true);
  within(thumbOnlyDialog).getByText(/exported MP4 is available for LinkedIn/i);
  cleanup();

  // 4) Neither video nor thumbnail -> trigger button disabled.
  renderModal({
    project: makeProject({ thumbnailMediaId: null }),
    short: makeShort({ outputMediaId: null, thumbnailMediaId: null }),
  });
  const disabledTrigger = screen.getByRole("button", {
    name: "Send to Planner",
  }) as HTMLButtonElement;
  assert.equal(disabledTrigger.disabled, true);
  cleanup();

  // 5) Read-only roles hide the trigger completely.
  for (const role of ["reviewer", "client_guest"] as const) {
    renderModal({ role });
    assert.equal(screen.queryByRole("button", { name: "Send to Planner" }), null);
    cleanup();
  }
});

test("shows awaiting YouTube URL amber banner when project.youTubeUrl is null and green ready notice when set", () => {
  // 1) No YouTube URL yet.
  renderModal({ project: makeProject({ youTubeUrl: null }) });
  fireEvent.click(screen.getByRole("button", { name: "Send to Planner" }));

  const awaitingNotice = screen.getByTestId("short-drafts-awaiting-youtube-notice");
  within(awaitingNotice).getByText(/Awaiting YouTube URL/i);
  within(awaitingNotice).getByText(/Instagram Reels do not require a URL/i);
  assert.equal(screen.queryByTestId("short-drafts-youtube-ready-notice"), null);
  cleanup();

  // 2) Unsafe javascript: URL is treated as missing (never linked).
  renderModal({ project: makeProject({ youTubeUrl: "javascript:alert(1)" }) });
  fireEvent.click(screen.getByRole("button", { name: "Send to Planner" }));
  screen.getByTestId("short-drafts-awaiting-youtube-notice");
  assert.equal(screen.queryByTestId("short-drafts-youtube-ready-notice"), null);
  cleanup();

  // 3) Valid https YouTube watch URL shows green ready notice with link and destinations.
  const watchUrl = "https://www.youtube.com/watch?v=dQw4w9WgXcQ";
  renderModal({ project: makeProject({ youTubeUrl: watchUrl }) });
  fireEvent.click(screen.getByRole("button", { name: "Send to Planner" }));

  const readyNotice = screen.getByTestId("short-drafts-youtube-ready-notice");
  const link = within(readyNotice).getByRole("link", { name: watchUrl });
  assert.equal(link.getAttribute("href"), watchUrl);
  within(readyNotice).getByText(/LinkedIn first comment/i);
  within(readyNotice).getByText(/LEARN_MORE/i);
  assert.equal(screen.queryByTestId("short-drafts-awaiting-youtube-notice"), null);
});

test("blocks submission with live copy guardrail warnings for em dashes, en dashes, and business abbreviation", () => {
  renderModal();
  fireEvent.click(screen.getByRole("button", { name: "Send to Planner" }));

  const dialog = screen.getByRole("dialog");
  const submitButton = within(dialog).getByRole("button", {
    name: /Create 4 Planner drafts/i,
  }) as HTMLButtonElement;
  assert.equal(submitButton.disabled, false);

  // Trigger em dash + business abbreviation in shared CTA.
  const ctaInput = within(dialog).getByLabelText("Shared call to action (optional)") as HTMLInputElement;
  fireEvent.change(ctaInput, {
    target: { value: `Built for SMBs \u2014 try it now` },
  });

  assert.equal(submitButton.disabled, true);
  const ctaWarning = within(dialog).getByTestId("short-drafts-cta-copy-warning");
  within(ctaWarning).getByText(/Avoid em dashes/i);
  within(ctaWarning).getByText(/Write "small businesses" in full/i);
  within(dialog).getByTestId("short-drafts-copy-guardrail-warning");

  // Clean CTA -> re-enables submit.
  fireEvent.change(ctaInput, {
    target: { value: "Built for small businesses, try it now" },
  });
  assert.equal(submitButton.disabled, false);
  assert.equal(within(dialog).queryByTestId("short-drafts-copy-guardrail-warning"), null);

  // Expand per-platform captions and trigger en dash in LinkedIn override.
  fireEvent.click(within(dialog).getByRole("button", { name: /Customize per-platform captions/i }));
  const linkedinCaption = within(dialog).getByLabelText("LinkedIn caption override") as HTMLTextAreaElement;
  fireEvent.change(linkedinCaption, {
    target: { value: `Save 3\u20135 hours every week` },
  });

  assert.equal(submitButton.disabled, true);
  const linkedinWarning = within(dialog).getByTestId("short-drafts-caption-warning-linkedin");
  within(linkedinWarning).getByText(/Avoid en dashes/i);

  // Unchecking LinkedIn removes it from active violations and re-enables submit for remaining 3 platforms.
  fireEvent.click(within(dialog).getByRole("checkbox", { name: "LinkedIn" }));
  const submitThreeButton = within(dialog).getByRole("button", {
    name: /Create 3 Planner drafts/i,
  }) as HTMLButtonElement;
  assert.equal(submitThreeButton.disabled, false);
});

test("submits selected platforms, CTA, and non-empty caption overrides, and displays created drafts with Awaiting YouTube URL badges and /planner?view=list link", async () => {
  const calls: Array<{
    projectId: string;
    shortId: string;
    input?: CreateShortDraftsInput;
  }> = [];
  const callbackDrafts: VideoDraft[][] = [];

  renderModal({
    onCreateShortDrafts: async (projectId, shortId, input) => {
      calls.push({ projectId, shortId, input });
      return {
        ok: true,
        drafts: [
          makeDraft({
            id: "draft-li",
            platform: "linkedin",
            postType: "short_video",
            bodyText: "Custom LinkedIn walkthrough for small businesses.",
            awaitingYouTubeUrl: true,
          }),
          makeDraft({
            id: "draft-ig",
            platform: "instagram",
            postType: "short_video",
            bodyText: "Link in bio for the full walkthrough.",
            linkUrl: null,
            awaitingYouTubeUrl: false,
          }),
          makeDraft({
            id: "draft-gbp",
            platform: "google_business",
            postType: "graphic",
            bodyText: "See how fast quoting gets with our estimator.",
            awaitingYouTubeUrl: true,
          }),
        ],
      };
    },
    onDraftsCreated: (drafts) => {
      callbackDrafts.push(drafts);
    },
  });

  fireEvent.click(screen.getByRole("button", { name: "Send to Planner" }));
  const dialog = screen.getByRole("dialog");

  // CTA is pre-filled from short.ctaText.
  const ctaInput = within(dialog).getByLabelText("Shared call to action (optional)") as HTMLInputElement;
  assert.equal(ctaInput.value, "Try the free estimator");

  // Uncheck Facebook so only LinkedIn, Instagram, and Google Business Profile are submitted.
  fireEvent.click(within(dialog).getByRole("checkbox", { name: "Facebook" }));

  // Update CTA and add a caption override only for LinkedIn (leaving Instagram and GBP blank).
  fireEvent.change(ctaInput, { target: { value: "  Watch the full walkthrough  " } });
  fireEvent.click(within(dialog).getByRole("button", { name: /Customize per-platform captions/i }));
  fireEvent.change(within(dialog).getByLabelText("LinkedIn caption override"), {
    target: { value: "  Custom LinkedIn walkthrough for small businesses.  " },
  });

  await act(async () => {
    fireEvent.click(within(dialog).getByRole("button", { name: "Create 3 Planner drafts" }));
  });

  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0], {
    projectId: PROJECT_ID,
    shortId: SHORT_ID,
    input: {
      platforms: ["linkedin", "instagram", "google_business"],
      ctaText: "Watch the full walkthrough",
      captions: {
        linkedin: "Custom LinkedIn walkthrough for small businesses.",
      },
    },
  });
  assert.equal(callbackDrafts.length, 1);
  assert.equal(callbackDrafts[0].length, 3);

  const summary = within(dialog).getByTestId("short-drafts-success-summary");
  within(summary).getByText(/Created 3 Planner drafts for Fast Invoice Quotes/i);

  const liCard = within(summary).getByTestId("created-short-draft-linkedin");
  within(liCard).getByText("LinkedIn");
  within(liCard).getByText("Short video");
  within(liCard).getByText("Awaiting YouTube URL");

  const igCard = within(summary).getByTestId("created-short-draft-instagram");
  within(igCard).getByText("Instagram");
  within(igCard).getByText("Reel (short video)");
  within(igCard).getByText("Ready to schedule");
  assert.equal(within(igCard).queryByText("Awaiting YouTube URL"), null);

  const gbpCard = within(summary).getByTestId("created-short-draft-google_business");
  within(gbpCard).getByText("Google Business Profile");
  within(gbpCard).getByText("Thumbnail graphic");
  within(gbpCard).getByText("Awaiting YouTube URL");

  const plannerLink = within(summary).getByRole("link", { name: "Open Planner" });
  assert.equal(plannerLink.getAttribute("href"), "/planner?view=list");
});

test("omits empty ctaText and empty captions from payload so backend generates grounded platform copy", async () => {
  const calls: Array<CreateShortDraftsInput | undefined> = [];

  renderModal({
    short: makeShort({ ctaText: null }),
    onCreateShortDrafts: async (_projectId, _shortId, input) => {
      calls.push(input);
      return { ok: true, drafts: [makeDraft()] };
    },
  });

  fireEvent.click(screen.getByRole("button", { name: "Send to Planner" }));
  const dialog = screen.getByRole("dialog");

  await act(async () => {
    fireEvent.click(within(dialog).getByRole("button", { name: "Create 4 Planner drafts" }));
  });

  assert.deepEqual(calls, [
    {
      platforms: ["linkedin", "facebook", "instagram", "google_business"],
    },
  ]);
});

test("handles demo blocking, demo_preview_only server refusal, 400 copy guardrail, 409 missing media, and Escape close", async () => {
  // 1) Client-side demo prop disables trigger.
  renderModal({ demo: true });
  const demoTrigger = screen.getByRole("button", { name: "Send to Planner" }) as HTMLButtonElement;
  assert.equal(demoTrigger.disabled, true);
  cleanup();

  // 2) Server-side 400 copy guardrail refusal preserves inputs and displays role="alert".
  renderModal({
    onCreateShortDrafts: async () => ({
      ok: false,
      error: "COPY_GUARDRAIL_BLOCKED: Remove disallowed phrasing before creating drafts.",
      code: "copy_guardrail_blocked",
      status: 400,
    }),
  });
  fireEvent.click(screen.getByRole("button", { name: "Send to Planner" }));
  const dialog400 = screen.getByRole("dialog");
  await act(async () => {
    fireEvent.click(within(dialog400).getByRole("button", { name: "Create 4 Planner drafts" }));
  });
  const alert400 = within(dialog400).getByRole("alert");
  within(alert400).getByText(/COPY_GUARDRAIL_BLOCKED/);
  cleanup();

  // 3) Server-side 409 missing-media refusal shows role="alert" cleanly.
  renderModal({
    onCreateShortDrafts: async () => ({
      ok: false,
      error: "Render media for this Short is no longer available.",
      code: "missing_media",
      status: 409,
    }),
  });
  fireEvent.click(screen.getByRole("button", { name: "Send to Planner" }));
  const dialog409 = screen.getByRole("dialog");
  await act(async () => {
    fireEvent.click(within(dialog409).getByRole("button", { name: "Create 4 Planner drafts" }));
  });
  const alert409 = within(dialog409).getByRole("alert");
  within(alert409).getByText("Render media for this Short is no longer available.");
  cleanup();

  // 4) Server-side demo_preview_only refusal locks submit and shows demo banner, Escape closes modal.
  renderModal({
    onCreateShortDrafts: async () => ({
      ok: false,
      error: "Demo workspaces cannot create live Planner drafts.",
      code: "demo_preview_only",
      status: 403,
    }),
  });
  fireEvent.click(screen.getByRole("button", { name: "Send to Planner" }));
  const dialogDemo = screen.getByRole("dialog");
  await act(async () => {
    fireEvent.click(within(dialogDemo).getByRole("button", { name: "Create 4 Planner drafts" }));
  });
  within(dialogDemo).getByTestId("short-drafts-demo-banner");
  within(dialogDemo).getByRole("alert");
  const lockedSubmit = within(dialogDemo).getByRole("button", {
    name: "Create 4 Planner drafts",
  }) as HTMLButtonElement;
  assert.equal(lockedSubmit.disabled, true);

  fireEvent.keyDown(window, { key: "Escape" });
  assert.equal(screen.queryByRole("dialog"), null);
});
