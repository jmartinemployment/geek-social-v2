import "@/test/set-env";
import "@/test/dom";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { afterEach, test } from "node:test";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { copyText, DraftCard } from "@/app/(app)/planner/DraftCard";
import { MOVE_TO_RETRY, type Scheduling } from "@/app/(app)/planner/ScheduleControls";
import { ToastProvider } from "@/components/Toaster";
import type { Post, ScheduleRequest, SocialAccount } from "@/lib/geekapi/publishing/types";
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
const VIDEO_SCHEDULING: Scheduling = {
  ok: true,
  accounts: [
    account("youtube"),
    account("linkedin_organization"),
    account("facebook"),
    account("instagram"),
    account("google_business"),
  ],
};

function futureLocal(minutesAhead = 90): string {
  const target = new Date(Date.now() + minutesAhead * 60_000);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${target.getFullYear()}-${pad(target.getMonth() + 1)}-${pad(target.getDate())}T${pad(target.getHours())}:${pad(target.getMinutes())}`;
}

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

test("an awaiting_youtube_url Short draft shows its badge, Source video link, no broken graphic placeholder, and blocks scheduling until overridden", async () => {
  const scheduled: ScheduleRequest[] = [];
  const shortDraft = draft({
    id: "draft-short-li",
    runId: null,
    method: "video_short",
    platform: "linkedin",
    postType: "short_video",
    title: "Stop chasing invoices",
    bodyText: "Small businesses save hours every week with one checklist.",
    mediaId: "media-short-mp4",
    linkUrl: null,
    sourceVideoProjectId: "vid-proj-42",
    awaitingYouTubeUrl: true,
    renderPreflightJson: { videoShortId: "short-1" },
  });

  render(
    <ToastProvider>
      <DraftCard
        draft={shortDraft}
        posts={[]}
        scheduling={VIDEO_SCHEDULING}
        onSchedulePost={async (request) => {
          scheduled.push(request);
          return { ok: true };
        }}
      />
    </ToastProvider>,
  );

  screen.getByText("Awaiting YouTube URL");
  assert.equal(screen.getByRole("link", { name: "Source video" }).getAttribute("href"), "/videos/vid-proj-42");
  assert.equal(screen.queryByRole("img"), null);
  assert.equal(screen.queryByText("Ad graphic not available on media server"), null);

  fireEvent.click(screen.getByRole("button", { name: "Schedule" }));
  screen.getByText(/waiting for the parent YouTube video to publish/i);
  assert.equal(screen.getByRole("link", { name: "Open source video" }).getAttribute("href"), "/videos/vid-proj-42");

  const overrideCheckbox = screen.getByRole("checkbox", { name: "Schedule without YouTube link" }) as HTMLInputElement;
  assert.equal(overrideCheckbox.checked, false);

  const submitButton = screen.getByRole("button", { name: "Schedule" }) as HTMLButtonElement;
  assert.equal(submitButton.disabled, true);

  fireEvent.change(screen.getByLabelText("When, in your time zone"), { target: { value: futureLocal(90) } });
  fireEvent.click(overrideCheckbox);
  assert.equal(overrideCheckbox.checked, true);
  assert.equal(submitButton.disabled, false);

  await act(async () => {
    fireEvent.click(submitButton);
  });

  assert.equal(scheduled.length, 1);
  assert.equal(scheduled[0].draftId, "draft-short-li");
  assert.equal(scheduled[0].accountId, "acc-linkedin_organization");
  assert.equal(scheduled[0].allowWithoutYouTubeUrl, true);
});

test("live refresh flipping awaitingYouTubeUrl to false automatically unlocks scheduling and populates unedited firstCommentText", async () => {
  const scheduled: ScheduleRequest[] = [];
  const waitingDraft = draft({
    id: "draft-short-live",
    runId: null,
    method: "video_short",
    platform: "linkedin",
    postType: "short_video",
    title: "Close the books faster",
    bodyText: "One habit keeps month-end clean for small businesses.",
    mediaId: "media-short-live",
    linkUrl: null,
    sourceVideoProjectId: "vid-proj-77",
    awaitingYouTubeUrl: true,
    renderPreflightJson: { videoShortId: "short-live" },
  });

  const { rerender } = render(
    <ToastProvider>
      <DraftCard
        draft={waitingDraft}
        posts={[]}
        scheduling={VIDEO_SCHEDULING}
        onSchedulePost={async (request) => {
          scheduled.push(request);
          return { ok: true };
        }}
      />
    </ToastProvider>,
  );

  fireEvent.click(screen.getByRole("button", { name: "Schedule" }));
  assert.equal((screen.getByRole("button", { name: "Schedule" }) as HTMLButtonElement).disabled, true);
  assert.equal((screen.getByLabelText("First comment (optional)") as HTMLTextAreaElement).value, "");

  const unlockedDraft: AgentRunDraft = {
    ...waitingDraft,
    awaitingYouTubeUrl: false,
    renderPreflightJson: {
      videoShortId: "short-live",
      firstCommentText: "Watch the full walkthrough: https://www.youtube.com/watch?v=dQw4w9WgXcQ",
    },
  };

  rerender(
    <ToastProvider>
      <DraftCard
        draft={unlockedDraft}
        posts={[]}
        scheduling={VIDEO_SCHEDULING}
        onSchedulePost={async (request) => {
          scheduled.push(request);
          return { ok: true };
        }}
      />
    </ToastProvider>,
  );

  assert.equal(screen.queryByText("Awaiting YouTube URL"), null);
  assert.equal(screen.queryByRole("checkbox", { name: "Schedule without YouTube link" }), null);
  assert.equal((screen.getByRole("button", { name: "Schedule" }) as HTMLButtonElement).disabled, false);
  screen.getByText(/Planned first comment:/);
  assert.equal(
    (screen.getByLabelText("First comment (optional)") as HTMLTextAreaElement).value,
    "Watch the full walkthrough: https://www.youtube.com/watch?v=dQw4w9WgXcQ",
  );

  fireEvent.change(screen.getByLabelText("When, in your time zone"), { target: { value: futureLocal(90) } });
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Schedule" }));
  });

  assert.equal(scheduled.length, 1);
  assert.equal(scheduled[0].allowWithoutYouTubeUrl, undefined);
  assert.equal(scheduled[0].firstCommentText, "Watch the full walkthrough: https://www.youtube.com/watch?v=dQw4w9WgXcQ");
});

test("live refresh preserves a manually edited firstComment when awaitingYouTubeUrl clears", () => {
  const waitingDraft = draft({
    id: "draft-short-manual",
    runId: null,
    method: "video_short",
    platform: "facebook",
    postType: "short_video",
    title: "Manual comment edit",
    bodyText: "Quick tip for small businesses.",
    mediaId: "media-short-fb",
    linkUrl: null,
    sourceVideoProjectId: "vid-proj-88",
    awaitingYouTubeUrl: true,
    renderPreflightJson: { videoShortId: "short-fb" },
  });

  const { rerender } = render(
    <ToastProvider>
      <DraftCard draft={waitingDraft} posts={[]} scheduling={VIDEO_SCHEDULING} />
    </ToastProvider>,
  );

  fireEvent.click(screen.getByRole("button", { name: "Schedule" }));
  const commentBox = screen.getByLabelText("First comment (optional)") as HTMLTextAreaElement;
  fireEvent.change(commentBox, { target: { value: "My custom operator comment" } });

  rerender(
    <ToastProvider>
      <DraftCard
        draft={{
          ...waitingDraft,
          awaitingYouTubeUrl: false,
          renderPreflightJson: {
            videoShortId: "short-fb",
            firstCommentText: "Auto-injected YouTube link: https://www.youtube.com/watch?v=xyz98765432",
          },
        }}
        posts={[]}
        scheduling={VIDEO_SCHEDULING}
      />
    </ToastProvider>,
  );

  assert.equal((screen.getByLabelText("First comment (optional)") as HTMLTextAreaElement).value, "My custom operator comment");
});

test("YouTube video_long_form draft pre-populates explicit disclosures, submits them, and renders a /watch?v= published link", async () => {
  const scheduled: ScheduleRequest[] = [];
  const longFormDraft = draft({
    id: "draft-yt-long",
    runId: null,
    method: "video_long_form",
    platform: "youtube",
    postType: "video_long_form",
    title: "Complete Cash Flow Guide",
    bodyText: "Step-by-step walkthrough for small businesses.",
    mediaId: "media-long-mp4",
    linkUrl: null,
    sourceVideoProjectId: "vid-proj-99",
    renderPreflightJson: {
      youtubePrivacy: "unlisted",
      youtubeMadeForKids: false,
      youtubeAlteredContent: true,
    },
  });

  render(
    <ToastProvider>
      <DraftCard
        draft={longFormDraft}
        posts={[
          post({
            id: "post-yt-published",
            draftId: "draft-yt-long",
            platform: "youtube",
            postType: "video_long_form",
            status: "published",
            accountId: "acc-youtube",
            platformPostId: "dQw4w9WgXcQ",
            publishedAt: "2026-12-06T12:00:00Z",
          }),
        ]}
        scheduling={VIDEO_SCHEDULING}
        onSchedulePost={async (request) => {
          scheduled.push(request);
          return { ok: true };
        }}
      />
    </ToastProvider>,
  );

  screen.getByText("Long-form video");
  assert.equal(screen.getByRole("link", { name: "Source video" }).getAttribute("href"), "/videos/vid-proj-99");
  assert.equal(screen.queryByRole("img"), null);
  assert.equal(screen.queryByText("Ad graphic not available on media server"), null);
  assert.equal(
    screen.getByRole("link", { name: "See it on YouTube" }).getAttribute("href"),
    "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
  );

  fireEvent.click(screen.getByRole("button", { name: "Schedule again" }));
  assert.equal((screen.getByRole("radio", { name: "Anyone with the link" }) as HTMLInputElement).checked, true);

  fireEvent.change(screen.getByLabelText("When, in your time zone"), { target: { value: futureLocal(90) } });
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Schedule" }));
  });

  assert.equal(scheduled.length, 1);
  assert.deepEqual(scheduled[0].youTube, {
    privacy: "unlisted",
    madeForKids: false,
    alteredContent: true,
  });
});

test("YouTube video_long_form without prefilled disclosures requires explicit answers before scheduling", async () => {
  const scheduled: ScheduleRequest[] = [];
  const longFormDraft = draft({
    id: "draft-yt-blank",
    runId: null,
    method: "video_long_form",
    platform: "youtube",
    postType: "video_long_form",
    title: "Blank Disclosure Video",
    bodyText: "Operator must confirm all three YouTube disclosures.",
    mediaId: "media-long-2",
    linkUrl: null,
    sourceVideoProjectId: "vid-proj-100",
    renderPreflightJson: null,
  });

  render(
    <ToastProvider>
      <DraftCard
        draft={longFormDraft}
        posts={[]}
        scheduling={VIDEO_SCHEDULING}
        onSchedulePost={async (request) => {
          scheduled.push(request);
          return { ok: true };
        }}
      />
    </ToastProvider>,
  );

  fireEvent.click(screen.getByRole("button", { name: "Schedule" }));
  assert.equal((screen.getByRole("radio", { name: "Everyone" }) as HTMLInputElement).checked, false);
  assert.equal((screen.getByRole("radio", { name: "Anyone with the link" }) as HTMLInputElement).checked, false);
  assert.equal((screen.getByRole("radio", { name: "Only you" }) as HTMLInputElement).checked, false);

  fireEvent.change(screen.getByLabelText("When, in your time zone"), { target: { value: futureLocal(90) } });
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Schedule" }));
  });

  assert.equal(scheduled.length, 0);
  screen.getByText("Say who can watch the video on YouTube.");
});

test("LinkedIn short_video pre-populates firstCommentText and GBP graphic Short draft carries its YouTube linkUrl cleanly", async () => {
  const scheduled: ScheduleRequest[] = [];
  const linkedInShort = draft({
    id: "draft-li-ready",
    runId: null,
    method: "video_short",
    platform: "linkedin",
    postType: "short_video",
    title: "Three checks before payroll",
    bodyText: "Run these three checks before Friday.",
    mediaId: "media-short-li",
    linkUrl: null,
    sourceVideoProjectId: "vid-proj-50",
    awaitingYouTubeUrl: false,
    renderPreflightJson: {
      videoShortId: "short-50",
      firstCommentText: "Full guide on YouTube: https://www.youtube.com/watch?v=abc123XYZ",
    },
  });

  render(
    <ToastProvider>
      <DraftCard
        draft={linkedInShort}
        posts={[]}
        scheduling={VIDEO_SCHEDULING}
        onSchedulePost={async (request) => {
          scheduled.push(request);
          return { ok: true };
        }}
      />
    </ToastProvider>,
  );

  screen.getByText(/Planned first comment:/);
  screen.getByText("Full guide on YouTube: https://www.youtube.com/watch?v=abc123XYZ");
  fireEvent.click(screen.getByRole("button", { name: "Schedule" }));
  assert.equal(
    (screen.getByLabelText("First comment (optional)") as HTMLTextAreaElement).value,
    "Full guide on YouTube: https://www.youtube.com/watch?v=abc123XYZ",
  );
  fireEvent.change(screen.getByLabelText("When, in your time zone"), { target: { value: futureLocal(90) } });
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Schedule" }));
  });
  assert.equal(scheduled.length, 1);
  assert.equal(scheduled[0].firstCommentText, "Full guide on YouTube: https://www.youtube.com/watch?v=abc123XYZ");

  cleanup();

  const gbpShort = draft({
    id: "draft-gbp-short",
    runId: null,
    method: "video_short",
    platform: "google_business",
    postType: "graphic",
    title: "Watch the full guide",
    bodyText: "See how small businesses avoid missed follow-ups.",
    mediaId: "media-thumb-gbp",
    linkUrl: "https://www.youtube.com/watch?v=abc123XYZ",
    sourceVideoProjectId: "vid-proj-50",
    awaitingYouTubeUrl: false,
    renderPreflightJson: {
      videoShortId: "short-50",
      ctaActionType: "LEARN_MORE",
    },
  });

  render(
    <ToastProvider>
      <DraftCard
        draft={gbpShort}
        posts={[]}
        scheduling={VIDEO_SCHEDULING}
        onSchedulePost={async (request) => {
          scheduled.push(request);
          return { ok: true };
        }}
      />
    </ToastProvider>,
  );

  assert.equal(screen.getByRole("img").getAttribute("src"), "/api/drafts/draft-gbp-short/graphic.jpg?file=media-thumb-gbp");
  assert.equal(
    screen.getByRole("link", { name: "https://www.youtube.com/watch?v=abc123XYZ" }).getAttribute("href"),
    "https://www.youtube.com/watch?v=abc123XYZ",
  );
  assert.equal(screen.getByRole("link", { name: "Source video" }).getAttribute("href"), "/videos/vid-proj-50");

  fireEvent.click(screen.getByRole("button", { name: "Schedule" }));
  fireEvent.change(screen.getByLabelText("When, in your time zone"), { target: { value: futureLocal(90) } });
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Schedule" }));
  });
  assert.equal(scheduled.length, 2);
  assert.equal(scheduled[1].draftId, "draft-gbp-short");
  assert.equal(scheduled[1].accountId, "acc-google_business");
});

test("clearing a pre-populated firstCommentText sends an explicit empty string in ScheduleRequest", async () => {
  const scheduled: ScheduleRequest[] = [];
  const linkedInShort = draft({
    id: "draft-li-clear-comment",
    runId: null,
    method: "video_short",
    platform: "linkedin",
    postType: "short_video",
    title: "Clear prefilled first comment",
    bodyText: "Small businesses can ship faster with one clean checklist.",
    mediaId: "media-short-li-clear",
    linkUrl: null,
    sourceVideoProjectId: "vid-proj-51",
    awaitingYouTubeUrl: false,
    renderPreflightJson: {
      videoShortId: "short-51",
      firstCommentText: "Full guide on YouTube: https://www.youtube.com/watch?v=clear123456",
    },
  });

  render(
    <ToastProvider>
      <DraftCard
        draft={linkedInShort}
        posts={[]}
        scheduling={VIDEO_SCHEDULING}
        onSchedulePost={async (request) => {
          scheduled.push(request);
          return { ok: true };
        }}
      />
    </ToastProvider>,
  );

  fireEvent.click(screen.getByRole("button", { name: "Schedule" }));
  const commentBox = screen.getByLabelText("First comment (optional)") as HTMLTextAreaElement;
  assert.equal(commentBox.value, "Full guide on YouTube: https://www.youtube.com/watch?v=clear123456");

  fireEvent.change(commentBox, { target: { value: "" } });
  fireEvent.change(screen.getByLabelText("When, in your time zone"), { target: { value: futureLocal(90) } });
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Schedule" }));
  });

  assert.equal(scheduled.length, 1);
  assert.equal(scheduled[0].draftId, "draft-li-clear-comment");
  assert.equal(scheduled[0].firstCommentText, "");
});

test("a failed post of a calendar draft says to move the draft to a new time, and nothing tells Jeff to delete it first", () => {
  const failed = post({
    platform: "linkedin",
    accountId: "acc-linkedin_organization",
    status: "failed",
    failureKind: "other",
    errorMessage: "The account must be connected again before anything is sent from it.",
  });
  render(
    <ToastProvider>
      <DraftCard draft={draft({ method: "campaign_post", platform: "linkedin", plannedFor: "2026-12-16" })} posts={[failed]} scheduling={SCHEDULING} />
    </ToastProvider>,
  );
  screen.getByText(MOVE_TO_RETRY);
  assert.equal(screen.queryByText(/delete the failed post/i), null);

  // A draft that is not moved on the calendar is not told to move it.
  cleanup();
  withPosts([failed]);
  assert.equal(screen.queryByText(MOVE_TO_RETRY), null);
});

test("no Planner action deletes a failed post on its own before a move or a schedule", () => {
  const source = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
  assert.doesNotMatch(source("./actions.ts"), /delete the failed post/i);
  assert.doesNotMatch(source("./ScheduleControls.tsx"), /canReplaceFailedPost/);
});
