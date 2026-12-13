import "@/test/set-env";
import "@/test/dom";
import assert from "node:assert/strict";
import { afterEach, beforeEach, mock, test } from "node:test";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { ApproveDaysResult, ApproveResult, EditWordsResult, RescheduleResult } from "@/app/(app)/planner/actions";
import { PlannerCalendar, draftsByDay, nextDay, waitingBetween } from "@/components/planner/PlannerCalendar";
import { ToastProvider } from "@/components/Toaster";
import { DEFAULT_DAILY_PLAN, afterMove, dropOn, moveRefusal, movedSlot, slotOf } from "@/lib/draft-moves";
import type { Post, SocialAccount } from "@/lib/geekapi/publishing/types";
import type { AgentRunDraft, DailyPlanTime, DraftWords } from "@/lib/geekapi/runs/types";
import type { CalendarView } from "@/lib/week";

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

/** An approval that is never expected: the tests that approve pass their own. */
const NO_APPROVAL = async (): Promise<ApproveResult> => {
  throw new Error("Nothing should be approved in this test.");
};

/** A range approval that is never expected: the tests that approve days pass their own. */
const NO_DAYS = async (): Promise<ApproveDaysResult> => {
  throw new Error("No days should be approved in this test.");
};

/** A move that is never expected: the tests that drag a draft pass their own. */
const NO_MOVE = async (): Promise<RescheduleResult> => {
  throw new Error("Nothing should be moved in this test.");
};

/** An edit that is never expected: the tests that edit a draft pass their own. */
const NO_EDIT = async (): Promise<EditWordsResult> => {
  throw new Error("Nothing should be edited in this test.");
};

function calendar(
  posts: Post[],
  accounts: SocialAccount[] | null,
  drafts: AgentRunDraft[],
  approve: (draftId: string) => Promise<ApproveResult>,
  approveDays: (from: string, to: string) => Promise<ApproveDaysResult> = NO_DAYS,
  reschedule: (draftId: string, plannedAt: string) => Promise<RescheduleResult> = NO_MOVE,
  dailyPlan: DailyPlanTime | null = DEFAULT_DAILY_PLAN,
  // The month's tests below were written for the month view; the week's tests pass "week", the view the page opens on.
  view: CalendarView = "month",
  editWords: (draftId: string, words: DraftWords) => Promise<EditWordsResult> = NO_EDIT,
) {
  return (
    <ToastProvider>
    <PlannerCalendar
      posts={posts}
      drafts={drafts}
      accounts={accounts}
      accountsProblem={null}
      runOfDraft={{ "draft-b": "run-9" }}
      capped={false}
      draftsCapped={false}
      approve={approve}
      approveDays={approveDays}
      reschedule={reschedule}
      editWords={editWords}
      dailyPlan={dailyPlan}
      initialView={view}
    />
    </ToastProvider>
  );
}

function shown(
  posts = POSTS,
  accounts: SocialAccount[] | null = ACCOUNTS,
  drafts: AgentRunDraft[] = [],
  approve: (draftId: string) => Promise<ApproveResult> = NO_APPROVAL,
) {
  return render(calendar(posts, accounts, drafts, approve));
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

test("a failed post picked opens in a dialog with why it failed, its run, and removing it there, with no trip to the List view", () => {
  shown();
  assert.equal(screen.queryByText("No post picked"), null);
  assert.equal(screen.queryByRole("dialog", { name: "The post picked" }), null);
  fireEvent.click(within(month()).getByRole("button", { name: /Credit line or just borrowing/ }));
  const picked = within(screen.getByRole("dialog", { name: "The post picked" }));
  picked.getByRole("heading", { name: /^Thu 3 Dec, / });
  picked.getByText("Facebook Page: Juniper Ledger");
  picked.getByText("Facebook refused the Reel: this Page's connection has ended.");
  assert.equal(picked.getByRole("link", { name: "Open the run" }).getAttribute("href"), "/post/run-9");
  picked.getByRole("button", { name: "Remove" });
  assert.equal(picked.queryByRole("link", { name: /Open its draft|Schedule again/ }), null);
  fireEvent.click(picked.getByRole("button", { name: "Close" }));
  assert.equal(screen.queryByRole("dialog", { name: "The post picked" }), null);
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
  const picked = within(screen.getByRole("dialog", { name: "The post picked" }));
  picked.getByText("Not sent", { selector: "span" });
  picked.getByText(/Not sent: demo account\. Nothing was published\./);
  picked.getByRole("button", { name: "Remove" });
  assert.equal(picked.queryByRole("link", { name: "Open its draft" }), null);

  fireEvent.click(screen.getByRole("checkbox", { name: "Not sent" }));
  assert.equal(onCalendar().length, 3);
});

// The daily drafts: one graphic for each place, planned for a day, waiting for Jeff's approval in a modal.
const CAPTION =
  "Most small businesses lose a lead after 5 pm.\n\n  <b>Not bold</b> & not a tag.\nSee https://geekatyourspot.com/use-cases/ad-spend-optimization for the full story.";

const daily = (id: string, change: Partial<AgentRunDraft>): AgentRunDraft => ({
  id,
  workspaceId: "ws-1",
  runId: null,
  method: "daily_post",
  platform: "facebook",
  postType: "graphic",
  title: "Leads go cold after five",
  bodyText: CAPTION,
  mediaId: `media-${id}`,
  carouselSlides: null,
  hashtags: null,
  createdAt: "2026-12-08T06:00:00Z",
  updatedAt: "2026-12-08T06:00:00Z",
  linkUrl: null,
  reviewState: "waiting",
  reviewedAt: null,
  plannedFor: "2026-12-09",
  postKind: "problem",
  ...change,
});

/** A run's draft from a GeekAPI before approvals and the daily posts: it has no day, so it is not on the calendar. */
const RUN_DRAFT: AgentRunDraft = {
  id: "run-draft",
  workspaceId: "ws-1",
  runId: "run-9",
  method: "repurpose",
  platform: "linkedin",
  postType: "authority_post",
  title: null,
  bodyText: "A run's text post",
  mediaId: null,
  carouselSlides: null,
  hashtags: null,
  createdAt: "2026-12-01T00:00:00Z",
  updatedAt: "2026-12-01T00:00:00Z",
  linkUrl: null,
};

const DAILY = [
  daily("daily-gbp", { platform: "google_business" }),
  daily("daily-fb", {}),
  daily("daily-ig", { platform: "instagram", plannedFor: "2026-12-10", postKind: "prize", reviewState: "approved", reviewedAt: "2026-12-08T10:00:00Z" }),
  RUN_DRAFT,
];

/** The draft buttons on the calendar: each opens its draft in a dialog (the day's and the week's Approve open a confirmation instead). */
const draftButtons = () =>
  within(month())
    .queryAllByRole("button")
    .filter((button) => button.getAttribute("aria-haspopup") === "dialog" && !(button.textContent ?? "").startsWith("Approve this"));
const dayCell = (day: string) => within(month()).getByText(day, { selector: "div" }).closest("td") as HTMLElement;
const dialog = () => screen.getByRole("dialog");

test("each daily draft is on the date it is planned for, never moved by the time zone, with its picture, place, kind and badge", () => {
  // Honolulu is ten hours behind UTC: "2026-12-09" read as an instant would land on the 8th there.
  const zone = process.env.TZ;
  process.env.TZ = "Pacific/Honolulu";
  try {
    shown(POSTS, ACCOUNTS, DAILY);
    assert.equal(draftButtons().length, 3);
    assert.equal(within(dayCell("8")).queryAllByRole("button").length, 0);
    const ninth = within(dayCell("9")).getAllByRole("button").filter((button) => button.textContent !== "Approve this day");
    assert.deepEqual(
      ninth.map((button) => button.textContent),
      ["FacebookProblemWaiting for approval", "Google Business ProfileProblemWaiting for approval"],
    );
    assert.equal(ninth[0].querySelector("img")?.getAttribute("src"), "/api/drafts/daily-fb/graphic.jpg?file=media-daily-fb");
    assert.equal(ninth[1].querySelector("img")?.getAttribute("src"), "/api/drafts/daily-gbp/graphic.jpg?file=media-daily-gbp");
    const tenth = within(dayCell("10"));
    tenth.getByText("Instagram");
    tenth.getByText("Prize");
    tenth.getByText("Approved");
    // A draft with no day is not on the calendar, and the posts stay as they are.
    assert.equal(within(month()).queryByText("A run's text post"), null);
    assert.equal(onCalendar().length, 3);
  } finally {
    if (zone === undefined) delete process.env.TZ;
    else process.env.TZ = zone;
  }
  assert.deepEqual([...draftsByDay([daily("late", { plannedFor: "2026-12-31" }), RUN_DRAFT], new Set()).keys()], ["2026-12-31"]);
});

test("a review state is a status filter for the daily drafts, and the account filter leaves them", () => {
  shown(POSTS, ACCOUNTS, DAILY);
  assert.equal(screen.queryByRole("checkbox", { name: "Being rewritten" }), null);
  fireEvent.click(screen.getByRole("checkbox", { name: "Waiting for approval" }));
  assert.deepEqual(
    draftButtons().map((button) => button.textContent),
    ["InstagramPrizeApproved"],
  );
  fireEvent.click(screen.getByRole("checkbox", { name: "Waiting for approval" }));
  fireEvent.click(screen.getByRole("checkbox", { name: "Approved" }));
  assert.equal(draftButtons().length, 2);
  fireEvent.click(screen.getByRole("checkbox", { name: "Approved" }));

  fireEvent.click(screen.getByRole("checkbox", { name: "LinkedIn Page: Juniper Ledger" }));
  assert.equal(draftButtons().length, 3);
  assert.equal(onCalendar().length, 1);
  cleanup();

  // With no daily draft there is no review state to filter by.
  shown(POSTS, ACCOUNTS, [RUN_DRAFT]);
  assert.equal(screen.queryByRole("checkbox", { name: "Waiting for approval" }), null);
  assert.equal(screen.queryByRole("checkbox", { name: "Approved" }), null);
});

test("a daily draft opens in a modal with its picture, headline, caption to edit as plain text, date, place and kind, and Approve", () => {
  shown(POSTS, ACCOUNTS, DAILY);
  const opener = within(dayCell("9")).getByRole("button", { name: /^Facebook/ });
  fireEvent.click(opener);

  const open = dialog();
  assert.equal(open.getAttribute("aria-modal"), "true");
  screen.getByRole("dialog", { name: "Daily draft for Facebook" });
  const inside = within(open);
  const picture = inside.getByRole("img", { name: "The picture for Facebook: Leads go cold after five" });
  assert.equal(picture.getAttribute("src"), "/api/drafts/daily-fb/graphic.jpg?file=media-daily-fb");
  inside.getByText("Leads go cold after five");
  inside.getByText("Wednesday 9 December 2026");
  inside.getByText("Problem");
  inside.getByText("Waiting for approval");

  // The caption is its own text, in a field to edit: whitespace kept, markup and a URL shown as they are, never as an element or a link.
  assert.equal((inside.getByRole("textbox", { name: "Caption" }) as HTMLTextAreaElement).value, CAPTION);
  assert.equal(open.querySelector("b"), null);
  assert.equal(inside.queryAllByRole("link").length, 0);

  const approve = inside.getByRole("button", { name: "Approve" }) as HTMLButtonElement;
  assert.equal(approve.disabled, false);
  inside.getByText("Approving schedules it on its account for its time.");
  // Save (once something changed), Approve and Close are the things to do in it.
  assert.deepEqual(
    inside.getAllByRole("button").map((button) => button.textContent),
    ["Close", "Save", "Approve"],
  );
  assert.equal((inside.getByRole("button", { name: "Save" }) as HTMLButtonElement).disabled, true);
  assert.equal(document.activeElement, inside.getByRole("button", { name: "Close" }));
});

test("a Google Business Profile draft can be approved and scheduled directly on its connected location", () => {
  shown(POSTS, ACCOUNTS, DAILY);
  fireEvent.click(within(dayCell("9")).getByRole("button", { name: /^Google Business Profile/ }));
  const inside = within(dialog());
  inside.getByText("Approving schedules it on its account for its time.");
  assert.equal(inside.queryByText(/not posted from here/i), null);
  assert.equal((inside.getByRole("button", { name: "Approve" }) as HTMLButtonElement).disabled, false);
});

test("Approve sends the draft's id, the modal shows it approved, and the calendar shows it approved once it is read again", async () => {
  const asked: string[] = [];
  const approve = async (draftId: string): Promise<ApproveResult> => {
    asked.push(draftId);
    return {
      ok: true,
      draft: daily("daily-fb", {
        reviewState: "approved",
        reviewedAt: "2026-12-08T11:00:00Z",
        updatedAt: "2026-12-08T11:00:00Z",
        publishState: "waiting_account",
        publishAt: "2026-12-09T12:00:00Z",
      }),
    };
  };
  const { rerender } = shown(POSTS, ACCOUNTS, DAILY, approve);
  fireEvent.click(within(dayCell("9")).getByRole("button", { name: /^Facebook/ }));
  await act(async () => {
    fireEvent.click(within(dialog()).getByRole("button", { name: "Approve" }));
  });

  assert.deepEqual(asked, ["daily-fb"]);
  const inside = within(dialog());
  inside.getByText(
    "You approved it. Its account is not connected yet: it is scheduled once the account connects, if its time has not passed.",
  );
  inside.getByText("Approved");
  const button = inside.getByRole("button", { name: "Approve" }) as HTMLButtonElement;
  assert.equal(button.disabled, true);
  assert.equal(document.getElementById(button.getAttribute("aria-describedby") ?? "")?.textContent, "It is already approved.");

  // The server action reads the planner again: the calendar's copy is approved now.
  const read = DAILY.map((draft) => (draft.id === "daily-fb" ? { ...draft, reviewState: "approved", reviewedAt: "2026-12-08T11:00:00Z" } : draft));
  rerender(calendar(POSTS, ACCOUNTS, read, approve));
  fireEvent.click(within(dialog()).getByRole("button", { name: "Close" }));
  assert.equal(screen.queryByRole("dialog"), null);
  assert.equal(within(dayCell("9")).getByRole("button", { name: /^Facebook/ }).textContent, "FacebookProblemApproved");
});

test("a refused approval shows GeekAPI's sentence, and the draft stays waiting", async () => {
  const refusal = "This draft is being rewritten, so it cannot be approved now.";
  shown(POSTS, ACCOUNTS, DAILY, async () => ({ ok: false, error: refusal }));
  fireEvent.click(within(dayCell("9")).getByRole("button", { name: /^Facebook/ }));
  await act(async () => {
    fireEvent.click(within(dialog()).getByRole("button", { name: "Approve" }));
  });
  const inside = within(dialog());
  assert.equal(inside.getByRole("alert").textContent, refusal);
  inside.getByText("Waiting for approval");
  assert.equal((inside.getByRole("button", { name: "Approve" }) as HTMLButtonElement).disabled, false);
});

test("a draft that is not waiting offers Approve disabled, with the reason", () => {
  for (const [state, reason] of [
    ["rewriting", "It is being rewritten. It can be approved once the rewrite is done and it waits for approval again."],
    ["stopped", "The checks stopped it, so it cannot be approved as it is."],
    ["approved", "It is already approved."],
  ] as const) {
    shown(POSTS, ACCOUNTS, [daily("daily-fb", { reviewState: state })]);
    fireEvent.click(within(dayCell("9")).getByRole("button", { name: /^Facebook/ }));
    const button = within(dialog()).getByRole("button", { name: "Approve" }) as HTMLButtonElement;
    assert.equal(button.disabled, true, state);
    assert.equal(document.getElementById(button.getAttribute("aria-describedby") ?? "")?.textContent, reason, state);
    cleanup();
  }
});

test("Escape and Close close the modal and give focus back to the draft, and Tab stays inside it", () => {
  shown(POSTS, ACCOUNTS, DAILY);
  const opener = within(dayCell("9")).getByRole("button", { name: /^Facebook/ });
  opener.focus();
  fireEvent.click(opener);
  const close = within(dialog()).getByRole("button", { name: "Close" });
  const approve = within(dialog()).getByRole("button", { name: "Approve" });

  approve.focus();
  fireEvent.keyDown(document, { key: "Tab" });
  assert.equal(document.activeElement, close);
  fireEvent.keyDown(document, { key: "Tab", shiftKey: true });
  assert.equal(document.activeElement, approve);

  fireEvent.keyDown(document, { key: "Escape" });
  assert.equal(screen.queryByRole("dialog"), null);
  assert.equal(document.activeElement, opener);

  fireEvent.click(opener);
  fireEvent.click(within(dialog()).getByRole("button", { name: "Close" }));
  assert.equal(screen.queryByRole("dialog"), null);
  assert.equal(document.activeElement, opener);
});

// ----- Campaign drafts and approving a day or a week -----

const campaign = (id: string, platform: string, variant: string, plannedAt: string, change: Partial<AgentRunDraft> = {}): AgentRunDraft =>
  daily(id, {
    method: "campaign_post",
    platform,
    plannedFor: "2026-12-10",
    postKind: "prize",
    campaign: "test-week-1",
    variant,
    callout: { A: "PAYROLL TAXES DONE RIGHT", B: "STILL DOING PAYROLL BY HAND", C: "GET YOUR WEEKENDS BACK" }[variant],
    tool: "Gusto",
    useCase: "AI Payroll Tax",
    plannedAt,
    ...change,
  });

// 9:00 AM, 12:30 PM and 6:00 PM in New York on 10 December 2026, given in the reverse order.
const CAMPAIGN = [
  campaign("c-fb-c", "facebook", "C", "2026-12-10T23:00:00Z"),
  campaign("c-fb-b", "facebook", "B", "2026-12-10T17:30:00Z"),
  campaign("c-ig-a", "instagram", "A", "2026-12-10T14:00:00Z"),
  campaign("c-fb-a", "facebook", "A", "2026-12-10T14:00:00Z"),
];

test("campaign drafts are on their day in the order of their slots, each with its time and its callout", () => {
  const zone = process.env.TZ;
  process.env.TZ = "America/New_York";
  try {
    shown(POSTS, ACCOUNTS, CAMPAIGN);
    const tenth = within(dayCell("10"))
      .getAllByRole("button")
      .filter((button) => button.getAttribute("aria-haspopup") === "dialog" && button.textContent !== "Approve this day");
    assert.deepEqual(
      tenth.map((button) => button.textContent),
      [
        "FacebookPrize9:00 AM · A: PAYROLL TAXES DONE RIGHTWaiting for approval",
        "InstagramPrize9:00 AM · A: PAYROLL TAXES DONE RIGHTWaiting for approval",
        "FacebookPrize12:30 PM · B: STILL DOING PAYROLL BY HANDWaiting for approval",
        "FacebookPrize6:00 PM · C: GET YOUR WEEKENDS BACKWaiting for approval",
      ],
    );
    fireEvent.click(tenth[2]);
    const inside = within(dialog());
    screen.getByRole("dialog", { name: "Campaign draft for Facebook" });
    inside.getByText("B: STILL DOING PAYROLL BY HAND");
    inside.getByText("Gusto");
    inside.getByText("AI Payroll Tax");
    inside.getByText("test-week-1");
  } finally {
    if (zone === undefined) delete process.env.TZ;
    else process.env.TZ = zone;
  }
});

test("only drafts waiting for approval are counted for a day or a week", () => {
  const drafts = [...CAMPAIGN, ...DAILY, campaign("c-li-a", "linkedin", "A", "2026-12-10T14:00:00Z", { reviewState: "approved" })];
  assert.deepEqual(waitingBetween(drafts, "2026-12-10", "2026-12-10").map((draft) => draft.id).sort(), ["c-fb-a", "c-fb-b", "c-fb-c", "c-ig-a"]);
  assert.equal(waitingBetween(drafts, "2026-12-06", "2026-12-12").length, 6);
  assert.equal(waitingBetween(drafts, "2026-12-11", "2026-12-12").length, 0);
});

test("Approve this day asks first, Cancel approves nothing, and confirming approves that day's waiting drafts", async () => {
  const asked: [string, string][] = [];
  const approveDays = async (from: string, to: string): Promise<ApproveDaysResult> => {
    asked.push([from, to]);
    return {
      ok: true,
      approved: [
        { ...CAMPAIGN[3], reviewState: "approved", publishState: "scheduled", publishAt: "2026-12-10T14:00:00Z", postId: "post-1" },
        { ...CAMPAIGN[2], reviewState: "approved", publishState: "scheduled", publishAt: "2026-12-10T14:00:00Z", postId: "post-2" },
        { ...CAMPAIGN[1], reviewState: "approved", publishState: "waiting_account", publishAt: "2026-12-10T17:30:00Z" },
        { ...CAMPAIGN[0], reviewState: "approved", publishState: "missed", publishAt: "2026-12-10T23:00:00Z" },
      ],
    };
  };
  render(calendar(POSTS, ACCOUNTS, [...CAMPAIGN, ...DAILY], NO_APPROVAL, approveDays));
  // The 9th has two waiting daily drafts, the 10th four waiting campaign drafts; the 10th's approved Instagram draft is not counted.
  assert.equal(within(dayCell("8")).queryByRole("button", { name: "Approve this day" }), null);
  const opener = within(dayCell("10")).getByRole("button", { name: "Approve this day" });
  fireEvent.click(opener);
  const inside = within(screen.getByRole("dialog", { name: "Approve this day" }));
  inside.getByText("Approve the 4 drafts waiting for approval on Thursday 10 December 2026?");
  inside.getByText(/Approving schedules each one on its account for its time\./);
  inside.getByText(/whose time\s+has passed is missed, never published late\./);
  assert.equal(document.activeElement, inside.getByRole("button", { name: "Cancel" }));

  fireEvent.click(inside.getByRole("button", { name: "Cancel" }));
  assert.equal(screen.queryByRole("dialog"), null);
  assert.deepEqual(asked, []);
  assert.equal(document.activeElement, opener);

  fireEvent.click(opener);
  await act(async () => {
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Approve 4 drafts" }));
  });
  assert.deepEqual(asked, [["2026-12-10", "2026-12-10"]]);
  within(screen.getByRole("dialog")).getByText("You approved 4 drafts: 2 scheduled, 1 waiting for the account to connect, 1 missed.");
});

test("Approve this week approves the waiting drafts from its Sunday to its Saturday, and a refusal is GeekAPI's sentence", async () => {
  const asked: [string, string][] = [];
  const approveDays = async (from: string, to: string): Promise<ApproveDaysResult> => {
    asked.push([from, to]);
    return { ok: false, error: "At most 31 days are approved at once." };
  };
  render(calendar(POSTS, ACCOUNTS, [...CAMPAIGN, ...DAILY], NO_APPROVAL, approveDays));
  const weeks = within(month()).getAllByRole("button", { name: "Approve this week" });
  assert.equal(weeks.length, 1);
  fireEvent.click(weeks[0]);
  within(screen.getByRole("dialog", { name: "Approve this week" })).getByText(
    "Approve the 6 drafts waiting for approval on Sunday 6 December 2026 to Saturday 12 December 2026?",
  );
  await act(async () => {
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Approve 6 drafts" }));
  });
  assert.deepEqual(asked, [["2026-12-06", "2026-12-12"]]);
  within(screen.getByRole("dialog")).getByText("At most 31 days are approved at once.");
});

test("an approved draft says where its publishing stands: scheduled for its time, waiting for its account, or missed", () => {
  const zone = process.env.TZ;
  process.env.TZ = "America/New_York";
  try {
    // Today is 4 December 2026 at noon UTC.
    const approved = (draft: AgentRunDraft, change: Partial<AgentRunDraft>): AgentRunDraft => ({ ...draft, reviewState: "approved", ...change });
    shown(POSTS, ACCOUNTS, [
      approved(CAMPAIGN[3], { publishState: "scheduled", publishAt: "2026-12-10T14:00:00Z", postId: "post-1" }),
      approved(CAMPAIGN[2], { publishState: "waiting_account", publishAt: "2026-12-10T14:00:00Z", publishNote: "No Instagram account is connected yet." }),
      approved(CAMPAIGN[1], { publishState: "missed", publishAt: "2026-12-10T17:30:00Z", publishNote: "Its slot had passed." }),
      approved(CAMPAIGN[0], { publishState: "waiting_account", publishAt: "2026-12-03T23:00:00Z", plannedFor: "2026-12-03" }),
    ]);
    const tenth = within(dayCell("10"));
    tenth.getByText("Scheduled for 9:00 AM");
    tenth.getByText("Approved, waiting for the account to connect");
    tenth.getByText("Missed");
    // Still waiting for its account once its time has passed: missed, never published late.
    within(dayCell("3")).getByText("Missed");
    // Nothing on these days waits for approval, so there is nothing to approve in one go.
    assert.equal(within(month()).queryByRole("button", { name: "Approve this day" }), null);

    fireEvent.click(tenth.getByRole("button", { name: /Approved, waiting for the account to connect/ }));
    const inside = within(dialog());
    inside.getByText("No Instagram account is connected yet.");
    assert.equal((inside.getByRole("button", { name: "Approve" }) as HTMLButtonElement).disabled, true);
  } finally {
    if (zone === undefined) delete process.env.TZ;
    else process.env.TZ = zone;
  }
});

test("a draft drawn again shows its new picture: its picture's address names its new file", () => {
  const { rerender } = shown(POSTS, ACCOUNTS, CAMPAIGN);
  const src = () => within(dayCell("10")).getByRole("button", { name: /^Facebook.*6:00 PM|^Facebook.*C:/ }).querySelector("img")?.getAttribute("src");
  assert.equal(src(), "/api/drafts/c-fb-c/graphic.jpg?file=media-c-fb-c");
  // The redraw gives the draft a new file; the page reads the drafts again and the picture's address changes with it.
  const redrawn = CAMPAIGN.map((draft) => (draft.id === "c-fb-c" ? { ...draft, mediaId: "media-c-fb-c-v2" } : draft));
  rerender(calendar(POSTS, ACCOUNTS, redrawn, NO_APPROVAL));
  assert.equal(src(), "/api/drafts/c-fb-c/graphic.jpg?file=media-c-fb-c-v2");
});

// ----- Moving a draft to another day by dragging it -----

const NOW = new Date("2026-12-04T12:00:00Z");
const NEW_YORK = { hour: 7, timeZone: "America/New_York" };

test("a draft's time is a campaign's slot in New York, or a daily draft's day at its plan's hour in its plan's zone", () => {
  // A campaign draft's slot is its planned instant, held on New York's wall clock.
  assert.deepEqual(slotOf(CAMPAIGN[1], NEW_YORK), { at: "2026-12-10T17:30:00Z", zone: "America/New_York" });
  assert.deepEqual(slotOf(CAMPAIGN[1], null), { at: "2026-12-10T17:30:00Z", zone: "America/New_York" });
  // A daily draft waiting for approval has no instant yet: its day at the plan's hour, 7:00 AM in New York by default.
  assert.deepEqual(slotOf(DAILY[1], DEFAULT_DAILY_PLAN), { at: "2026-12-09T12:00:00.000Z", zone: "America/New_York" });
  assert.deepEqual(slotOf(DAILY[1], { hour: 18, timeZone: "America/Los_Angeles" }), { at: "2026-12-10T02:00:00.000Z", zone: "America/Los_Angeles" });
  // A zone this computer does not know is New York's, as GeekAPI reads it.
  assert.deepEqual(slotOf(DAILY[1], { hour: 7, timeZone: "Mars/Olympus_Mons" }), { at: "2026-12-09T12:00:00.000Z", zone: "America/New_York" });
  // Once approved, the instant it publishes at; with the plan unread and no instant, its time is not known.
  assert.deepEqual(slotOf({ ...DAILY[1], publishAt: "2026-12-09T13:00:00Z" }, null), { at: "2026-12-09T13:00:00Z", zone: "America/New_York" });
  assert.equal(slotOf(DAILY[1], null), null);
  assert.equal(slotOf(RUN_DRAFT, NEW_YORK), null);
});

test("a draft moves to a time ahead unless it is being sent, published or rewritten; a missed, refused, stopped or past due one moves too", () => {
  const refusal = (draft: AgentRunDraft, post: Pick<Post, "status"> | null = null, daily: typeof NEW_YORK | null = NEW_YORK) =>
    moveRefusal(draft, slotOf(draft, daily), post, NOW);
  const approved = (publishState: string | null) => ({ ...CAMPAIGN[3], reviewState: "approved", publishState, publishAt: "2026-12-10T14:00:00Z" });

  assert.equal(refusal(DAILY[1]), null);
  assert.equal(refusal(CAMPAIGN[0]), null);
  for (const state of ["waiting_account", "scheduling", "scheduled"]) assert.equal(refusal(approved(state)), null, state);
  assert.equal(refusal(approved("scheduled"), { status: "scheduled" }), null);

  // Never published, and cannot where it stands: it moves, and GeekAPI brings it back waiting for approval.
  assert.equal(refusal(approved("missed")), null);
  assert.equal(refusal(approved("refused")), null);
  assert.equal(refusal({ ...DAILY[1], reviewState: "stopped" }), null);
  assert.equal(refusal(approved("scheduled"), { status: "failed" }), null);
  // Its time has passed: 7:00 AM in New York on 3 December, the day before today. It moves, still waiting.
  assert.equal(refusal({ ...DAILY[1], plannedFor: "2026-12-03" }), null);

  assert.equal(refusal(approved(null)), "It is approved but was never scheduled, so it does not move.");
  assert.match(refusal(approved("held")) ?? "", /does not know the publishing state "held"/);
  assert.equal(refusal(approved("scheduled"), { status: "publishing" }), "It is being sent now, so it does not move.");
  assert.equal(refusal(approved("scheduled"), { status: "published" }), "It is published, so it does not move.");
  assert.equal(refusal(approved("missed"), { status: "published" }), "It is published, so it does not move.");
  assert.equal(refusal({ ...DAILY[1], reviewState: "rewriting" }), "It is being rewritten, so it does not move until the rewrite is done.");
  assert.equal(refusal(DAILY[1], null, null), "Its time is not known here, because your daily plan could not be read, so it does not move.");
  assert.equal(refusal(RUN_DRAFT), "Only a daily or campaign draft planned for a day moves on the calendar.");
});

test("a draft dropped on another day keeps its time of day in New York, across daylight saving, and its own day or a past one does not move it", () => {
  const slot = slotOf(CAMPAIGN[3], null)!;
  assert.deepEqual(dropOn(CAMPAIGN[3], slot, "2026-12-11", NOW, "America/New_York"), { ok: true, at: "2026-12-11T14:00:00.000Z" });
  assert.deepEqual(dropOn(CAMPAIGN[0], slotOf(CAMPAIGN[0], null)!, "2026-12-31", NOW, "UTC"), { ok: true, at: "2026-12-31T23:00:00.000Z" });
  assert.deepEqual(dropOn(CAMPAIGN[3], slot, "2026-12-10", NOW, "America/New_York"), { ok: false, same: true, reason: "It is already on this day." });
  assert.deepEqual(dropOn(CAMPAIGN[3], slot, "2026-12-03", NOW, "America/New_York"), {
    ok: false,
    same: false,
    reason: "Its time on that day, Thu 3 Dec, 9:00 AM, has passed, so it does not move there.",
  });
  // Today at 9:00 AM in New York is 14:00 UTC, two hours ahead of now: it may go there. At 7:00 AM, it has passed.
  assert.equal(dropOn(CAMPAIGN[3], slot, "2026-12-04", NOW, "UTC").ok, true);
  assert.equal(dropOn(DAILY[1], slotOf(DAILY[1], NEW_YORK)!, "2026-12-04", NOW, "UTC").ok, false);
  // 9:00 AM is 14:00 UTC in winter and 13:00 UTC once the clocks go forward on 14 March 2027, and 14:00 again after 7 November.
  const march = slotOf({ ...CAMPAIGN[3], plannedFor: "2027-03-12", plannedAt: "2027-03-12T14:00:00Z" }, null)!;
  assert.equal(movedSlot(march, "2027-03-13"), "2027-03-13T14:00:00.000Z");
  assert.equal(movedSlot(march, "2027-03-15"), "2027-03-15T13:00:00.000Z");
  assert.equal(movedSlot(march, "2027-11-08"), "2027-11-08T14:00:00.000Z");
});

test("a move puts the draft on its new day at its new time, with its publishing and its scheduled post, and leaves the rest", () => {
  const draft = { ...CAMPAIGN[3], reviewState: "approved", publishState: "scheduled", publishAt: "2026-12-10T14:00:00Z", postId: "c" };
  const moved = afterMove([draft, CAMPAIGN[0]], POSTS, { draftId: draft.id, day: "2026-12-12", at: "2026-12-12T14:00:00.000Z" });
  assert.deepEqual(
    [moved.drafts[0].plannedFor, moved.drafts[0].plannedAt, moved.drafts[0].publishAt],
    ["2026-12-12", "2026-12-12T14:00:00.000Z", "2026-12-12T14:00:00.000Z"],
  );
  assert.equal(moved.drafts[1], CAMPAIGN[0]);
  assert.equal(moved.posts.find((post) => post.id === "c")?.scheduledFor, "2026-12-12T14:00:00.000Z");
  assert.equal(moved.posts.find((post) => post.id === "a"), POSTS[0]);
  // A waiting draft has no publishing to move.
  assert.equal(afterMove([DAILY[1]], POSTS, { draftId: "daily-fb", day: "2026-12-11", at: "2026-12-11T12:00:00.000Z" }).drafts[0].publishAt, undefined);
});

test("an arrow key carries a draft to the next day that way, and no further than the calendar's edge", () => {
  const rect = (column: number, row: number) => ({ left: column * 100, top: row * 120, width: 100, height: 120, right: column * 100 + 100, bottom: row * 120 + 120 });
  const days = new Map([
    ["mon", rect(0, 0)],
    ["tue", rect(1, 0)],
    ["next-mon", rect(0, 1)],
    ["next-tue", rect(1, 1)],
  ]);
  const at = (code: string, overId: string) => {
    const day = days.get(overId)!;
    // The card sits near the top of its day, above the day's middle.
    const card = { left: day.left + 5, top: day.top + 20, width: 90, height: 40, right: day.left + 95, bottom: day.top + 60 };
    return nextDay(new KeyboardEvent("keydown", { code }), {
      active: "draft",
      currentCoordinates: { x: card.left, y: card.top },
      context: {
        collisionRect: card,
        droppableRects: days,
        droppableContainers: { getEnabled: () => [...days.keys()].map((id) => ({ id })) },
        over: { id: overId },
      } as unknown as Parameters<typeof nextDay>[1]["context"],
    });
  };
  // The carried card's middle lands on the next day's middle, stepping from the day it is over, never back onto it.
  assert.deepEqual(at("ArrowRight", "mon"), { x: 105, y: 40 });
  assert.deepEqual(at("ArrowDown", "mon"), { x: 5, y: 160 });
  assert.deepEqual(at("ArrowLeft", "next-tue"), { x: 5, y: 160 });
  assert.deepEqual(at("ArrowUp", "next-tue"), { x: 105, y: 40 });
  assert.equal(at("ArrowUp", "mon"), undefined);
  assert.equal(at("ArrowRight", "tue"), undefined);
  assert.equal(at("KeyA", "mon"), undefined);
});

/** The draft cards that may be dragged, by their text: dnd-kit names each one draggable to a screen reader. */
const draggable = () => draftButtons().filter((button) => button.getAttribute("aria-roledescription") === "draggable");

test("only a draft that may move can be dragged; one that may not says why, and still opens; a missed or past due one is dragged, muted", () => {
  const zone = process.env.TZ;
  process.env.TZ = "America/New_York";
  try {
    const approved = (draft: AgentRunDraft, change: Partial<AgentRunDraft>): AgentRunDraft => ({ ...draft, reviewState: "approved", ...change });
    const drafts = [
      DAILY[1],
      approved(CAMPAIGN[3], { publishState: "scheduled", publishAt: "2026-12-10T14:00:00Z", postId: "c" }),
      approved(CAMPAIGN[2], { publishState: "missed", publishAt: "2026-12-10T14:00:00Z" }),
      approved(CAMPAIGN[1], { publishState: "scheduled", publishAt: "2026-12-10T17:30:00Z", postId: "a" }),
      { ...CAMPAIGN[0], reviewState: "rewriting" },
      daily("daily-past", { platform: "linkedin", plannedFor: "2026-12-02" }),
    ];
    shown(POSTS, ACCOUNTS, drafts);
    assert.deepEqual(
      draggable().map((button) => button.textContent),
      [
        "LinkedInProblemWaiting for approvalPast dueDrag to a new time to revive it.",
        "FacebookProblemWaiting for approval",
        "FacebookPrize9:00 AM · A: PAYROLL TAXES DONE RIGHTScheduled for 9:00 AM",
        // Missed says so already, so it is not also Past due.
        "InstagramPrize9:00 AM · A: PAYROLL TAXES DONE RIGHTMissedDrag to a new time to revive it.",
      ],
    );
    const card = (name: RegExp) => within(month()).getByRole("button", { name });
    const reason = (name: RegExp) => card(name).getAttribute("title");
    // Its post (post "a") is published already, and C is being rewritten: neither is dragged.
    assert.equal(reason(/B: STILL DOING PAYROLL BY HAND/), "It is published, so it does not move.");
    assert.equal(reason(/C: GET YOUR WEEKENDS BACK/), "It is being rewritten, so it does not move until the rewrite is done.");
    // The missed and past due ones say why and that a drag revives them, look muted, and are grabbed like any other.
    assert.equal(reason(/^Instagram/), "It was missed. Drag to a new time to revive it.");
    assert.equal(reason(/^LinkedIn/), "Its time has passed. Drag to a new time to revive it.");
    for (const name of [/^Instagram/, /^LinkedIn/]) {
      assert.equal(card(name).getAttribute("data-stale"), "true");
      assert.match(card(name).className, /bg-ground/);
      assert.match(card(name).className, /cursor-grab/);
    }
    assert.equal(card(/^Facebook.*Waiting/).getAttribute("title"), null);
    assert.equal(card(/^Facebook.*Waiting/).getAttribute("data-stale"), null);
    assert.doesNotMatch(card(/^Facebook.*Waiting/).className, /bg-ground/);
    screen.getByText(
      "Drag a daily or campaign draft to another day to move it there. It keeps its time of day. A missed or past due draft moves too: dropped at a time ahead, it waits for approval again.",
    );

    fireEvent.click(card(/^LinkedIn/));
    screen.getByRole("dialog", { name: "Daily draft for LinkedIn" });
  } finally {
    if (zone === undefined) delete process.env.TZ;
    else process.env.TZ = zone;
  }
  cleanup();

  // With nothing missed or past due, the calendar does not speak of them.
  shown(POSTS, ACCOUNTS, [DAILY[1]]);
  screen.getByText("Drag a daily or campaign draft to another day to move it there. It keeps its time of day.");
  cleanup();

  // With the daily plan unread, a waiting daily draft's time is not known, so it stays, and nothing says drafts can be dragged.
  render(calendar(POSTS, ACCOUNTS, [DAILY[1]], NO_APPROVAL, NO_DAYS, NO_MOVE, null));
  assert.equal(draggable().length, 0);
  assert.equal(screen.queryByText(/Drag a daily or campaign draft/), null);
});

/**
 * jsdom lays nothing out, so each day is given a box by its place in the table: 100 by 120 pixels, a column for each weekday and a
 * row for each week; anything inside a day is a smaller box inside it. The lifted copy dnd-kit places over the page is where its
 * style puts it.
 */
function layOut(): () => void {
  const original = Element.prototype.getBoundingClientRect;
  Element.prototype.getBoundingClientRect = function (this: Element) {
    const lifted = this.closest<HTMLElement>('[style*="position: fixed"]');
    if (lifted) {
      const { top, left, width, height } = lifted.style;
      return new DOMRect(parseFloat(left), parseFloat(top), parseFloat(width), parseFloat(height));
    }
    const cell = this.closest("td");
    const row = cell?.parentElement;
    if (!cell || !(row instanceof HTMLTableRowElement)) return new DOMRect(0, 0, 0, 0);
    const x = cell.cellIndex * 100;
    const y = row.rowIndex * 120;
    return this === cell ? new DOMRect(x, y, 100, 120) : new DOMRect(x + 5, y + 20, 90, 40);
  };
  return () => {
    Element.prototype.getBoundingClientRect = original;
  };
}

/** Lets dnd-kit's keyboard listener, added after a tick, and React's updates catch up. */
const tick = () => act(async () => new Promise((resolve) => setTimeout(resolve, 0)));
const key = async (code: string) => {
  await act(async () => {
    fireEvent.keyDown(document.activeElement ?? document.body, { code, key: code === "Space" ? " " : code });
  });
  await tick();
};
const facebookOn = (day: string) => within(dayCell(day)).queryByRole("button", { name: /^Facebook/ });

test("a draft picked up with Space and carried with the arrow keys moves at once, and GeekAPI's answer read again keeps it there", async () => {
  const restore = layOut();
  const zone = process.env.TZ;
  // Tokyo is fourteen hours ahead of New York: the draft lands on the day it is dropped on all the same, at 7:00 AM in New York.
  process.env.TZ = "Asia/Tokyo";
  try {
    const asked: [string, string][] = [];
    let answer: (result: RescheduleResult) => void = () => {};
    const reschedule = (draftId: string, plannedAt: string) => {
      asked.push([draftId, plannedAt]);
      return new Promise<RescheduleResult>((resolve) => (answer = resolve));
    };
    const { rerender } = render(calendar(POSTS, ACCOUNTS, [DAILY[1]], NO_APPROVAL, NO_DAYS, reschedule));
    const card = facebookOn("9")!;
    card.focus();
    await key("Space");
    await tick();
    assert.equal(card.getAttribute("aria-pressed"), "true");
    // Each day before today refuses it; today does too, since 7:00 AM in New York has passed. Tomorrow and on take it.
    assert.equal(dayCell("3").getAttribute("data-drop"), "refused");
    assert.equal(dayCell("4").getAttribute("data-drop"), "refused");
    assert.equal(dayCell("9").getAttribute("data-drop"), "own");
    assert.equal(dayCell("10").getAttribute("data-drop"), "allowed");
    await key("ArrowRight");
    await key("Space");

    assert.deepEqual(asked, [["daily-fb", "2026-12-10T12:00:00.000Z"]]);
    assert.equal(facebookOn("9"), null);
    const moving = facebookOn("10")!;
    assert.equal(moving.getAttribute("aria-busy"), "true");
    assert.equal(dayCell("10").getAttribute("data-drop"), null);

    // GeekAPI answers, and the server action reads the planner again: the draft is on the 10th as GeekAPI has it.
    const read = { ...DAILY[1], plannedFor: "2026-12-10", plannedAt: "2026-12-10T12:00:00Z" };
    await act(async () => {
      answer({ ok: true, draft: read });
      rerender(calendar(POSTS, ACCOUNTS, [read], NO_APPROVAL, NO_DAYS, reschedule));
    });
    assert.equal(facebookOn("9"), null);
    assert.equal(facebookOn("10")?.getAttribute("aria-busy"), null);
    assert.equal(screen.queryByRole("alert"), null);
  } finally {
    restore();
    if (zone === undefined) delete process.env.TZ;
    else process.env.TZ = zone;
  }
});

test("a move GeekAPI refuses puts the draft back and says GeekAPI's sentence", async () => {
  const restore = layOut();
  try {
    const refusal = "This draft's post is being sent, so it was not moved.";
    render(calendar(POSTS, ACCOUNTS, [DAILY[1]], NO_APPROVAL, NO_DAYS, async () => ({ ok: false, error: refusal })));
    facebookOn("9")!.focus();
    await key("Space");
    await key("ArrowDown");
    await key("Space");
    assert.ok(facebookOn("9"));
    assert.equal(within(month()).getByRole("alert").textContent, `The Facebook draft was not moved to Wednesday 16 December 2026: ${refusal}Dismiss`);
    fireEvent.click(within(month()).getByRole("button", { name: "Dismiss" }));
    assert.equal(screen.queryByRole("alert"), null);
  } finally {
    restore();
  }
});

test("a draft dropped on a day whose time has passed, or on its own day, or let go with Escape, stays, and nothing is asked", async () => {
  const restore = layOut();
  try {
    render(calendar(POSTS, ACCOUNTS, [DAILY[1]], NO_APPROVAL, NO_DAYS, NO_MOVE));
    const card = facebookOn("9")!;
    card.focus();
    // Up a week is the 2nd, which has passed.
    await key("Space");
    await key("ArrowUp");
    await key("Space");
    assert.ok(facebookOn("9"));
    assert.equal(
      within(month()).getByRole("alert").firstChild?.textContent,
      "The Facebook draft was not moved. Its time on that day, Wed 2 Dec, 7:00 AM, has passed, so it does not move there.",
    );

    // Its own day, and Escape.
    facebookOn("9")!.focus();
    await key("Space");
    assert.equal(screen.queryByRole("alert"), null);
    await key("Space");
    facebookOn("9")!.focus();
    await key("Space");
    await key("ArrowRight");
    await key("Escape");
    assert.ok(facebookOn("9"));
    assert.equal(screen.queryByRole("alert"), null);

    // The Space that picked it up, and the key that let it go, do not click it when they come up; a key after that does.
    assert.equal(fireEvent.keyUp(facebookOn("9")!, { code: "Escape", key: "Escape" }), false);
    assert.equal(fireEvent.keyUp(facebookOn("9")!, { code: "Space", key: " " }), true);
    fireEvent.click(facebookOn("9")!);
    screen.getByRole("dialog", { name: "Daily draft for Facebook" });
  } finally {
    restore();
  }
});

// ----- Reviving a missed or past due draft by dragging it to a time ahead -----

/** A campaign draft approved for 9:00 AM in New York on Thursday 3 December, missed: its slot passed before it could be scheduled. */
const MISSED = campaign("c-fb-a", "facebook", "A", "2026-12-03T14:00:00Z", {
  plannedFor: "2026-12-03",
  reviewState: "approved",
  reviewedAt: "2026-12-02T10:00:00Z",
  publishState: "missed",
  publishAt: "2026-12-03T14:00:00Z",
  publishNote: "Its slot had passed before it could be scheduled.",
});
const badgeOf = (card: HTMLElement) => [...card.querySelectorAll("span.rounded-full")].map((badge) => badge.textContent);

test("a missed draft dragged to a day ahead comes back waiting for approval at once, and GeekAPI's answer read again keeps it so", async () => {
  const restore = layOut();
  try {
    const asked: [string, string][] = [];
    let answer: (result: RescheduleResult) => void = () => {};
    const reschedule = (draftId: string, plannedAt: string) => {
      asked.push([draftId, plannedAt]);
      return new Promise<RescheduleResult>((resolve) => (answer = resolve));
    };
    const { rerender } = render(calendar(POSTS, ACCOUNTS, [MISSED], NO_APPROVAL, NO_DAYS, reschedule));
    const card = facebookOn("3")!;
    assert.deepEqual(badgeOf(card), ["Missed"]);
    card.focus();
    await key("Space");
    // Its own day, and the days before, refuse it; today at 9:00 AM in New York is two hours ahead, and takes it.
    assert.equal((within(month()).getByText("1 Dec", { selector: "div" }).closest("td") as HTMLElement).getAttribute("data-drop"), "refused");
    assert.equal(dayCell("3").getAttribute("data-drop"), "own");
    assert.equal(dayCell("4").getAttribute("data-drop"), "allowed");
    await key("ArrowRight");
    await key("Space");

    assert.deepEqual(asked, [["c-fb-a", "2026-12-04T14:00:00.000Z"]]);
    assert.equal(facebookOn("3"), null);
    const moving = facebookOn("4")!;
    assert.equal(moving.getAttribute("aria-busy"), "true");
    // Waiting for approval again, with no approval and no publishing: not missed, not muted, nothing to revive.
    assert.deepEqual(badgeOf(moving), ["Waiting for approval"]);
    assert.equal(moving.getAttribute("data-stale"), null);

    const read: AgentRunDraft = {
      ...MISSED,
      plannedFor: "2026-12-04",
      plannedAt: "2026-12-04T14:00:00Z",
      reviewState: "waiting",
      reviewedAt: null,
      publishState: null,
      publishAt: null,
      publishNote: null,
      updatedAt: "2026-12-04T12:00:01Z",
    };
    await act(async () => {
      answer({ ok: true, draft: read });
      rerender(calendar(POSTS, ACCOUNTS, [read], NO_APPROVAL, NO_DAYS, reschedule));
    });
    assert.equal(facebookOn("4")?.getAttribute("aria-busy"), null);
    assert.deepEqual(badgeOf(facebookOn("4")!), ["Waiting for approval"]);
    assert.equal(screen.queryByRole("alert"), null);
  } finally {
    restore();
  }
});

test("a revival GeekAPI refuses puts the missed draft back as it was, and says GeekAPI's sentence as it is", async () => {
  const restore = layOut();
  try {
    const refusal = "Another Facebook draft of this campaign holds that time.";
    render(calendar(POSTS, ACCOUNTS, [MISSED], NO_APPROVAL, NO_DAYS, async () => ({ ok: false, error: refusal })));
    facebookOn("3")!.focus();
    await key("Space");
    await key("ArrowRight");
    await key("Space");
    assert.equal(facebookOn("4"), null);
    const back = facebookOn("3")!;
    assert.deepEqual(badgeOf(back), ["Missed"]);
    assert.equal(back.getAttribute("data-stale"), "true");
    assert.equal(within(month()).getByRole("alert").firstChild?.textContent, `The Facebook draft was not moved to Friday 4 December 2026: ${refusal}`);
  } finally {
    restore();
  }
});

test("picking a scheduled graphic post on the calendar renders its ad creative lazily with an error fallback", () => {
  const graphicDraft = campaign("draft-ad-1", "facebook", "A", "2026-12-05T15:00:00Z", {
    mediaId: "media-ad-99",
    title: "Q1 IT Checklist",
  });
  const graphicPost: Post = {
    ...POSTS[0],
    id: "post-ad-1",
    draftId: "draft-ad-1",
    postType: "graphic",
    platform: "facebook",
    title: "Q1 IT Checklist",
    mediaId: "media-ad-99",
    scheduledFor: "2026-12-05T15:00:00Z",
    status: "scheduled",
  };
  // Its draft is not among the drafts read (deleted, or older than the newest read), so the post opens on its own.
  void graphicDraft;
  render(calendar([graphicPost], ACCOUNTS, [], NO_APPROVAL));
  fireEvent.click(within(month()).getByRole("button", { name: /Q1 IT Checklist/ }));
  const detail = screen.getByRole("dialog", { name: "The post picked" });
  const img = within(detail).getByRole("img");
  assert.equal(img.getAttribute("src"), "/api/drafts/draft-ad-1/graphic.jpg?file=media-ad-99");
  assert.equal(img.getAttribute("loading"), "lazy");
  fireEvent.error(img);
  assert.equal(within(detail).queryByRole("img"), null);
  within(detail).getByText("Ad graphic not available on media server");
});

test("picking a post whose daily or campaign draft is listed opens that draft's modal with the post's own controls, never the List view", () => {
  const graphicDraft = campaign("draft-ad-2", "facebook", "A", "2026-12-05T15:00:00Z", {
    mediaId: "media-ad-98",
    title: "Q2 IT Checklist",
    publishState: "scheduled",
    publishAt: "2026-12-05T15:00:00Z",
    postId: "post-ad-2",
  });
  const graphicPost: Post = {
    ...POSTS[0],
    id: "post-ad-2",
    draftId: "draft-ad-2",
    postType: "graphic",
    platform: "facebook",
    title: "Q2 IT Checklist",
    mediaId: "media-ad-98",
    scheduledFor: "2026-12-05T15:00:00Z",
    status: "scheduled",
  };
  render(calendar([graphicPost], ACCOUNTS, [graphicDraft], NO_APPROVAL));
  const cards = within(month()).getAllByRole("button", { name: /Q2 IT Checklist/ });
  fireEvent.click(cards[0]);
  assert.equal(screen.queryByRole("dialog", { name: "The post picked" }), null);
  const posts = within(screen.getByRole("region", { name: "Its post" }));
  posts.getByRole("button", { name: "Send now" });
  posts.getByRole("button", { name: "Unschedule" });
  assert.equal(screen.queryByRole("link", { name: /Open its draft|Open in List/ }), null);
});
