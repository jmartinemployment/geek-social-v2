import "@/test/set-env";
import "@/test/dom";
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { LIST_PAGE_SIZE, PlannerListBoard } from "@/app/(app)/planner/PlannerListBoard";
import type { Scheduling } from "@/app/(app)/planner/ScheduleControls";
import { ToastProvider } from "@/components/Toaster";
import type { AgentRunDraft } from "@/lib/geekapi/runs/types";

afterEach(cleanup);

const SCHEDULING: Scheduling = { ok: true, accounts: [] };

const makeDraft = (index: number, overrides: Partial<AgentRunDraft> = {}): AgentRunDraft => ({
  id: `draft-${index}`,
  workspaceId: "ws-1",
  runId: "run-1",
  method: "repurpose",
  platform: index % 2 === 0 ? "google_business" : "facebook",
  postType: "graphic",
  title: `Draft headline ${index}`,
  bodyText: `Caption body number ${index} for testing compact list rendering.`,
  mediaId: `media-${index}`,
  carouselSlides: null,
  hashtags: null,
  createdAt: "2026-12-11T12:00:00Z",
  updatedAt: "2026-12-11T12:00:00Z",
  linkUrl: null,
  ...overrides,
});

test("PlannerListBoard defaults to compact rows paginated at 20 per page, filters cleanly, and expands a row on demand", () => {
  const drafts = Array.from({ length: 25 }, (_, i) => makeDraft(i + 1));
  render(
    <ToastProvider>
      <PlannerListBoard drafts={drafts} postsByDraft={{}} scheduling={SCHEDULING} empty="No drafts." />
    </ToastProvider>,
  );

  // Page 1 shows 1-20 of 25 drafts in Compact mode.
  assert.equal(screen.getByRole("button", { name: "Compact" }).getAttribute("aria-pressed"), "true");
  assert.ok(screen.getAllByText(`Showing 1-${LIST_PAGE_SIZE} of 25 drafts`).length >= 1);
  screen.getByText("Draft headline 1");
  assert.equal(screen.queryByText("Draft headline 25"), null);

  // Moving to Page 2 shows items 21-25.
  fireEvent.click(screen.getAllByRole("button", { name: "Next" })[0]);
  screen.getByText("Draft headline 25");
  assert.equal(screen.queryByText("Draft headline 1"), null);

  // Filtering by platform resets to Page 1 and narrows results.
  fireEvent.change(screen.getByRole("combobox", { name: "Filter by platform" }), { target: { value: "google_business" } });
  screen.getByText("Draft headline 2");
  assert.equal(screen.queryByText("Draft headline 1"), null);

  // Expanding a compact row reveals its full DraftCard actions.
  fireEvent.click(screen.getAllByRole("button", { name: "Schedule / Details" })[0]);
  screen.getByRole("button", { name: "Copy" });
  screen.getByRole("button", { name: "Hide" });
});

test("PlannerListBoard lets the user jump straight into Edit from a compact row", () => {
  const editable = makeDraft(1, {
    postType: "authority_post",
    platform: "linkedin",
    mediaId: null,
    title: "Spreadsheet chaos",
  });
  render(
    <ToastProvider>
      <PlannerListBoard drafts={[editable]} postsByDraft={{}} scheduling={SCHEDULING} empty="No drafts." />
    </ToastProvider>,
  );

  fireEvent.click(screen.getByRole("button", { name: "Edit" }));
  assert.equal((screen.getByLabelText("Title") as HTMLInputElement).value, "Spreadsheet chaos");
  screen.getByRole("button", { name: "Save changes" });
});

test("PlannerListBoard displays Awaiting YouTube URL badge on compact rows and filters by awaiting_youtube_url status", () => {
  const awaitingShort = makeDraft(1, {
    platform: "linkedin",
    postType: "short_video",
    title: "Blocked Short draft",
    mediaId: "short-mp4-1",
    sourceVideoProjectId: "vid-proj-11",
    awaitingYouTubeUrl: true,
  });
  const readyShort = makeDraft(2, {
    platform: "linkedin",
    postType: "short_video",
    title: "Ready Short draft",
    mediaId: "short-mp4-2",
    sourceVideoProjectId: "vid-proj-11",
    awaitingYouTubeUrl: false,
  });

  render(
    <ToastProvider>
      <PlannerListBoard drafts={[awaitingShort, readyShort]} postsByDraft={{}} scheduling={SCHEDULING} empty="No drafts." />
    </ToastProvider>,
  );

  // Both drafts appear initially, with exactly one Awaiting YouTube URL badge in the compact list.
  screen.getByText("Blocked Short draft");
  screen.getByText("Ready Short draft");
  assert.equal(screen.getAllByText("Awaiting YouTube URL").length, 2); // 1 badge + 1 select option

  // Selecting the awaiting_youtube_url filter narrows results to blocked Short drafts only.
  fireEvent.change(screen.getByRole("combobox", { name: "Filter by status" }), {
    target: { value: "awaiting_youtube_url" },
  });
  screen.getByText("Blocked Short draft");
  assert.equal(screen.queryByText("Ready Short draft"), null);

  // Expanding the blocked compact row reveals the full DraftCard with its Source video link.
  fireEvent.click(screen.getByRole("button", { name: "Schedule / Details" }));
  assert.equal(screen.getByRole("link", { name: "Source video" }).getAttribute("href"), "/videos/vid-proj-11");
});
