import "@/test/dom";
import assert from "node:assert/strict";
import { afterEach, beforeEach, mock, test } from "node:test";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { PlannerCalendar } from "@/components/planner/PlannerCalendar";
import type { Post, SocialAccount } from "@/lib/geekapi/publishing/types";

/** Today is 4 December 2026, so the calendar opens on December. */
beforeEach(() => mock.timers.enable({ apis: ["Date"], now: new Date("2026-12-04T12:00:00Z") }));
afterEach(() => {
  cleanup();
  mock.timers.reset();
});

const account = (id: string, platform: string, displayName: string): SocialAccount => ({
  id,
  workspaceId: "ws-1",
  platform,
  platformAccountId: `${id}-platform`,
  displayName,
  canRenew: true,
  accessExpiresAt: null,
  refreshExpiresAt: null,
  status: "connected",
  statusReason: null,
  connectedAt: "2026-11-15T00:00:00Z",
  updatedAt: "2026-11-15T00:00:00Z",
  demo: false,
});

const ACCOUNTS = [account("acc-li", "linkedin_organization", "Juniper Ledger"), account("acc-fb", "facebook", "Juniper Ledger")];

// Each goes out at 15:00 UTC, which is the same day in every zone from UTC-12 to UTC+8.
const post = (id: string, change: Partial<Post>): Post => ({
  id,
  workspaceId: "ws-1",
  draftId: `draft-${id}`,
  platform: "linkedin",
  postType: "authority_post",
  title: null,
  bodyText: `Post ${id}`,
  mediaId: null,
  carouselSlides: null,
  hashtags: null,
  status: "scheduled",
  scheduledFor: "2026-12-05T15:00:00Z",
  publishedAt: null,
  errorMessage: null,
  createdAt: "2026-12-01T00:00:00Z",
  updatedAt: "2026-12-01T00:00:00Z",
  accountId: "acc-li",
  platformPostId: null,
  preparedAt: null,
  youTubePrivacy: null,
  youTubeMadeForKids: null,
  youTubeAlteredContent: null,
  linkUrl: null,
  failureKind: null,
  ...change,
});

const POSTS = [
  post("a", { bodyText: "Most small businesses close late", status: "published", scheduledFor: "2026-12-02T15:00:00Z", publishedAt: "2026-12-02T15:00:05Z" }),
  post("b", {
    platform: "facebook",
    postType: "short_video",
    title: "Credit line or just borrowing?",
    status: "failed",
    scheduledFor: "2026-12-03T15:00:00Z",
    accountId: "acc-fb",
    errorMessage: "Facebook refused the Reel: this Page's connection has ended.",
  }),
  post("c", { bodyText: "I'm profitable but broke", status: "scheduled", scheduledFor: "2026-12-05T15:00:00Z" }),
];

function shown(posts = POSTS, accounts: SocialAccount[] | null = ACCOUNTS) {
  return render(
    <PlannerCalendar posts={posts} accounts={accounts} accountsProblem={null} runOfDraft={{ "draft-b": "run-9" }} capped={false} />,
  );
}

const month = () => screen.getByRole("region", { name: /\d{4}$/ });
const onCalendar = () =>
  within(month())
    .queryAllByRole("button", { pressed: false })
    .concat(within(month()).queryAllByRole("button", { pressed: true }))
    .map((button) => button.textContent ?? "")
    .filter((text) => text.includes("·"));

test("the calendar opens on this month, each post on its day with its time, place and status", () => {
  shown();
  screen.getByRole("heading", { name: "December 2026" });
  const texts = onCalendar();
  assert.equal(texts.length, 3);
  assert.ok(texts.some((text) => /LinkedIn.*Most small businesses close late.*Published/.test(text)));
  assert.ok(texts.some((text) => /Facebook.*Credit line or just borrowing\?.*Failed/.test(text)));
  const third = screen.getByText("3").closest("td") as HTMLElement;
  within(third).getByText("Credit line or just borrowing?");
});

test("turning a status or an account off hides its posts", () => {
  shown();
  fireEvent.click(screen.getByRole("checkbox", { name: "Failed" }));
  assert.equal(onCalendar().length, 2);
  fireEvent.click(screen.getByRole("checkbox", { name: "Failed" }));
  fireEvent.click(screen.getByRole("checkbox", { name: "LinkedIn Page: Juniper Ledger" }));
  assert.deepEqual(
    onCalendar().map((text) => text.includes("Facebook")),
    [true],
  );
});

test("a failed post picked opens on the right with why it failed, its run, and scheduling it again", () => {
  shown();
  fireEvent.click(within(month()).getByRole("button", { name: /Credit line or just borrowing/ }));
  const picked = within(screen.getByRole("region", { name: "The post picked" }));
  picked.getByRole("heading", { name: /^Thu 3 Dec, / });
  picked.getByText("Facebook Page: Juniper Ledger");
  picked.getByText("Facebook refused the Reel: this Page's connection has ended.");
  assert.equal(picked.getByRole("link", { name: "Open the run" }).getAttribute("href"), "/post/run-9");
  assert.equal(picked.getByRole("link", { name: "Schedule again" }).getAttribute("href"), "/planner?view=list#draft-draft-b");
});

test("the month moves on and back, and Today returns to this month", () => {
  shown();
  fireEvent.click(screen.getByRole("button", { name: "The month after" }));
  screen.getByRole("heading", { name: "January 2027" });
  assert.equal(onCalendar().length, 0);
  fireEvent.click(screen.getByRole("button", { name: "Today" }));
  screen.getByRole("heading", { name: "December 2026" });
  fireEvent.click(screen.getByRole("button", { name: "The month before" }));
  screen.getByRole("heading", { name: "November 2026" });
});

test("a post whose account is gone stays filterable under its own entry, and a status this app does not know is shown as it is", () => {
  shown([...POSTS, post("d", { accountId: null, status: "held" })]);
  screen.getByRole("checkbox", { name: "An account no longer connected" });
  screen.getByRole("checkbox", { name: "Unrecognised status (held)" });
});

test("Not sent is offered as a filter only where a post has it, and a demo account's post says it was not sent and nothing was published", () => {
  shown();
  assert.equal(screen.queryByRole("checkbox", { name: "Not sent" }), null);
  cleanup();

  shown([...POSTS, post("e", { bodyText: "Close the books by day five", status: "not_sent", scheduledFor: "2026-12-07T15:00:00Z" })]);
  screen.getByRole("checkbox", { name: "Not sent" });
  assert.equal(screen.queryByText(/Unrecognised status/), null);
  fireEvent.click(within(month()).getByRole("button", { name: /Close the books by day five/ }));
  const picked = within(screen.getByRole("region", { name: "The post picked" }));
  picked.getByText("Not sent", { selector: "span" });
  picked.getByText("Not sent: demo account. Nothing was published.");
  assert.equal(picked.getByRole("link", { name: "Open its draft" }).getAttribute("href"), "/planner?view=list#draft-draft-e");

  fireEvent.click(screen.getByRole("checkbox", { name: "Not sent" }));
  assert.equal(onCalendar().length, 3);
});
