import "@/test/set-env";
import "@/test/dom";
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { NewPostDialog } from "@/components/planner/NewPostDialog";
import { ToastProvider } from "@/components/Toaster";
import type { SocialAccount } from "@/lib/geekapi/publishing/types";
import type { AgentRunDraft, MediaItem } from "@/lib/geekapi/runs/types";

afterEach(cleanup);

const linkedInAccount: SocialAccount = {
  id: "acc-li-1",
  workspaceId: "ws-1",
  platform: "linkedin_member",
  platformAccountId: "urn:li:person:1",
  displayName: "Jeff Martin",
  canRenew: true,
  accessExpiresAt: null,
  refreshExpiresAt: null,
  status: "connected",
  statusReason: null,
  connectedAt: "2026-12-01T00:00:00Z",
  updatedAt: "2026-12-01T00:00:00Z",
  demo: false,
};

const facebookAccount: SocialAccount = {
  id: "acc-fb-1",
  workspaceId: "ws-1",
  platform: "facebook",
  platformAccountId: "fb-page-1",
  displayName: "Geek @ Your Spot LLC",
  canRenew: true,
  accessExpiresAt: null,
  refreshExpiresAt: null,
  status: "connected",
  statusReason: null,
  connectedAt: "2026-12-01T00:00:00Z",
  updatedAt: "2026-12-01T00:00:00Z",
  demo: false,
};

const instagramAccount: SocialAccount = {
  id: "acc-ig-1",
  workspaceId: "ws-1",
  platform: "instagram",
  platformAccountId: "ig-biz-1",
  displayName: "geekatyourspot",
  canRenew: true,
  accessExpiresAt: null,
  refreshExpiresAt: null,
  status: "connected",
  statusReason: null,
  connectedAt: "2026-12-01T00:00:00Z",
  updatedAt: "2026-12-01T00:00:00Z",
  demo: false,
};

const sampleImage: MediaItem = {
  mediaId: "11111111-1111-1111-1111-111111111111",
  kind: "source",
  contentType: "image/jpeg",
  bytes: 12000,
  name: "launch.jpg",
  createdAt: "2026-12-20T00:00:00Z",
};

const secondImage: MediaItem = {
  mediaId: "22222222-2222-2222-2222-222222222222",
  kind: "source",
  contentType: "image/jpeg",
  bytes: 14000,
  name: "slide-two.jpg",
  createdAt: "2026-12-21T00:00:00Z",
};

const sampleVideo: MediaItem = {
  mediaId: "33333333-3333-3333-3333-333333333333",
  kind: "source",
  contentType: "video/mp4",
  bytes: 5_000_000,
  name: "reel-demo.mp4",
  createdAt: "2026-12-22T00:00:00Z",
};

function makeDraft(overrides: Partial<AgentRunDraft> = {}): AgentRunDraft {
  return {
    id: "draft-1",
    workspaceId: "ws-1",
    runId: null,
    method: "repurpose",
    platform: "linkedin",
    postType: "authority_post",
    title: null,
    bodyText: "Body",
    mediaId: null,
    carouselSlides: null,
    hashtags: null,
    createdAt: "2026-12-22T15:00:00Z",
    updatedAt: "2026-12-22T15:00:00Z",
    linkUrl: null,
    ...overrides,
  };
}

test("NewPostDialog creates and schedules a manual post to multiple checked platforms", async () => {
  const received: Array<{
    draft: { platform: string; postType: string; title: string | null; bodyText: string; hashtags: string[] | null; firstCommentText: string | null };
    schedule?: { accountId: string; scheduledFor?: string; publishNow?: boolean; firstCommentText?: string };
  }> = [];
  let closed = false;

  const view = render(
    <ToastProvider>
      <NewPostDialog
        accounts={[linkedInAccount, facebookAccount]}
        mediaFiles={[sampleImage]}
        onListMedia={async () => ({ ok: true, media: [sampleImage] })}
        onClose={() => {
          closed = true;
        }}
        onCreate={async (input) => {
          received.push({
            draft: {
              platform: input.draft.platform,
              postType: input.draft.postType,
              title: input.draft.title ?? null,
              bodyText: input.draft.bodyText,
              hashtags: input.draft.hashtags ?? null,
              firstCommentText: input.draft.firstCommentText ?? null,
            },
            schedule: input.schedule
              ? {
                  accountId: input.schedule.accountId,
                  scheduledFor: input.schedule.scheduledFor,
                  publishNow: input.schedule.publishNow,
                  firstCommentText: input.schedule.firstCommentText,
                }
              : undefined,
          });
          return {
            ok: true,
            scheduled: true,
            draft: makeDraft({
              id: `draft-${input.draft.platform}`,
              platform: input.draft.platform,
              postType: input.draft.postType,
              bodyText: input.draft.bodyText,
            }),
          };
        }}
      />
    </ToastProvider>,
  );

  fireEvent.click(view.getByLabelText("Facebook"));
  fireEvent.change(view.getByLabelText(/^Title/), { target: { value: "Morning update" } });
  fireEvent.change(view.getByLabelText(/Post text/), { target: { value: "Shipping multi-platform scheduling today." } });
  fireEvent.change(view.getByLabelText(/Hashtags/), { target: { value: "ai, shipping" } });
  fireEvent.change(view.getByLabelText(/First comment/), { target: { value: "Details in the thread." } });
  fireEvent.click(view.getByRole("button", { name: "Schedule 2 posts" }));

  await waitFor(() => assert.equal(closed, true));
  assert.equal(received.length, 2);
  assert.equal(received[0].draft.platform, "linkedin");
  assert.deepEqual(received[0].draft.hashtags, ["#ai", "#shipping"]);
  assert.equal(received[0].schedule?.accountId, "acc-li-1");
  assert.equal(received[1].draft.platform, "facebook");
  assert.equal(received[1].draft.hashtags, null);
  assert.equal(received[1].schedule?.accountId, "acc-fb-1");
});

test("NewPostDialog saves a draft without scheduling when Save draft mode is selected", async () => {
  let received: unknown = null;
  let closed = false;

  const view = render(
    <ToastProvider>
      <NewPostDialog
        accounts={[linkedInAccount]}
        mediaFiles={[sampleImage]}
        onListMedia={async () => ({ ok: true, media: [sampleImage] })}
        onClose={() => {
          closed = true;
        }}
        onCreate={async (input) => {
          received = input;
          return { ok: true, scheduled: false, draft: makeDraft({ bodyText: input.draft.bodyText }) };
        }}
      />
    </ToastProvider>,
  );

  const deliveryButtons = view.getAllByRole("button", { name: "Save draft" });
  fireEvent.click(deliveryButtons[0]);
  fireEvent.change(view.getByLabelText(/Post text/), { target: { value: "Saving for later review." } });
  const saveButtons = view.getAllByRole("button", { name: "Save draft" });
  fireEvent.click(saveButtons[saveButtons.length - 1]);

  await waitFor(() => assert.equal(closed, true));
  assert.equal((received as { schedule?: unknown } | null)?.schedule, undefined);
});

test("NewPostDialog publishes immediately when Post now mode is selected", async () => {
  let receivedPublishNow: boolean | undefined;
  let closed = false;

  const view = render(
    <ToastProvider>
      <NewPostDialog
        accounts={[linkedInAccount]}
        mediaFiles={[sampleImage]}
        onListMedia={async () => ({ ok: true, media: [sampleImage] })}
        onClose={() => {
          closed = true;
        }}
        onCreate={async (input) => {
          receivedPublishNow = input.schedule?.publishNow;
          return {
            ok: true,
            scheduled: true,
            published: { status: "published", platformPostId: "urn:li:share:1", error: null, failureKind: null },
            draft: makeDraft({ bodyText: input.draft.bodyText }),
          };
        }}
      />
    </ToastProvider>,
  );

  fireEvent.click(view.getByRole("button", { name: "Post now", pressed: false }));
  fireEvent.change(view.getByLabelText(/Post text/), { target: { value: "Publishing right now." } });
  const postNowButtons = view.getAllByRole("button", { name: "Post now" });
  fireEvent.click(postNowButtons[postNowButtons.length - 1]);

  await waitFor(() => assert.equal(closed, true));
  assert.equal(receivedPublishNow, true);
});

test("NewPostDialog requires choosing a media file for graphic posts", async () => {
  let called = false;
  const view = render(
    <ToastProvider>
      <NewPostDialog
        accounts={[linkedInAccount]}
        mediaFiles={[sampleImage]}
        onListMedia={async () => ({ ok: true, media: [sampleImage] })}
        onClose={() => {}}
        onCreate={async () => {
          called = true;
          return { ok: false, error: "should not be called" };
        }}
      />
    </ToastProvider>,
  );

  fireEvent.change(view.getByLabelText("Format"), { target: { value: "graphic" } });
  fireEvent.change(view.getByLabelText(/Post text/), { target: { value: "Check out this image." } });
  fireEvent.click(view.getByRole("button", { name: "Schedule post" }));

  await waitFor(() => assert.ok(view.getByText(/Upload an image or choose one from Media Server/)));
  assert.equal(called, false);
});

test("NewPostDialog prefills video on Instagram with Reel 35-minute lead time and disables Post now", async () => {
  let scheduledIso = "";
  let sentMediaId: string | null | undefined;
  let closed = false;

  const view = render(
    <ToastProvider>
      <NewPostDialog
        accounts={[instagramAccount]}
        mediaFiles={[sampleVideo]}
        initialMedia={sampleVideo}
        onListMedia={async () => ({ ok: true, media: [sampleVideo] })}
        onClose={() => {
          closed = true;
        }}
        onCreate={async (input) => {
          scheduledIso = input.schedule?.scheduledFor ?? "";
          sentMediaId = input.draft.mediaId;
          return {
            ok: true,
            scheduled: true,
            draft: makeDraft({ platform: "instagram", postType: "short_video", mediaId: sampleVideo.mediaId }),
          };
        }}
      />
    </ToastProvider>,
  );

  assert.ok(view.getByText(/Meta requires Instagram and Facebook Reels to be scheduled at least 30 minutes ahead/));
  const postNowButton = view.getByRole("button", { name: "Post now" }) as HTMLButtonElement;
  assert.equal(postNowButton.disabled, true);

  fireEvent.change(view.getByLabelText(/Post text/), { target: { value: "Fresh Reel going up!" } });
  fireEvent.click(view.getByRole("button", { name: "Schedule post" }));

  await waitFor(() => assert.equal(closed, true));
  assert.equal(sentMediaId, sampleVideo.mediaId);
  const diffMinutes = (new Date(scheduledIso).getTime() - Date.now()) / 60_000;
  assert.ok(diffMinutes >= 30, `Expected Instagram Reel scheduled >= 30 minutes ahead, got ${diffMinutes.toFixed(1)}`);
});

test("NewPostDialog supports Instagram URL stripping override while keeping shared LinkedIn caption intact", async () => {
  const captions: Record<string, string> = {};
  let closed = false;

  const view = render(
    <ToastProvider>
      <NewPostDialog
        accounts={[linkedInAccount, instagramAccount]}
        mediaFiles={[sampleImage]}
        initialMedia={sampleImage}
        onListMedia={async () => ({ ok: true, media: [sampleImage] })}
        onClose={() => {
          closed = true;
        }}
        onCreate={async (input) => {
          captions[input.draft.platform] = input.draft.bodyText;
          return {
            ok: true,
            scheduled: true,
            draft: makeDraft({ platform: input.draft.platform, postType: "graphic", mediaId: sampleImage.mediaId }),
          };
        }}
      />
    </ToastProvider>,
  );

  // Add Instagram alongside LinkedIn (graphic is already selected via initialMedia).
  fireEvent.click(view.getByLabelText("Instagram"));
  fireEvent.change(view.getByLabelText(/Post text/), {
    target: { value: "Read the full guide at https://geekatyourspot.com/guide today!" },
  });

  // 1-click button strips URLs only for Instagram.
  fireEvent.click(view.getByRole("button", { name: "Remove links for Instagram" }));
  fireEvent.click(view.getByRole("button", { name: "Schedule 2 posts" }));

  await waitFor(() => assert.equal(closed, true));
  assert.equal(captions.linkedin, "Read the full guide at https://geekatyourspot.com/guide today!");
  assert.equal(captions.instagram, "Read the full guide at today!");
});

test("NewPostDialog submits ordered slideMediaIds for a multi-image Instagram carousel", async () => {
  let receivedSlides: string[] | null | undefined;
  let closed = false;

  const view = render(
    <ToastProvider>
      <NewPostDialog
        accounts={[instagramAccount]}
        mediaFiles={[sampleImage, secondImage]}
        onListMedia={async () => ({ ok: true, media: [sampleImage, secondImage] })}
        onClose={() => {
          closed = true;
        }}
        onCreate={async (input) => {
          receivedSlides = input.draft.slideMediaIds;
          return {
            ok: true,
            scheduled: true,
            draft: makeDraft({
              platform: "instagram",
              postType: "carousel_images",
              mediaId: sampleImage.mediaId,
              slideMediaIds: input.draft.slideMediaIds,
            }),
          };
        }}
      />
    </ToastProvider>,
  );

  fireEvent.change(view.getByLabelText("Format"), { target: { value: "carousel_images" } });
  fireEvent.click(view.getByRole("button", { name: /launch\.jpg/ }));
  fireEvent.click(view.getByRole("button", { name: /slide-two\.jpg/ }));
  fireEvent.change(view.getByLabelText(/Post text/), { target: { value: "Swipe through both slides." } });
  fireEvent.click(view.getByRole("button", { name: "Schedule post" }));

  await waitFor(() => assert.equal(closed, true));
  assert.deepEqual(receivedSlides, [sampleImage.mediaId, secondImage.mediaId]);
});

test("NewPostDialog previews and submits standardized utmParams when a link URL is entered", async () => {
  let receivedUtm: Record<string, string | null | undefined> | null | undefined;
  let closed = false;

  const view = render(
    <ToastProvider>
      <NewPostDialog
        accounts={[linkedInAccount]}
        mediaFiles={[sampleImage]}
        onListMedia={async () => ({ ok: true, media: [sampleImage] })}
        onClose={() => {
          closed = true;
        }}
        onCreate={async (input) => {
          receivedUtm = input.schedule?.utmParams as Record<string, string | null | undefined> | null | undefined;
          return {
            ok: true,
            scheduled: true,
            draft: makeDraft({ linkUrl: input.draft.linkUrl ?? null }),
          };
        }}
      />
    </ToastProvider>,
  );

  fireEvent.change(view.getByLabelText(/Post text/), { target: { value: "Check our latest checklist." } });
  fireEvent.change(view.getByLabelText(/Link URL/), { target: { value: "https://geekatyourspot.com/checklist" } });
  fireEvent.change(view.getByLabelText(/UTM campaign/), { target: { value: "  Q4 Launch 2026  " } });
  assert.ok(view.getByText(/utm_campaign=q4-launch-2026/));

  fireEvent.click(view.getByRole("button", { name: "Schedule post" }));
  await waitFor(() => assert.equal(closed, true));
  assert.deepEqual(receivedUtm, { campaign: "q4-launch-2026" });
});

test("NewPostDialog ignores rapid double-submit while creation is in flight so posts are never duplicated", async () => {
  const calls: string[] = [];
  let releaseFirst!: () => void;
  let closed = false;

  const view = render(
    <ToastProvider>
      <NewPostDialog
        accounts={[linkedInAccount, facebookAccount]}
        mediaFiles={[sampleImage]}
        onListMedia={async () => ({ ok: true, media: [sampleImage] })}
        onClose={() => {
          closed = true;
        }}
        onCreate={async (input) => {
          calls.push(input.draft.platform);
          if (calls.length === 1) {
            await new Promise<void>((resolve) => {
              releaseFirst = resolve;
            });
          }
          return {
            ok: true,
            scheduled: true,
            draft: makeDraft({ platform: input.draft.platform }),
          };
        }}
      />
    </ToastProvider>,
  );

  fireEvent.click(view.getByRole("checkbox", { name: /Facebook/ }));
  fireEvent.change(view.getByLabelText(/Post text/), { target: { value: "Match Purchase Orders Before Paying." } });

  const form = view.container.querySelector("form")!;
  // Fire two submit events back-to-back before React commits transition pending state.
  fireEvent.submit(form);
  fireEvent.submit(form);

  await waitFor(() => assert.equal(typeof releaseFirst, "function"));
  releaseFirst();

  await waitFor(() => assert.equal(closed, true));
  assert.deepEqual(calls, ["linkedin", "facebook"]);
});

test("NewPostDialog imports a .txt file into Post text and derives Title when blank", async () => {
  let received: { title: string | null; bodyText: string } | null = null;
  let closed = false;

  const view = render(
    <ToastProvider>
      <NewPostDialog
        accounts={[linkedInAccount]}
        mediaFiles={[]}
        onListMedia={async () => ({ ok: true, media: [] })}
        onClose={() => {
          closed = true;
        }}
        onCreate={async (input) => {
          received = { title: input.draft.title ?? null, bodyText: input.draft.bodyText };
          return {
            ok: true,
            scheduled: true,
            draft: makeDraft({ title: input.draft.title ?? null, bodyText: input.draft.bodyText }),
          };
        }}
      />
    </ToastProvider>,
  );

  const fileInput = view.getByLabelText("Import .txt file") as HTMLInputElement;
  const txtFile = new File(["Match Purchase Orders Before Paying.\n\nThree-way match saves margin."], "match_purchase_orders.txt", {
    type: "text/plain",
  });
  fireEvent.change(fileInput, { target: { files: [txtFile] } });

  await waitFor(() =>
    assert.equal(
      (view.getByLabelText(/Post text/) as HTMLTextAreaElement).value,
      "Match Purchase Orders Before Paying.\n\nThree-way match saves margin.",
    ),
  );
  assert.equal((view.getByLabelText(/Title/) as HTMLInputElement).value, "match purchase orders");

  fireEvent.click(view.getByRole("button", { name: "Schedule post" }));
  await waitFor(() => assert.equal(closed, true));
  assert.deepEqual(received, {
    title: "match purchase orders",
    bodyText: "Match Purchase Orders Before Paying.\n\nThree-way match saves margin.",
  });
});

test("NewPostDialog Carousel supports selecting slides from dropdown, Add all shown, and multi-file upload trigger", async () => {
  let receivedSlides: string[] | null | undefined;
  let closed = false;

  const view = render(
    <ToastProvider>
      <NewPostDialog
        accounts={[instagramAccount]}
        mediaFiles={[sampleImage, secondImage]}
        onListMedia={async () => ({ ok: true, media: [sampleImage, secondImage] })}
        onClose={() => {
          closed = true;
        }}
        onCreate={async (input) => {
          receivedSlides = input.draft.slideMediaIds;
          return {
            ok: true,
            scheduled: true,
            draft: makeDraft({
              platform: "instagram",
              postType: "carousel_images",
              mediaId: input.draft.mediaId ?? null,
              slideMediaIds: input.draft.slideMediaIds,
            }),
          };
        }}
      />
    </ToastProvider>,
  );

  fireEvent.change(view.getByLabelText("Format"), { target: { value: "carousel_images" } });

  // Multi-file upload input is present and wired to the Upload images button.
  const fileInput = view.container.querySelector('input[type="file"][multiple]') as HTMLInputElement;
  assert.ok(fileInput, "Expected a multi-file input for Carousel uploads");
  assert.ok(view.getByRole("button", { name: "Upload images" }));

  // Pick first slide from the Media Server dropdown.
  const slideDropdown = view.getByLabelText(/Carousel slide images/) as HTMLSelectElement;
  fireEvent.change(slideDropdown, { target: { value: sampleImage.mediaId } });
  assert.ok(view.getByText("Selected slides: 1 / 10"));

  // Use Add all shown to add the remaining slide in one click.
  fireEvent.click(view.getByRole("button", { name: "Add all shown (1)" }));
  assert.ok(view.getByText("Selected slides: 2 / 10"));
  assert.ok(view.getByText("Ready for carousel"));

  fireEvent.change(view.getByLabelText(/Post text/), { target: { value: "Two slides from dropdown and button." } });
  fireEvent.click(view.getByRole("button", { name: "Schedule post" }));

  await waitFor(() => assert.equal(closed, true));
  assert.deepEqual(receivedSlides, [sampleImage.mediaId, secondImage.mediaId]);
});

test("NewPostDialog lets the user select multiple accounts on the same platform and schedules one post per account", async () => {
  const linkedInOrgAccount: SocialAccount = {
    ...linkedInAccount,
    id: "acc-li-org",
    platform: "linkedin_organization",
    platformAccountId: "urn:li:organization:2",
    displayName: "Geek @ Your Spot LLC",
  };
  const scheduledAccountIds: string[] = [];
  let closed = false;

  const view = render(
    <ToastProvider>
      <NewPostDialog
        accounts={[linkedInAccount, linkedInOrgAccount]}
        mediaFiles={[]}
        onListMedia={async () => ({ ok: true, media: [] })}
        onClose={() => {
          closed = true;
        }}
        onCreate={async (input) => {
          if (input.schedule?.accountId) scheduledAccountIds.push(input.schedule.accountId);
          return {
            ok: true,
            scheduled: true,
            draft: makeDraft({ id: `draft-${scheduledAccountIds.length}`, bodyText: input.draft.bodyText }),
          };
        }}
      />
    </ToastProvider>,
  );

  // First LinkedIn account is checked by default; check the second one via Select all (2) or its checkbox.
  assert.ok(view.getByRole("button", { name: "Schedule post" }));
  fireEvent.click(view.getByLabelText("LinkedIn Page: Geek @ Your Spot LLC"));
  assert.ok(view.getByRole("button", { name: "Schedule 2 posts" }));

  fireEvent.change(view.getByLabelText(/Post text/), { target: { value: "Posting to both personal and company LinkedIn." } });
  fireEvent.click(view.getByRole("button", { name: "Schedule 2 posts" }));

  await waitFor(() => assert.equal(closed, true));
  assert.deepEqual(scheduledAccountIds, ["acc-li-1", "acc-li-org"]);
});
