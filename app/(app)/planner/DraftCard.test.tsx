import "@/test/set-env";
import "@/test/dom";
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { copyText, DraftCard } from "@/app/(app)/planner/DraftCard";
import type { Scheduling } from "@/app/(app)/planner/ScheduleControls";
import { ToastProvider } from "@/components/Toaster";
import type { Post, SocialAccount } from "@/lib/geekapi/publishing/types";
import type { AgentRunDraft } from "@/lib/geekapi/runs/types";

afterEach(cleanup);

const LINK = "https://juniperledger.example/blog/five-day-close";
const CTA_LINK = "https://juniperledger.example/books-review";

const account = (platform: string): SocialAccount => ({
  id: `acc-${platform}`,
  workspaceId: "ws-1",
  platform,
  platformAccountId: `${platform}-1`,
  displayName: "Juniper Ledger",
  canRenew: true,
  accessExpiresAt: null,
  refreshExpiresAt: null,
  status: "connected",
  statusReason: null,
  connectedAt: "2026-12-01T00:00:00Z",
  updatedAt: "2026-12-01T00:00:00Z",
  demo: true,
});

const SCHEDULING: Scheduling = { ok: true, accounts: [account("facebook"), account("instagram"), account("linkedin_organization")] };

const draft = (change: Partial<AgentRunDraft>): AgentRunDraft => ({
  id: "draft-1",
  workspaceId: "ws-1",
  runId: "run-1",
  method: "repurpose",
  platform: "facebook",
  postType: "graphic",
  title: "Close your books",
  bodyText: "Day 15 is too late to fix last month.",
  mediaId: "media-1",
  carouselSlides: null,
  hashtags: null,
  createdAt: "2026-12-04T09:08:00Z",
  updatedAt: "2026-12-04T09:08:00Z",
  linkUrl: LINK,
  ...change,
});

function shown(value: AgentRunDraft) {
  return render(
    <ToastProvider>
      <DraftCard draft={value} posts={[]} scheduling={SCHEDULING} />
    </ToastProvider>,
  );
}

const post = (change: Partial<Post>): Post => ({
  id: "post-1",
  workspaceId: "ws-1",
  draftId: "draft-1",
  platform: "facebook",
  postType: "graphic",
  title: "Close your books",
  bodyText: "Day 15 is too late to fix last month.",
  mediaId: "media-1",
  carouselSlides: null,
  hashtags: null,
  status: "scheduled",
  scheduledFor: "2026-12-05T15:00:00Z",
  publishedAt: null,
  errorMessage: null,
  createdAt: "2026-12-04T09:10:00Z",
  updatedAt: "2026-12-04T09:10:00Z",
  accountId: "acc-facebook",
  platformPostId: null,
  preparedAt: null,
  youTubePrivacy: null,
  youTubeMadeForKids: null,
  youTubeAlteredContent: null,
  linkUrl: LINK,
  ...change,
});

function withPosts(posts: Post[]) {
  return render(
    <ToastProvider>
      <DraftCard draft={draft({})} posts={posts} scheduling={SCHEDULING} />
    </ToastProvider>,
  );
}

test("a graphic shows its picture, its caption and its link, and is scheduled like any post", () => {
  shown(draft({}));
  screen.getByText("Graphic");
  screen.getByText("Facebook");
  screen.getByText("Day 15 is too late to fix last month.");
  assert.equal(screen.getByRole("img").getAttribute("src"), "/api/drafts/draft-1/graphic.jpg");
  assert.equal(screen.getByRole("link", { name: LINK }).getAttribute("href"), LINK);
  assert.equal(screen.getByRole("link", { name: "Download the graphic" }).getAttribute("href"), "/api/drafts/draft-1/graphic.jpg");
  screen.getByRole("button", { name: "Schedule" });
});

test("an Instagram graphic says its link is the one in the bio", () => {
  shown(draft({ platform: "instagram", bodyText: "Three Friday habits. Link in bio." }));
  screen.getByText("Instagram links no caption: its link is the one in your bio.");
  assert.equal(screen.queryByRole("link", { name: LINK }), null);
});

test("an ad shows its file and its words to copy, points to its CTA, and is never offered for scheduling", () => {
  const words = "Meta ads, 1080 by 1920\n\nPrimary text: A free books review shows where your month-end time goes.\nHeadline: Free Books Review";
  shown(draft({ platform: "meta_ads", title: "Free Books Review", bodyText: words, linkUrl: CTA_LINK }));
  screen.getByText("Meta ads");
  screen.getByText("The ad, copied out");
  assert.equal(screen.getByRole("img").getAttribute("src"), "/api/drafts/draft-1/graphic.jpg");
  screen.getByText((_, element) => element?.tagName === "P" && element.textContent === words);
  screen.getByRole("link", { name: CTA_LINK });
  screen.getByText("An ad for Meta is not posted: copy its words and its files into Meta Ads Manager.");
  screen.getByRole("button", { name: "Copy the words" });
  assert.equal(screen.queryByRole("button", { name: /^Schedule/ }), null);
});

test("a Google ad says Google's words", () => {
  shown(draft({ platform: "google_ads", title: "See your month", bodyText: "Google ads, 1200 by 628\n\nHeadline: See your month", linkUrl: CTA_LINK }));
  screen.getByText("An ad for Google is not posted: copy its words and its files into Google Ads.");
  assert.equal(screen.queryByRole("button", { name: /^Schedule/ }), null);
});

test("a Facebook text post shows its words and its link, and no tags", () => {
  shown(draft({ postType: "authority_post", title: null, mediaId: null, bodyText: "Still closing the books in the third week of the month?" }));
  screen.getByText("Text post");
  screen.getByText("Facebook");
  screen.getByText("Still closing the books in the third week of the month?");
  screen.getByRole("link", { name: LINK });
  assert.equal(screen.queryByRole("img"), null);
  screen.getByRole("button", { name: "Schedule" });
});

test("a text post with no link says so", () => {
  shown(draft({ postType: "authority_post", platform: "linkedin", linkUrl: null, hashtags: ["bookkeeping", "monthend", "smallbusiness"] }));
  screen.getByText("No link: its run set none on it.");
  screen.getByText("#bookkeeping");
});

test("what a draft copies out: its words, its link where its place takes one, then its tags", () => {
  assert.equal(
    copyText(draft({ postType: "authority_post", platform: "linkedin", bodyText: "Close by day five." }), ["bookkeeping", "monthend"]),
    `Close by day five.\n\n${LINK}\n\n#bookkeeping #monthend`,
  );
  assert.equal(copyText(draft({ platform: "instagram", bodyText: "Link in bio." }), null), "Link in bio.");
  assert.equal(copyText(draft({ platform: "meta_ads", bodyText: "Meta ads, 1080 by 1080", linkUrl: CTA_LINK }), null), `Meta ads, 1080 by 1080\nLink: ${CTA_LINK}`);
  assert.equal(copyText(draft({ postType: "short_script", platform: "youtube", bodyText: "Hook: Why?", linkUrl: null }), null), "Hook: Why?");
});

test("a scheduled post offers Release beside Unschedule", () => {
  withPosts([post({ status: "scheduled" })]);
  screen.getByRole("button", { name: "Release" });
  screen.getByRole("button", { name: "Unschedule" });
});

test("no other status offers Release", () => {
  for (const status of ["publishing", "published", "failed", "not_sent"]) {
    withPosts([post({ status, errorMessage: "Facebook refused the Reel." })]);
    assert.equal(screen.queryByRole("button", { name: "Release" }), null, `a ${status} post`);
    cleanup();
  }
});

test("Release asks once more before it sends: Keep takes it back, and nothing is sent until Release it", () => {
  withPosts([post({})]);
  fireEvent.click(screen.getByRole("button", { name: "Release" }));
  screen.getByText("Release now? It goes out at once.");
  assert.equal(screen.queryByRole("button", { name: "Release" }), null);
  fireEvent.click(screen.getByRole("button", { name: "Keep" }));
  assert.equal(screen.queryByRole("button", { name: "Release it" }), null);
  screen.getByRole("button", { name: "Release" });
});
