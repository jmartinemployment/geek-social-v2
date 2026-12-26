import "@/test/set-env";
import "@/test/dom";
import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { PostLine, type Scheduling } from "@/app/(app)/planner/ScheduleControls";
import { ToastProvider } from "@/components/Toaster";
import type { Post, SocialAccount } from "@/lib/geekapi/publishing/types";

afterEach(cleanup);

const account: SocialAccount = {
  id: "acc-1",
  workspaceId: "ws-1",
  platform: "linkedin_org",
  platformAccountId: "urn:li:organization:123",
  displayName: "Acme Page",
  canRenew: true,
  accessExpiresAt: null,
  refreshExpiresAt: null,
  status: "connected",
  statusReason: null,
  connectedAt: "2026-12-01T00:00:00Z",
  updatedAt: "2026-12-01T00:00:00Z",
  demo: false,
};

const scheduling: Scheduling = { ok: true, accounts: [account] };

function makePost(overrides: Partial<Post> = {}): Post {
  return {
    id: "post-1",
    workspaceId: "ws-1",
    draftId: "draft-1",
    platform: "linkedin",
    postType: "graphic",
    title: "Weekly update",
    bodyText: "Shipping new features.",
    mediaId: null,
    carouselSlides: null,
    hashtags: null,
    status: "scheduled",
    scheduledFor: "2027-01-15T15:00:00Z",
    publishedAt: null,
    errorMessage: null,
    failureKind: null,
    createdAt: "2026-12-26T00:00:00Z",
    updatedAt: "2026-12-26T00:00:00Z",
    accountId: "acc-1",
    preparedAt: null,
    platformPostId: null,
    youTubePrivacy: null,
    youTubeMadeForKids: null,
    youTubeAlteredContent: null,
    linkUrl: null,
    ...overrides,
  };
}

describe("PostLine Reschedule controls", () => {
  it("reschedules a scheduled post to a new future date and time", async () => {
    const calls: [string, string][] = [];
    render(
      <ToastProvider>
        <ul>
          <PostLine
            post={makePost({ status: "scheduled" })}
            scheduling={scheduling}
            onReschedulePost={async (postId, scheduledFor) => {
              calls.push([postId, scheduledFor]);
              return { ok: true, message: "Post rescheduled." };
            }}
          />
        </ul>
      </ToastProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Reschedule" }));
    const input = screen.getByLabelText("New date and time (your time zone)") as HTMLInputElement;
    fireEvent.change(input, { target: { value: "2027-02-20T14:30" } });

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save new time" }));
    });

    assert.equal(calls.length, 1);
    assert.equal(calls[0][0], "post-1");
    assert.equal(new Date(calls[0][1]).toISOString(), new Date("2027-02-20T14:30").toISOString());
    assert.equal(screen.queryByLabelText("New date and time (your time zone)"), null);
  });

  it("allows rescheduling a failed post and refuses past dates", async () => {
    const calls: [string, string][] = [];
    render(
      <ToastProvider>
        <ul>
          <PostLine
            post={makePost({ id: "post-fail", status: "failed", errorMessage: "Google refused the local post." })}
            scheduling={scheduling}
            onReschedulePost={async (postId, scheduledFor) => {
              calls.push([postId, scheduledFor]);
              return { ok: true, message: "Post rescheduled." };
            }}
          />
        </ul>
      </ToastProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Reschedule" }));
    const input = screen.getByLabelText("New date and time (your time zone)") as HTMLInputElement;
    fireEvent.change(input, { target: { value: "2020-01-01T10:00" } });
    fireEvent.click(screen.getByRole("button", { name: "Save new time" }));
    assert.equal(calls.length, 0);

    fireEvent.change(input, { target: { value: "2027-03-01T09:00" } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save new time" }));
    });
    assert.equal(calls.length, 1);
    assert.equal(calls[0][0], "post-fail");
  });

  it("hides Reschedule on published and publishing posts", () => {
    const { rerender } = render(
      <ToastProvider>
        <ul>
          <PostLine post={makePost({ status: "published", publishedAt: "2026-12-26T12:00:00Z" })} scheduling={scheduling} />
        </ul>
      </ToastProvider>,
    );
    assert.equal(screen.queryByRole("button", { name: "Reschedule" }), null);

    rerender(
      <ToastProvider>
        <ul>
          <PostLine post={makePost({ status: "publishing" })} scheduling={scheduling} />
        </ul>
      </ToastProvider>,
    );
    assert.equal(screen.queryByRole("button", { name: "Reschedule" }), null);
  });
});
