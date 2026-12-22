import "@/test/set-env";
import "@/test/dom";
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { NewPostDialog } from "@/components/planner/NewPostDialog";
import { ToastProvider } from "@/components/Toaster";
import type { SocialAccount } from "@/lib/geekapi/publishing/types";
import type { MediaItem } from "@/lib/geekapi/runs/types";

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

const sampleImage: MediaItem = {
  mediaId: "media-img-1",
  kind: "source",
  contentType: "image/jpeg",
  bytes: 12000,
  name: "launch.jpg",
  createdAt: "2026-12-20T00:00:00Z",
};

test("NewPostDialog creates and schedules a manual post to multiple checked platforms", async () => {
  const received: Array<{
    draft: { platform: string; postType: string; title: string | null; bodyText: string; hashtags: string[] | null; firstCommentText: string | null };
    schedule?: { accountId: string; scheduledFor: string; firstCommentText?: string };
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
                  firstCommentText: input.schedule.firstCommentText,
                }
              : undefined,
          });
          return {
            ok: true,
            scheduled: true,
            draft: {
              id: `draft-${input.draft.platform}`,
              workspaceId: "ws-1",
              runId: null,
              method: "repurpose",
              platform: input.draft.platform,
              postType: input.draft.postType,
              title: input.draft.title ?? null,
              bodyText: input.draft.bodyText,
              mediaId: null,
              carouselSlides: null,
              hashtags: input.draft.hashtags ?? null,
              createdAt: "2026-12-22T15:00:00Z",
              updatedAt: "2026-12-22T15:00:00Z",
              linkUrl: input.draft.linkUrl ?? null,
            },
          };
        }}
      />
    </ToastProvider>,
  );

  // Check Facebook alongside LinkedIn (which is checked by default).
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

test("NewPostDialog saves a draft without scheduling when unchecked", async () => {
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
          return {
            ok: true,
            scheduled: false,
            draft: {
              id: "draft-2",
              workspaceId: "ws-1",
              runId: null,
              method: "repurpose",
              platform: "linkedin",
              postType: "authority_post",
              title: null,
              bodyText: input.draft.bodyText,
              mediaId: null,
              carouselSlides: null,
              hashtags: null,
              createdAt: "2026-12-22T15:00:00Z",
              updatedAt: "2026-12-22T15:00:00Z",
              linkUrl: null,
            },
          };
        }}
      />
    </ToastProvider>,
  );

  fireEvent.click(view.getByLabelText("Schedule this post now"));
  fireEvent.change(view.getByLabelText(/Post text/), { target: { value: "Saving for later review." } });
  fireEvent.click(view.getByRole("button", { name: "Save draft" }));

  await waitFor(() => assert.equal(closed, true));
  assert.equal((received as { schedule?: unknown } | null)?.schedule, undefined);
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
