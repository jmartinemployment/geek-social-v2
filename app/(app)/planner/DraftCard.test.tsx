import "@/test/set-env";
import "@/test/dom";
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { copyText, DraftCard } from "@/app/(app)/planner/DraftCard";
import type { Scheduling } from "@/app/(app)/planner/ScheduleControls";
import { ToastProvider } from "@/components/Toaster";
import type { Post, SocialAccount } from "@/lib/geekapi/publishing/types";
import type { AgentRunDraft, DraftEdit, DraftWords } from "@/lib/geekapi/runs/types";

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
  failureKind: null,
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
  screen.getByText("Ad");
  screen.getByText("Facebook");
  screen.getByText("Day 15 is too late to fix last month.");
  assert.equal(screen.getByRole("img").getAttribute("src"), "/api/drafts/draft-1/graphic.jpg?file=media-1");
  assert.equal(screen.getByRole("link", { name: LINK }).getAttribute("href"), LINK);
  assert.equal(screen.getByRole("link", { name: "Download the ad" }).getAttribute("href"), "/api/drafts/draft-1/graphic.jpg?file=media-1");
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
  assert.equal(screen.getByRole("img").getAttribute("src"), "/api/drafts/draft-1/graphic.jpg?file=media-1");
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

test("a scheduled post goes out at its time, and offers Send now beside Unschedule", () => {
  withPosts([post({ status: "scheduled" })]);
  screen.getByText(/Goes out/);
  screen.getByRole("button", { name: "Send now" });
  screen.getByRole("button", { name: "Unschedule" });
});

test("no other status offers Send now, nor a failed post whose cause must be fixed first", () => {
  for (const [status, failureKind] of [
    ["publishing", null],
    ["published", null],
    ["not_sent", null],
    ["failed", null],
    ["failed", "rejected"],
    ["failed", "other"],
  ] as const) {
    withPosts([post({ status, failureKind, errorMessage: "Facebook refused the graphic." })]);
    assert.equal(screen.queryByRole("button", { name: "Send now" }), null, `a ${status} post (${failureKind})`);
    assert.equal(screen.queryByRole("button", { name: "Pick a new time" }), null, `a ${status} post (${failureKind})`);
    cleanup();
  }
});

test("Send now asks once more before it sends: Keep takes it back, and nothing is sent until Send it", () => {
  withPosts([post({})]);
  fireEvent.click(screen.getByRole("button", { name: "Send now" }));
  screen.getByText(/Send now, not at/);
  assert.equal(screen.queryByRole("button", { name: "Send now" }), null);
  fireEvent.click(screen.getByRole("button", { name: "Keep" }));
  assert.equal(screen.queryByRole("button", { name: "Send it" }), null);
  screen.getByRole("button", { name: "Send now" });
});

test("a Reel not yet prepared offers Send now disabled, and says it opens 30 minutes before its time", () => {
  withPosts([post({ platform: "instagram", postType: "short_video", accountId: "acc-instagram", preparedAt: null })]);
  assert.equal((screen.getByRole("button", { name: "Send now" }) as HTMLButtonElement).disabled, true);
  screen.getByText("Send now opens once Instagram has the video, 30 minutes before its time.");
});

test("a prepared Reel offers Send now", () => {
  withPosts([post({ platform: "instagram", postType: "short_video", accountId: "acc-instagram", preparedAt: "2026-12-05T14:30:00Z" })]);
  assert.equal((screen.getByRole("button", { name: "Send now" }) as HTMLButtonElement).disabled, false);
});

test("a post that missed its time can be sent now, or given a new time on its account, or removed", () => {
  withPosts([
    post({
      status: "failed",
      failureKind: "missed_time",
      errorMessage: "The post missed its time: GeekAPI reached it 20 minutes late, and a post more than 15 minutes late is not sent.",
    }),
  ]);
  screen.getByText(/Missed its time\./);
  screen.getByRole("button", { name: "Send now" });
  screen.getByRole("button", { name: "Remove" });

  fireEvent.click(screen.getByRole("button", { name: "Pick a new time" }));
  assert.equal((screen.getByLabelText("Account") as HTMLSelectElement).value, "acc-facebook");
  screen.getByLabelText("When, in your time zone");
});

test("a post the network was still processing says so, and can be sent now", () => {
  withPosts([
    post({
      status: "failed",
      failureKind: "still_processing",
      errorMessage: "Instagram had not finished taking the graphic: its status was IN_PROGRESS. Nothing was published. Try Send now in a few minutes.",
    }),
  ]);
  screen.getByText(/Facebook was still processing it\./);
  fireEvent.click(screen.getByRole("button", { name: "Send now" }));
  screen.getByText("Send it now?");
  screen.getByRole("button", { name: "Send it" });
});

test("a graphic draft loads its image lazily and shows a clean placeholder when mediaId is missing or image load fails", () => {
  shown(draft({}));
  const img = screen.getByRole("img");
  assert.equal(img.getAttribute("loading"), "lazy");
  fireEvent.error(img);
  assert.equal(screen.queryByRole("img"), null);
  screen.getByText("Ad graphic not available on media server");

  cleanup();
  shown(draft({ mediaId: null }));
  assert.equal(screen.queryByRole("img"), null);
  screen.getByText("Ad graphic not available on media server");
});

test("a run text draft can be edited inline from the list and saves via onUpdateDraft", async () => {
  const saved: { id: string; edit: DraftEdit }[] = [];
  const textDraft = draft({
    postType: "authority_post",
    platform: "linkedin",
    title: "Old title",
    bodyText: "Old body text",
    mediaId: null,
    hashtags: ["ops", "ai"],
  });
  render(
    <ToastProvider>
      <DraftCard
        draft={textDraft}
        posts={[]}
        scheduling={SCHEDULING}
        onUpdateDraft={async (id, edit) => {
          saved.push({ id, edit });
          return { ok: true, draft: { ...textDraft, title: edit.title, bodyText: edit.bodyText, hashtags: edit.hashtags } };
        }}
      />
    </ToastProvider>,
  );

  fireEvent.click(screen.getByRole("button", { name: "Edit" }));
  fireEvent.change(screen.getByLabelText("Title"), { target: { value: "New title" } });
  fireEvent.change(screen.getByLabelText("Body text"), { target: { value: "Updated body copy." } });
  fireEvent.change(screen.getByLabelText(/Hashtags/), { target: { value: "#finance, growth" } });

  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
  });

  assert.deepEqual(saved, [
    {
      id: "draft-1",
      edit: {
        title: "New title",
        bodyText: "Updated body copy.",
        carouselSlides: null,
        hashtags: ["finance", "growth"],
      },
    },
  ]);
});

test("a daily or campaign draft can be edited inline from the list and saves via onEditWords", async () => {
  const saved: { id: string; words: DraftWords }[] = [];
  const plannedDraft = draft({
    method: "campaign_post",
    platform: "google_business",
    postType: "graphic",
    title: "Old Headline",
    headline: "Old Headline",
    callout: "OLD CALLOUT",
    bodyText: "Geek @ Your Spot answers calls fast.",
    plannedFor: "2026-12-12",
    reviewState: "waiting",
  });
  render(
    <ToastProvider>
      <DraftCard
        draft={plannedDraft}
        posts={[]}
        scheduling={SCHEDULING}
        onEditWords={async (id, words) => {
          saved.push({ id, words });
          return { ok: true, draft: { ...plannedDraft, ...words } };
        }}
      />
    </ToastProvider>,
  );

  fireEvent.click(screen.getByRole("button", { name: "Edit" }));
  fireEvent.change(screen.getByLabelText(/Headline on graphic/), { target: { value: "New Headline" } });
  fireEvent.change(screen.getByLabelText(/Caption/), { target: { value: "Geek @ Your Spot fixes missed calls." } });

  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
  });

  assert.deepEqual(saved, [
    {
      id: "draft-1",
      words: {
        headline: "New Headline",
        bodyText: "Geek @ Your Spot fixes missed calls.",
      },
    },
  ]);
});
