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

const sampleImage: MediaItem = {
  mediaId: "media-img-1",
  kind: "source",
  contentType: "image/jpeg",
  bytes: 12000,
  name: "launch.jpg",
  createdAt: "2026-12-20T00:00:00Z",
};

test("NewPostDialog creates and schedules a manual LinkedIn text post with hashtags and first comment", async () => {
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
            scheduled: true,
            draft: {
              id: "draft-1",
              workspaceId: "ws-1",
              runId: null,
              method: "repurpose",
              platform: "linkedin",
              postType: "authority_post",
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

  fireEvent.change(view.getByLabelText(/^Title/), { target: { value: "Morning update" } });
  fireEvent.change(view.getByLabelText(/Post text/), { target: { value: "Shipping manual post scheduling today." } });
  fireEvent.change(view.getByLabelText(/Hashtags/), { target: { value: "ai, shipping" } });
  fireEvent.change(view.getByLabelText(/First comment/), { target: { value: "Details in the thread." } });
  fireEvent.click(view.getByRole("button", { name: "Schedule post" }));

  await waitFor(() => assert.equal(closed, true));
  assert.ok(received && typeof received === "object");
  const payload = received as {
    draft: { platform: string; postType: string; title: string | null; bodyText: string; hashtags: string[] | null; firstCommentText: string | null };
    schedule?: { accountId: string; scheduledFor: string; firstCommentText?: string };
  };
  assert.equal(payload.draft.platform, "linkedin");
  assert.equal(payload.draft.postType, "authority_post");
  assert.equal(payload.draft.title, "Morning update");
  assert.equal(payload.draft.bodyText, "Shipping manual post scheduling today.");
  assert.deepEqual(payload.draft.hashtags, ["#ai", "#shipping"]);
  assert.equal(payload.draft.firstCommentText, "Details in the thread.");
  assert.equal(payload.schedule?.accountId, "acc-li-1");
  assert.equal(payload.schedule?.firstCommentText, "Details in the thread.");
  assert.ok(payload.schedule?.scheduledFor);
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
