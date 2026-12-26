import "@/test/set-env";
import "@/test/dom";
import assert from "node:assert/strict";
import { afterEach, beforeEach, mock, test } from "node:test";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { ApproveDaysResult, ApproveResult, EditWordsResult, RescheduleResult } from "@/app/(app)/planner/actions";
import { REVIVE_NOTE } from "@/components/planner/DailyDraftDialog";
import { MOVE_TO_RETRY } from "@/lib/publish-state";
import { PlannerCalendar } from "@/components/planner/PlannerCalendar";
import { ToastProvider } from "@/components/Toaster";
import { BRAND } from "@/lib/draft-edit";
import { DEFAULT_DAILY_PLAN, canReplaceFailedPost } from "@/lib/draft-moves";
import type { Post } from "@/lib/geekapi/publishing/types";
import type { AgentRunDraft, DailyPlanTime, DraftWords } from "@/lib/geekapi/runs/types";
import type { CalendarView } from "@/lib/week";

/** Today is Friday 4 December 2026 at noon UTC, 7:00 AM in New York, so the week opens on Sunday 29 November. */
beforeEach(() => mock.timers.enable({ apis: ["Date"], now: new Date("2026-12-04T12:00:00Z") }));
afterEach(() => {
  cleanup();
  mock.timers.reset();
  window.history.replaceState(null, "", "/");
});

const CAPTION = `Payroll taxes eat your weekend. ${BRAND} takes them off your desk.\n\nGet Your Free AI Assessment\ngeekatyourspot.com`;

/** A campaign draft at 9:00 AM in New York on Saturday 5 December, waiting for approval. */
const campaign = (id: string, change: Partial<AgentRunDraft> = {}): AgentRunDraft => ({
  id,
  workspaceId: "ws-1",
  runId: null,
  method: "campaign_post",
  platform: "facebook",
  postType: "graphic",
  title: "Payroll taxes done right",
  bodyText: CAPTION,
  mediaId: `media-${id}`,
  carouselSlides: null,
  hashtags: null,
  createdAt: "2026-12-01T06:00:00Z",
  updatedAt: "2026-12-01T06:00:00Z",
  linkUrl: null,
  reviewState: "waiting",
  reviewedAt: null,
  plannedFor: "2026-12-05",
  postKind: "prize",
  campaign: "test-week-1",
  variant: "A",
  callout: "PAYROLL TAXES DONE RIGHT",
  tool: "Gusto",
  useCase: "AI Payroll Tax",
  plannedAt: "2026-12-05T14:00:00Z",
  ...change,
});

/** A daily draft waiting for approval on Saturday 5 December: at the plan's hour, 7:00 AM in New York. */
const daily = (id: string, change: Partial<AgentRunDraft> = {}): AgentRunDraft =>
  campaign(id, {
    method: "daily_post",
    title: "Leads go cold after five",
    postKind: "problem",
    campaign: null,
    variant: null,
    callout: null,
    tool: null,
    useCase: null,
    plannedAt: null,
    ...change,
  });

const post = (id: string, change: Partial<Post>): Post => ({
  id,
  workspaceId: "ws-1",
  draftId: null,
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
  accountId: null,
  platformPostId: null,
  preparedAt: null,
  youTubePrivacy: null,
  youTubeMadeForKids: null,
  youTubeAlteredContent: null,
  linkUrl: null,
  failureKind: null,
  ...change,
});

const never = (what: string) => async (): Promise<never> => {
  throw new Error(`Nothing should be ${what} in this test.`);
};

function planner({
  drafts,
  posts = [],
  approve = never("approved") as (draftId: string) => Promise<ApproveResult>,
  reschedule = never("moved") as (draftId: string, plannedAt: string) => Promise<RescheduleResult>,
  editWords = never("edited") as (draftId: string, words: DraftWords) => Promise<EditWordsResult>,
  dailyPlan = DEFAULT_DAILY_PLAN,
  view,
}: {
  drafts: AgentRunDraft[];
  posts?: Post[];
  approve?: (draftId: string) => Promise<ApproveResult>;
  reschedule?: (draftId: string, plannedAt: string) => Promise<RescheduleResult>;
  editWords?: (draftId: string, words: DraftWords) => Promise<EditWordsResult>;
  dailyPlan?: DailyPlanTime | null;
  view?: CalendarView;
}) {
  return (
    <ToastProvider>
    <PlannerCalendar
      posts={posts}
      drafts={drafts}
      accounts={[]}
      accountsProblem={null}
      runOfDraft={{}}
      capped={false}
      draftsCapped={false}
      approve={approve}
      approveDays={never("approved") as (from: string, to: string) => Promise<ApproveDaysResult>}
      reschedule={reschedule}
      editWords={editWords}
      dailyPlan={dailyPlan}
      initialView={view}
    />
    </ToastProvider>
  );
}

const cell = (id: string) => document.querySelector<HTMLElement>(`[data-cell="${id}"]`) as HTMLElement;
const cardIn = (id: string, name: RegExp = /Facebook/) => within(cell(id)).queryByRole("button", { name });
const dialog = () => within(screen.getByRole("dialog"));

function inZone<T>(zone: string, run: () => T): T {
  const was = process.env.TZ;
  process.env.TZ = zone;
  try {
    return run();
  } finally {
    if (was === undefined) delete process.env.TZ;
    else process.env.TZ = was;
  }
}

// ----- The week -----

test("the planner opens on this week, laid out in half hours on New York's clock whatever the viewer's zone, with every post", () => {
  inZone("Asia/Tokyo", () => {
    render(
      planner({
        drafts: [daily("daily-fb"), campaign("c-fb-c", { variant: "C", plannedAt: "2026-12-05T23:00:00Z" }), campaign("c-late", { plannedAt: "2026-12-06T04:00:00Z" })],
        posts: [
          post("p-published", { status: "published", scheduledFor: "2026-12-02T15:00:00Z", bodyText: "Most small businesses close late" }),
          post("p-failed", { status: "failed", scheduledFor: "2026-12-03T15:30:00Z", platform: "facebook" }),
        ],
      }),
    );
    const week = within(screen.getByRole("region", { name: "29 November to 5 December 2026" }));
    week.getByRole("heading", { name: "29 November to 5 December 2026" });
    assert.equal(week.getByRole("button", { name: "Week" }).getAttribute("aria-pressed"), "true");
    week.getByText(/Times are New York time \(ET\)\./);
    week.getByRole("columnheader", { name: "ET" });
    week.getByRole("columnheader", { name: /^Sat 5 Dec/ });
    assert.equal(week.getAllByRole("rowheader").length, 33);
    week.getByRole("rowheader", { name: "6:00 AM" });
    week.getByRole("rowheader", { name: "10:00 PM" });

    // The daily draft at the plan's 7:00 AM, the campaign's 6:00 PM slot, and posts of every status at their times.
    assert.match(cardIn("2026-12-05@420")?.textContent ?? "", /^FBFacebook7:00 AMLeads go cold after fiveWaiting for approval$/);
    assert.match(cardIn("2026-12-05@1080")?.textContent ?? "", /6:00 PMC: Payroll taxes done right/);
    assert.match(within(cell("2026-12-02@600")).getByRole("button").textContent ?? "", /10:00 AMMost small businesses close latePublished/);
    assert.match(within(cell("2026-12-03@630")).getByRole("button").textContent ?? "", /10:30 AM.*Failed/);
    // 11:00 PM is past the last row: it sits in the 10:00 PM row and shows its own time.
    assert.match(cardIn("2026-12-05@1320")?.textContent ?? "", /11:00 PMA: Payroll taxes done right/);
  });
});

test("the week moves on and back, Today returns to this week and scrolls to the current time slot, and Week or Month is kept in the page's address", () => {
  const scrolled: string[] = [];
  const originalScroll = Element.prototype.scrollIntoView;
  Element.prototype.scrollIntoView = function (this: Element) {
    scrolled.push(this.getAttribute("data-cell") ?? this.getAttribute("data-day") ?? this.tagName);
  };
  try {
    render(planner({ drafts: [] }));
    // Clicking Today while already on this week still scrolls straight to today's current half-hour cell (Fri 4 Dec, 7:00 AM ET = 420).
    fireEvent.click(screen.getByRole("button", { name: "Today" }));
    assert.deepEqual(scrolled, ["2026-12-04@420"]);

    fireEvent.click(screen.getByRole("button", { name: "The week after" }));
    screen.getByRole("heading", { name: "6 to 12 December 2026" });
    fireEvent.click(screen.getByRole("button", { name: "The week before" }));
    fireEvent.click(screen.getByRole("button", { name: "The week before" }));
    screen.getByRole("heading", { name: "22 to 28 November 2026" });
    fireEvent.click(screen.getByRole("button", { name: "Today" }));
    screen.getByRole("heading", { name: "29 November to 5 December 2026" });
    assert.deepEqual(scrolled, ["2026-12-04@420", "2026-12-04@420"]);

    fireEvent.click(screen.getByRole("button", { name: "Month" }));
    screen.getByRole("heading", { name: "December 2026" });
    assert.equal(window.location.search, "?view=month");
    assert.equal(screen.getByRole("button", { name: "Month" }).getAttribute("aria-pressed"), "true");
    fireEvent.click(screen.getByRole("button", { name: "Week" }));
    screen.getByRole("heading", { name: "29 November to 5 December 2026" });
    assert.equal(window.location.search, "");
    cleanup();

    render(planner({ drafts: [], view: "month" }));
    screen.getByRole("heading", { name: "December 2026" });
  } finally {
    Element.prototype.scrollIntoView = originalScroll;
  }
});

test("in the week, a day with drafts waiting offers Approve this day under its heading, and the week offers Approve this week", async () => {
  const asked: [string, string][] = [];
  const approveDays = async (from: string, to: string): Promise<ApproveDaysResult> => {
    asked.push([from, to]);
    return { ok: false, error: "Nothing was approved." };
  };
  render(
    <PlannerCalendar
      posts={[]}
      drafts={[daily("daily-fb"), campaign("c-fb-a"), campaign("c-ok", { reviewState: "approved", publishState: "scheduled", publishAt: "2026-12-05T14:00:00Z" })]}
      accounts={[]}
      accountsProblem={null}
      runOfDraft={{}}
      capped={false}
      draftsCapped={false}
      approve={never("approved") as (draftId: string) => Promise<ApproveResult>}
      approveDays={approveDays}
      reschedule={never("moved") as (draftId: string, plannedAt: string) => Promise<RescheduleResult>}
      editWords={never("edited") as (draftId: string, words: DraftWords) => Promise<EditWordsResult>}
      dailyPlan={DEFAULT_DAILY_PLAN}
    />,
  );
  const saturday = screen.getByRole("columnheader", { name: /^Sat 5 Dec/ });
  fireEvent.click(within(saturday).getByRole("button", { name: "Approve this day" }));
  within(screen.getByRole("dialog", { name: "Approve this day" })).getByText("Approve the 2 drafts waiting for approval on Saturday 5 December 2026?");
  fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Cancel" }));
  assert.equal(within(screen.getByRole("columnheader", { name: /^Fri 4 Dec/ })).queryByRole("button"), null);

  fireEvent.click(screen.getByRole("button", { name: "Approve this week" }));
  await act(async () => {
    fireEvent.click(within(screen.getByRole("dialog", { name: "Approve this week" })).getByRole("button", { name: "Approve 2 drafts" }));
  });
  assert.deepEqual(asked, [["2026-11-29", "2026-12-05"]]);
});

/**
 * jsdom lays nothing out, so each half hour is given a box by its place in the table: 100 pixels wide and 60 high, a column for each
 * day and a row for each half hour; anything inside one is a smaller box inside it. The lifted copy is where its style puts it.
 */
function layOut(): () => void {
  const original = Element.prototype.getBoundingClientRect;
  Element.prototype.getBoundingClientRect = function (this: Element) {
    const lifted = this.closest<HTMLElement>('[style*="position: fixed"]');
    if (lifted) {
      const { top, left, width, height } = lifted.style;
      return new DOMRect(parseFloat(left), parseFloat(top), parseFloat(width), parseFloat(height));
    }
    const box = this.closest("td");
    const row = box?.parentElement;
    if (!box || !(row instanceof HTMLTableRowElement)) return new DOMRect(0, 0, 0, 0);
    const x = box.cellIndex * 100;
    const y = row.rowIndex * 60;
    return this === box ? new DOMRect(x, y, 100, 60) : new DOMRect(x + 5, y + 10, 90, 30);
  };
  return () => {
    Element.prototype.getBoundingClientRect = original;
  };
}

const tick = () => act(async () => new Promise((resolve) => setTimeout(resolve, 0)));
const key = async (code: string) => {
  await act(async () => {
    fireEvent.keyDown(document.activeElement ?? document.body, { code, key: code === "Space" ? " " : code });
  });
  await tick();
};

test("a draft picked up with Space moves to the half hour the arrow keys choose, at its start in New York, at once", async () => {
  const restore = layOut();
  try {
    await inZone("Asia/Tokyo", async () => {
      const asked: [string, string][] = [];
      let answer: (result: RescheduleResult) => void = () => {};
      const reschedule = (draftId: string, plannedAt: string) => {
        asked.push([draftId, plannedAt]);
        return new Promise<RescheduleResult>((resolve) => (answer = resolve));
      };
      const { rerender } = render(planner({ drafts: [daily("daily-fb")], reschedule }));
      const card = cardIn("2026-12-05@420")!;
      card.focus();
      await key("Space");
      assert.equal(card.getAttribute("aria-pressed"), "true");
      // 7:00 AM today is now, so it refuses; half an hour on takes it, and its own half hour leaves it.
      assert.equal(cell("2026-12-04@420").getAttribute("data-drop"), "refused");
      assert.equal(cell("2026-12-03@1320").getAttribute("data-drop"), "refused");
      assert.equal(cell("2026-12-04@450").getAttribute("data-drop"), "allowed");
      assert.equal(cell("2026-12-05@420").getAttribute("data-drop"), "own");
      await key("ArrowDown");
      await key("ArrowDown");
      await key("Space");

      assert.deepEqual(asked, [["daily-fb", "2026-12-05T13:00:00.000Z"]]);
      assert.equal(cardIn("2026-12-05@420"), null);
      assert.equal(cardIn("2026-12-05@480")?.getAttribute("aria-busy"), "true");

      const read = { ...daily("daily-fb"), plannedAt: "2026-12-05T13:00:00Z" };
      await act(async () => {
        answer({ ok: true, draft: read });
        rerender(planner({ drafts: [read], reschedule }));
      });
      assert.equal(cardIn("2026-12-05@480")?.getAttribute("aria-busy"), null);
      assert.equal(screen.queryByRole("alert"), null);
    });
  } finally {
    restore();
  }
});

test("a half hour that has passed refuses the draft, and a move GeekAPI refuses puts it back with GeekAPI's sentence", async () => {
  const restore = layOut();
  try {
    const refusal = "That slot is taken by another Facebook post.";
    render(planner({ drafts: [daily("daily-fb")], reschedule: async () => ({ ok: false, error: refusal }) }));
    cardIn("2026-12-05@420")!.focus();
    await key("Space");
    await key("ArrowLeft");
    await key("Space");
    assert.ok(cardIn("2026-12-05@420"));
    assert.equal(
      screen.getByRole("alert").firstChild?.textContent,
      "The Facebook draft was not moved. Fri 4 Dec, 7:00 AM ET has passed, so it does not move there.",
    );

    cardIn("2026-12-05@420")!.focus();
    await key("Space");
    await key("ArrowUp");
    await key("Space");
    assert.ok(cardIn("2026-12-05@420"));
    assert.equal(cardIn("2026-12-05@390"), null);
    assert.equal(
      screen.getByRole("alert").firstChild?.textContent,
      `The Facebook draft was not moved to Saturday 5 December 2026 at 6:30 AM ET: ${refusal}`,
    );
  } finally {
    restore();
  }
});

test("a published, sending or rewritten draft stays put in the week and says why; a daily draft whose time is unknown is listed apart", () => {
  const sent = (id: string, postId: string, change: Partial<AgentRunDraft> = {}) =>
    campaign(id, { reviewState: "approved", publishState: "scheduled", publishAt: "2026-12-03T14:00:00Z", postId, plannedFor: "2026-12-03", plannedAt: "2026-12-03T14:00:00Z", ...change });
  render(
    planner({
      drafts: [
        sent("c-published", "post-published"),
        sent("c-sending", "post-sending", { platform: "linkedin", variant: "B" }),
        campaign("c-rewriting", { platform: "instagram", reviewState: "rewriting" }),
        daily("daily-li", { platform: "linkedin" }),
      ],
      posts: [
        post("post-published", { platform: "google_business", status: "published", scheduledFor: "2026-12-03T14:00:00Z", publishedAt: "2026-12-03T14:00:04Z" }),
        post("post-sending", { platform: "google_business", status: "publishing", scheduledFor: "2026-12-03T14:00:00Z" }),
      ],
      dailyPlan: null,
    }),
  );
  // Locked whether its time has passed or not: never dragged, and never muted as missed.
  const published = cardIn("2026-12-03@540", /Facebook/)!;
  assert.equal(published.getAttribute("title"), "It is published, so it does not move.");
  assert.equal(published.getAttribute("aria-roledescription"), null);
  assert.equal(published.getAttribute("data-stale"), null);
  const sending = cardIn("2026-12-03@540", /LinkedIn/)!;
  assert.equal(sending.getAttribute("title"), "It is being sent now, so it does not move.");
  assert.equal(sending.getAttribute("aria-roledescription"), null);
  assert.equal(cardIn("2026-12-05@540", /Instagram/)?.getAttribute("title"), "It is being rewritten, so it does not move until the rewrite is done.");
  assert.equal(cardIn("2026-12-05@540", /Instagram/)?.getAttribute("aria-roledescription"), null);
  const untimed = screen.getByRole("rowheader", { name: "Time not known" }).closest("tr") as HTMLElement;
  assert.match(within(untimed).getByRole("button", { name: /LinkedIn/ }).textContent ?? "", /Time not known/);
});

/** A campaign draft approved for 9:00 AM in New York on Thursday 3 December, missed: its slot passed before it could be scheduled. */
const missed = (change: Partial<AgentRunDraft> = {}) =>
  campaign("c-fb-a", {
    plannedFor: "2026-12-03",
    plannedAt: "2026-12-03T14:00:00Z",
    reviewState: "approved",
    reviewedAt: "2026-12-02T10:00:00Z",
    publishState: "missed",
    publishAt: "2026-12-03T14:00:00Z",
    publishNote: "Its slot had passed before it could be scheduled.",
    ...change,
  });
const badgesIn = (card: HTMLElement) => [...card.querySelectorAll("span.rounded-full")].map((badge) => badge.textContent);

test("a missed, refused, stopped or past due draft is muted in the week, says why and that a drag revives it, and is dragged", () => {
  render(
    planner({
      drafts: [
        missed(),
        campaign("c-refused", { platform: "instagram", reviewState: "approved", publishState: "refused", publishAt: "2026-12-05T14:00:00Z", publishNote: "No Instagram account is connected." }),
        campaign("c-stopped", { platform: "linkedin", reviewState: "stopped" }),
        daily("daily-past", { plannedFor: "2026-12-02" }),
      ],
    }),
  );
  const check = (id: string, name: RegExp, title: string, badges: string[]) => {
    const card = cardIn(id, name)!;
    assert.equal(card.getAttribute("title"), title);
    assert.equal(card.getAttribute("aria-roledescription"), "draggable");
    assert.equal(card.getAttribute("data-stale"), "true");
    assert.match(card.className, /bg-ground/);
    assert.match(card.className, /cursor-grab/);
    assert.deepEqual(badgesIn(card), badges);
  };
  check("2026-12-03@540", /Facebook/, "It was missed. Drag to a new time to revive it.", ["Missed"]);
  check("2026-12-02@420", /Facebook/, "Its time has passed. Drag to a new time to revive it.", ["Waiting for approval", "Past due"]);
  // Refused and stopped with their time still ahead: revived by a move, but not past due.
  check("2026-12-05@540", /Instagram/, "It was not scheduled. Drag to a new time to revive it.", ["Approved, not scheduled"]);
  check("2026-12-05@540", /LinkedIn/, "The checks stopped it. Drag to a new time to revive it.", ["Stopped"]);
  screen.getByText(/A missed or past due draft moves too: dropped at a time ahead, it waits for approval again\./, { selector: "p" });
});

test("a past due draft dragged to a half hour ahead moves at once, still waiting; a half hour that has passed refuses it", async () => {
  const restore = layOut();
  try {
    const asked: [string, string][] = [];
    let answer: (result: RescheduleResult) => void = () => {};
    const reschedule = (draftId: string, plannedAt: string) => {
      asked.push([draftId, plannedAt]);
      return new Promise<RescheduleResult>((resolve) => (answer = resolve));
    };
    const past = daily("daily-fb", { plannedFor: "2026-12-03" });
    const { rerender } = render(planner({ drafts: [past], reschedule }));
    const card = cardIn("2026-12-03@420")!;
    assert.deepEqual(badgesIn(card), ["Waiting for approval", "Past due"]);
    card.focus();
    await key("Space");
    assert.equal(cell("2026-12-02@420").getAttribute("data-drop"), "refused");
    assert.equal(cell("2026-12-04@420").getAttribute("data-drop"), "refused");
    assert.equal(cell("2026-12-03@420").getAttribute("data-drop"), "own");
    assert.equal(cell("2026-12-05@420").getAttribute("data-drop"), "allowed");
    // Friday at 7:00 AM is now: it refuses, and the draft stays where it was.
    await key("ArrowRight");
    await key("Space");
    assert.deepEqual(asked, []);
    assert.ok(cardIn("2026-12-03@420"));
    assert.equal(screen.getByRole("alert").firstChild?.textContent, "The Facebook draft was not moved. Fri 4 Dec, 7:00 AM ET has passed, so it does not move there.");

    cardIn("2026-12-03@420")!.focus();
    await key("Space");
    await key("ArrowRight");
    await key("ArrowRight");
    await key("Space");
    assert.deepEqual(asked, [["daily-fb", "2026-12-05T12:00:00.000Z"]]);
    assert.equal(cardIn("2026-12-03@420"), null);
    const moving = cardIn("2026-12-05@420")!;
    assert.equal(moving.getAttribute("aria-busy"), "true");
    assert.deepEqual(badgesIn(moving), ["Waiting for approval"]);
    assert.equal(moving.getAttribute("data-stale"), null);

    const read = { ...past, plannedFor: "2026-12-05", plannedAt: "2026-12-05T12:00:00Z", updatedAt: "2026-12-04T12:00:01Z" };
    await act(async () => {
      answer({ ok: true, draft: read });
      rerender(planner({ drafts: [read], reschedule }));
    });
    assert.equal(cardIn("2026-12-05@420")?.getAttribute("aria-busy"), null);
  } finally {
    restore();
  }
});

test("a missed draft dropped on a half hour ahead comes back waiting for approval at once, and a refusal puts it back missed", async () => {
  const restore = layOut();
  try {
    const refusal = "Another Facebook draft of this campaign holds that time.";
    let answer: (result: RescheduleResult) => void = () => {};
    render(planner({ drafts: [missed()], reschedule: () => new Promise<RescheduleResult>((resolve) => (answer = resolve)) }));
    cardIn("2026-12-03@540")!.focus();
    await key("Space");
    await key("ArrowRight");
    await key("ArrowRight");
    await key("Space");
    const moving = cardIn("2026-12-05@540")!;
    assert.deepEqual(badgesIn(moving), ["Waiting for approval"]);
    assert.equal(moving.getAttribute("data-stale"), null);
    // Waiting for approval again on Saturday, so the day offers Approve this day; nothing is approved by the move.
    within(screen.getByRole("columnheader", { name: /^Sat 5 Dec/ })).getByRole("button", { name: "Approve this day" });

    await act(async () => answer({ ok: false, error: refusal }));
    await tick();
    assert.equal(cardIn("2026-12-05@540"), null);
    const back = cardIn("2026-12-03@540")!;
    assert.deepEqual(badgesIn(back), ["Missed"]);
    assert.equal(back.getAttribute("data-stale"), "true");
    assert.equal(screen.getByRole("alert").firstChild?.textContent, `The Facebook draft was not moved to Saturday 5 December 2026 at 9:00 AM ET: ${refusal}`);
    assert.equal(screen.queryByRole("button", { name: "Approve this day" }), null);
  } finally {
    restore();
  }
});

// ----- The edit panel -----

const open = (id = "2026-12-05@540", name: RegExp = /Facebook/) => fireEvent.click(cardIn(id, name)!);
const field = (name: string) => dialog().getByRole("textbox", { name }) as HTMLInputElement;
const dateField = () => dialog().getByLabelText("Date (ET)") as HTMLInputElement;
const timeField = () => dialog().getByLabelText("Time (ET)") as HTMLInputElement;
const type = (input: HTMLElement, value: string) => fireEvent.change(input, { target: { value } });
const save = async () => {
  await act(async () => {
    fireEvent.click(dialog().getByRole("button", { name: "Save" }));
  });
  await tick();
};

test("a campaign draft opens to edit: its picture beside its headline, callout and caption, and its date and time in New York", () => {
  inZone("Asia/Tokyo", () => {
    render(planner({ drafts: [campaign("c-fb-a")] }));
    open();
    screen.getByRole("dialog", { name: "Campaign draft for Facebook" });
    assert.equal(dialog().getByRole("img", { name: /^The picture for Facebook/ }).getAttribute("src"), "/api/drafts/c-fb-a/graphic.jpg?file=media-c-fb-a");
    assert.equal(field("Headline on the image").value, "Payroll taxes done right");
    assert.equal(field("Starburst callout").value, "PAYROLL TAXES DONE RIGHT");
    assert.equal(field("Caption").value, CAPTION);
    assert.equal(dateField().value, "2026-12-05");
    assert.equal(timeField().value, "09:00");
    dialog().getByText("24 / 60 characters, 4 / 8 words");
    dialog().getByText(`${CAPTION.length} / 3000 characters`);
    assert.equal((dialog().getByRole("button", { name: "Save" }) as HTMLButtonElement).disabled, true);
    // Waiting for approval: it is not approved, so there is no note about staying scheduled.
    assert.equal(dialog().queryByText(/stays approved and scheduled/), null);
  });
});

test("the hints follow the words as they are typed: a dash, SMB, the company's spelling, and the counts", () => {
  render(planner({ drafts: [campaign("c-fb-a")] }));
  open();
  type(field("Headline on the image"), `Payroll ${String.fromCharCode(0x2014)} done`);
  dialog().getByText("It has a dash character. Use a comma, a colon or a full stop instead.");
  type(field("Starburst callout"), "BUILT FOR SMBs");
  dialog().getByText("It says SMB. Say small businesses.");
  type(field("Caption"), "Ask Geek @ your spot.");
  dialog().getByText('It spells the company "Geek @ your spot". Write Geek @ Your Spot, exactly so.');
  dialog().getByText("The caption does not name Geek @ Your Spot.");
  dialog().getByText("21 / 3000 characters");
  // Hints only: Save stays offered, and GeekAPI decides.
  assert.equal((dialog().getByRole("button", { name: "Save" }) as HTMLButtonElement).disabled, false);
});

test("Save sends only the words changed, says the image is being redrawn with the fields held, then shows the new picture", async () => {
  const asked: [string, DraftWords][] = [];
  let answer: (result: EditWordsResult) => void = () => {};
  const editWords = (draftId: string, words: DraftWords) => {
    asked.push([draftId, words]);
    return new Promise<EditWordsResult>((resolve) => (answer = resolve));
  };
  render(planner({ drafts: [campaign("c-fb-a")], editWords }));
  open();
  type(field("Headline on the image"), "Payroll taxes, done right");
  await save();

  assert.deepEqual(asked, [["c-fb-a", { headline: "Payroll taxes, done right" }]]);
  assert.equal(dialog().getByRole("status").textContent, "Redrawing the image…");
  assert.equal(field("Caption").closest("fieldset")?.disabled, true);
  assert.equal((dialog().getByRole("button", { name: "Approve" }) as HTMLButtonElement).disabled, true);

  await act(async () => {
    answer({
      ok: true,
      draft: { ...campaign("c-fb-a"), headline: "Payroll taxes, done right", mediaId: "media-c-fb-a-v2", updatedAt: "2026-12-04T12:00:05Z" },
    });
  });
  await tick();
  assert.equal(dialog().getByRole("img", { name: /^The picture for Facebook/ }).getAttribute("src"), "/api/drafts/c-fb-a/graphic.jpg?file=media-c-fb-a-v2");
  dialog().getByText("Your words are saved and the image is redrawn.");
  assert.equal(dialog().getByRole("status").textContent, "");
  assert.equal(field("Caption").closest("fieldset")?.disabled, false);
  assert.equal(field("Headline on the image").value, "Payroll taxes, done right");
  assert.equal((dialog().getByRole("button", { name: "Save" }) as HTMLButtonElement).disabled, true);
});

test("a refused edit shows GeekAPI's sentence as it is, keeps the panel open and keeps what was typed", async () => {
  const sentence = "The headline is 9 words; at most 8 fit on the graphic.";
  render(planner({ drafts: [campaign("c-fb-a")], editWords: async () => ({ ok: false, error: sentence }) }));
  open();
  type(field("Headline on the image"), "One two three four five six seven eight nine");
  type(dateField(), "2026-12-07");
  await save();
  assert.equal(dialog().getByRole("alert").firstChild?.textContent, sentence);
  dialog().getByText("Nothing was saved: its words and its time are as they were.");
  assert.equal(field("Headline on the image").value, "One two three four five six seven eight nine");
  assert.equal(dateField().value, "2026-12-07");
});

test("words and a new time save the words first, then move the draft; a refused move says the words were saved and the time was not", async () => {
  const order: string[] = [];
  const editWords = async (draftId: string, words: DraftWords): Promise<EditWordsResult> => {
    order.push(`edit ${draftId} ${JSON.stringify(words)}`);
    return { ok: true, draft: { ...campaign("c-fb-a"), bodyText: words.bodyText ?? CAPTION, updatedAt: "2026-12-04T12:00:05Z" } };
  };
  const reschedule = async (draftId: string, plannedAt: string): Promise<RescheduleResult> => {
    order.push(`move ${draftId} ${plannedAt}`);
    return { ok: false, error: "Its new time is taken by another Facebook post." };
  };
  render(planner({ drafts: [campaign("c-fb-a")], editWords, reschedule }));
  open();
  type(field("Caption"), `${CAPTION}\nSee you there.`);
  type(timeField(), "10:30");
  await save();
  assert.deepEqual(order, [`edit c-fb-a ${JSON.stringify({ bodyText: `${CAPTION}\nSee you there.` })}`, "move c-fb-a 2026-12-05T15:30:00.000Z"]);
  dialog().getByText("Your words are saved.");
  assert.equal(dialog().getByRole("alert").firstChild?.textContent, "Its time was not changed: Its new time is taken by another Facebook post.");
  // The calendar puts it back at its time.
  assert.ok(cardIn("2026-12-05@540"));
});

test("a new date and time alone moves the draft at once, as a drag does, and says when it now goes out in New York", async () => {
  const asked: [string, string][] = [];
  let answer: (result: RescheduleResult) => void = () => {};
  const reschedule = (draftId: string, plannedAt: string) => {
    asked.push([draftId, plannedAt]);
    return new Promise<RescheduleResult>((resolve) => (answer = resolve));
  };
  render(planner({ drafts: [campaign("c-fb-a")], reschedule }));
  open();
  type(timeField(), "18:00");
  await save();
  assert.deepEqual(asked, [["c-fb-a", "2026-12-05T23:00:00.000Z"]]);
  assert.equal(dialog().getByRole("status").textContent, "Changing its time…");
  assert.equal(cardIn("2026-12-05@1080")?.getAttribute("aria-busy"), "true");
  await act(async () => {
    answer({ ok: true, draft: { ...campaign("c-fb-a"), plannedAt: "2026-12-05T23:00:00Z", updatedAt: "2026-12-04T12:00:05Z" } });
  });
  await tick();
  dialog().getByText("It now goes out Sat 5 Dec, 6:00 PM ET.");
  assert.equal(timeField().value, "18:00");
});

test("a time that has passed, or an empty one, is refused before anything is sent", async () => {
  render(planner({ drafts: [campaign("c-fb-a")] }));
  open();
  type(dateField(), "2026-12-03");
  await save();
  assert.equal(dialog().getByRole("alert").firstChild?.textContent, "Thu 3 Dec, 9:00 AM ET has passed. Pick a time ahead.");
  dialog().getByText("Nothing was saved.");
  type(dateField(), "2026-12-05");
  type(timeField(), "");
  await save();
  assert.equal(dialog().getByRole("alert").firstChild?.textContent, "Pick a date and a time to move it to.");
});

test("an approved, scheduled draft warns that editing invalidates approval; a published or stopped one is shown as it is, with why", () => {
  const scheduled = campaign("c-fb-a", { reviewState: "approved", publishState: "scheduled", publishAt: "2026-12-05T14:00:00Z", postId: "post-1" });
  render(planner({ drafts: [scheduled], posts: [post("post-1", { platform: "facebook", scheduledFor: "2026-12-05T14:00:00Z" })] }));
  open("2026-12-05@540", /A: Payroll/);
  dialog().getByText("Saving word changes on an approved draft returns it to waiting for approval and cancels its scheduled post until it is approved again.");
  assert.equal(dialog().queryByText(REVIVE_NOTE), null);
  field("Caption");
  cleanup();

  render(planner({ drafts: [scheduled], posts: [post("post-1", { platform: "facebook", status: "published", scheduledFor: "2026-12-05T14:00:00Z" })] }));
  open("2026-12-05@540", /A: Payroll/);
  dialog().getByText("It is published, so it is not edited.");
  assert.equal(dialog().queryByRole("textbox"), null);
  assert.equal(dialog().queryByRole("button", { name: "Save" }), null);
  dialog().getByText("Payroll taxes done right");
  cleanup();

  // GeekAPI does not edit a stopped draft's words; it says how to bring it back.
  render(planner({ drafts: [campaign("c-fb-a", { reviewState: "stopped" })] }));
  open();
  dialog().getByText("The checks stopped it, so its words are not edited. Drag it to a time ahead to bring it back waiting for approval, then edit it.");
  assert.equal(dialog().queryByRole("textbox"), null);
});

test("a missed draft opens to edit, with how to bring it back; saving its words leaves it missed and where it is", async () => {
  const asked: [string, DraftWords][] = [];
  const editWords = async (draftId: string, words: DraftWords): Promise<EditWordsResult> => {
    asked.push([draftId, words]);
    return { ok: true, draft: { ...missed(), bodyText: words.bodyText ?? CAPTION, updatedAt: "2026-12-04T12:00:05Z" } };
  };
  render(planner({ drafts: [missed()], editWords }));
  open("2026-12-03@540");
  dialog().getByText(REVIVE_NOTE);
  assert.equal(dialog().queryByText(/stays approved and scheduled/), null);
  dialog().getByText("Missed");
  dialog().getByText("Its slot had passed before it could be scheduled.");
  assert.equal(dateField().value, "2026-12-03");
  assert.equal(timeField().value, "09:00");

  type(field("Caption"), `${CAPTION}\nSee you there.`);
  await save();
  // The words alone: nothing is moved (a move here would throw), and it stays missed until it is given a time ahead.
  assert.deepEqual(asked, [["c-fb-a", { bodyText: `${CAPTION}\nSee you there.` }]]);
  dialog().getByText("Your words are saved.");
  assert.equal(dialog().queryByRole("alert"), null);
  dialog().getByText(REVIVE_NOTE);
  assert.ok(cardIn("2026-12-03@540"));
});

test("a missed draft given a time that has passed is refused before anything is sent; a time ahead revives it, waiting for approval", async () => {
  const asked: [string, string][] = [];
  let answer: (result: RescheduleResult) => void = () => {};
  const reschedule = (draftId: string, plannedAt: string) => {
    asked.push([draftId, plannedAt]);
    return new Promise<RescheduleResult>((resolve) => (answer = resolve));
  };
  render(planner({ drafts: [missed()], reschedule }));
  open("2026-12-03@540");
  type(dateField(), "2026-12-04");
  type(timeField(), "06:30");
  await save();
  assert.equal(dialog().getByRole("alert").firstChild?.textContent, "Fri 4 Dec, 6:30 AM ET has passed. Pick a time ahead.");
  dialog().getByText("Nothing was saved.");
  assert.deepEqual(asked, []);

  type(dateField(), "2026-12-05");
  type(timeField(), "12:30");
  await save();
  assert.deepEqual(asked, [["c-fb-a", "2026-12-05T17:30:00.000Z"]]);
  // The calendar shows it at once at its new time, waiting for approval again.
  const moving = cardIn("2026-12-05@750")!;
  assert.equal(moving.getAttribute("aria-busy"), "true");
  assert.deepEqual(badgesIn(moving), ["Waiting for approval"]);
  assert.equal(cardIn("2026-12-03@540"), null);

  const revived: AgentRunDraft = {
    ...missed(),
    plannedFor: "2026-12-05",
    plannedAt: "2026-12-05T17:30:00Z",
    reviewState: "waiting",
    reviewedAt: null,
    publishState: null,
    publishAt: null,
    publishNote: null,
    updatedAt: "2026-12-04T12:00:05Z",
  };
  await act(async () => answer({ ok: true, draft: revived }));
  await tick();
  dialog().getByText("It is now planned for Sat 5 Dec, 12:30 PM ET, waiting for approval.");
  dialog().getByText("Waiting for approval");
  assert.equal(dialog().queryByText(REVIVE_NOTE), null);
  assert.equal(dialog().queryByText("Missed"), null);
  // It waits for Jeff's approval again; nothing approved it.
  assert.equal((dialog().getByRole("button", { name: "Approve" }) as HTMLButtonElement).disabled, false);
});

test("a past due draft waiting for approval says so in the panel, and how to bring it back", () => {
  render(planner({ drafts: [daily("daily-fb", { plannedFor: "2026-12-03" })] }));
  open("2026-12-03@420");
  dialog().getByText("Past due");
  dialog().getByText(REVIVE_NOTE);
  field("Caption");
});

test("a daily draft offers its caption and time; its headline and callout once GeekAPI sends its headline", () => {
  render(planner({ drafts: [daily("daily-fb")] }));
  open("2026-12-05@420");
  screen.getByRole("dialog", { name: "Daily draft for Facebook" });
  field("Caption");
  assert.equal(dialog().queryByRole("textbox", { name: "Headline on the image" }), null);
  assert.equal(dialog().queryByRole("textbox", { name: "Starburst callout" }), null);
  dialog().getByText("Leads go cold after five");
  assert.equal(timeField().value, "07:00");
  cleanup();

  render(planner({ drafts: [daily("daily-fb", { headline: "Leads cool off by five", callout: "CALL THEM BACK" })] }));
  open("2026-12-05@420");
  assert.equal(field("Headline on the image").value, "Leads cool off by five");
  assert.equal(field("Starburst callout").value, "CALL THEM BACK");
});

test("a past due approved campaign draft whose post failed still shows Date, Time, and Reschedule in the dialog", async () => {
  const asked: [string, string][] = [];
  const failedDraft = campaign("c-ig-failed", {
    platform: "instagram",
    plannedFor: "2026-12-03",
    plannedAt: "2026-12-03T23:00:00Z",
    reviewState: "approved",
    publishState: "scheduled",
    publishAt: "2026-12-03T23:00:00Z",
    postId: "post-ig-failed",
  });
  const failedPost = post("post-ig-failed", {
    draftId: "c-ig-failed",
    platform: "instagram",
    postType: "graphic",
    status: "failed",
    scheduledFor: "2026-12-03T23:00:00Z",
    errorMessage: "Instagram did not finish preparing the image.",
  });

  render(
    planner({
      drafts: [failedDraft],
      posts: [failedPost],
      reschedule: async (draftId, plannedAt) => {
        asked.push([draftId, plannedAt]);
        return {
          ok: true,
          draft: {
            ...failedDraft,
            plannedFor: "2026-12-05",
            plannedAt,
            reviewState: "waiting",
            publishState: null,
            publishAt: null,
            postId: null,
            updatedAt: "2026-12-04T12:00:05Z",
          },
        };
      },
    }),
  );

  fireEvent.click(within(cell("2026-12-03@1080")).getByRole("button", { name: /Payroll taxes done right/ }));
  dialog().getByText("Its post is no longer scheduled, so it is not edited.");
  assert.ok(dialog().getAllByText("Instagram did not finish preparing the image.").length >= 1);
  assert.equal(dialog().queryByRole("link", { name: /Open in List/ }), null);
  within(dialog().getByRole("region", { name: "Its post" })).getByRole("button", { name: "Remove" });

  fireEvent.change(dateField(), { target: { value: "2026-12-05" } });
  fireEvent.change(timeField(), { target: { value: "14:00" } });
  await act(async () => {
    fireEvent.click(dialog().getByRole("button", { name: "Reschedule" }));
  });
  assert.deepEqual(asked, [["c-ig-failed", "2026-12-05T19:00:00.000Z"]]);
  dialog().getByText("It is now planned for Sat 5 Dec, 2:00 PM ET, waiting for approval.");
});

test("a scheduled LinkedIn draft whose post failed reads Failed, not Scheduled, and its dialog gives it a new date and time, with nothing to delete first", async () => {
  // LinkedIn 1f383bda and a33a2e10 (16 Dec 2026): approved and scheduled, naming posts refused with a 403 before the Page was connected again.
  const asked: [string, string][] = [];
  const failedDraft = campaign("c-li-failed", {
    platform: "linkedin",
    reviewState: "approved",
    reviewedAt: "2026-12-02T10:00:00Z",
    publishState: "scheduled",
    publishAt: "2026-12-05T14:00:00Z",
    postId: "post-li-failed",
    publishNote: "Scheduled on Geek @ Your Spot for Sat 5 Dec, 9:00 AM ET.",
  });
  const failedPost = post("post-li-failed", {
    draftId: "c-li-failed",
    platform: "linkedin",
    postType: "graphic",
    status: "failed",
    failureKind: "rejected",
    scheduledFor: "2026-12-05T14:00:00Z",
    errorMessage: "LinkedIn refused the post (HTTP 403).",
  });
  render(
    planner({
      drafts: [failedDraft],
      posts: [failedPost],
      reschedule: async (draftId, plannedAt) => {
        asked.push([draftId, plannedAt]);
        return {
          ok: true,
          draft: { ...failedDraft, plannedFor: "2026-12-06", plannedAt, reviewState: "waiting", reviewedAt: null, publishState: null, publishAt: null, postId: null, publishNote: null, updatedAt: "2026-12-04T12:00:05Z" },
        };
      },
    }),
  );

  const card = cardIn("2026-12-05@540", /Payroll taxes done right/)!;
  assert.ok(badgesIn(card).includes("Failed"), String(badgesIn(card)));
  assert.ok(!badgesIn(card).some((words) => words?.startsWith("Scheduled")), String(badgesIn(card)));
  assert.ok(!badgesIn(card).includes("Past due"));

  fireEvent.click(card);
  dialog().getByText("Failed");
  assert.equal(dialog().queryByText(/^Scheduled for/), null);
  assert.ok(dialog().getAllByText("LinkedIn refused the post (HTTP 403).", { exact: false }).length >= 1);
  assert.equal(dialog().getAllByText(MOVE_TO_RETRY).length, 1);
  // Nothing asks Jeff to delete the failed post first: the date, the time and Reschedule are there now.
  assert.equal(dialog().queryByText(/delete|remove it first|remove the failed post/i), null);
  assert.equal(dateField().value, "2026-12-05");
  assert.equal(timeField().value, "09:00");
  type(dateField(), "2026-12-06");
  type(timeField(), "12:30");
  await act(async () => {
    fireEvent.click(dialog().getByRole("button", { name: "Reschedule" }));
  });
  await tick();
  assert.deepEqual(asked, [["c-li-failed", "2026-12-06T17:30:00.000Z"]]);
  dialog().getByText("It is now planned for Sun 6 Dec, 12:30 PM ET, waiting for approval.");
  dialog().getByText("Waiting for approval");
});

test("a missed Instagram draft's dialog offers a new date and time and Save, which brings it back waiting for approval, with nothing to delete", async () => {
  // Google Melio 26d8aa39 and the missed Instagram drafts (dbd6d53a and others): approved, their slot passed before they were scheduled.
  const asked: [string, string][] = [];
  const draft = missed({ platform: "instagram" });
  render(
    planner({
      drafts: [draft],
      reschedule: async (draftId, plannedAt) => {
        asked.push([draftId, plannedAt]);
        return {
          ok: true,
          draft: { ...draft, plannedFor: "2026-12-05", plannedAt, reviewState: "waiting", reviewedAt: null, publishState: null, publishAt: null, publishNote: null, updatedAt: "2026-12-04T12:00:05Z" },
        };
      },
    }),
  );
  const card = cardIn("2026-12-03@540", /Payroll taxes done right/)!;
  assert.ok(badgesIn(card).includes("Missed"));
  fireEvent.click(card);
  dialog().getByText(REVIVE_NOTE);
  assert.equal(dialog().queryByRole("button", { name: /Remove|Delete/ }), null);
  assert.equal(dialog().queryByText(/delete/i), null);
  assert.equal(dateField().value, "2026-12-03");
  assert.equal(timeField().value, "09:00");
  assert.equal((dialog().getByRole("button", { name: "Save" }) as HTMLButtonElement).disabled, true);
  type(dateField(), "2026-12-05");
  type(timeField(), "18:00");
  assert.equal((dialog().getByRole("button", { name: "Save" }) as HTMLButtonElement).disabled, false);
  await save();
  assert.deepEqual(asked, [["c-fb-a", "2026-12-05T23:00:00.000Z"]]);
  dialog().getByText("It is now planned for Sat 5 Dec, 6:00 PM ET, waiting for approval.");
});

test("a draft GeekAPI settled after its scheduled post was gone reads Published, and its dialog still offers a new date and time", async () => {
  // Gusto's Google draft aaec17d1: published 13 Dec (918c11a8); its later scheduled post ab60a542 was gone, so GeekAPI settled it.
  const asked: [string, string][] = [];
  const settled = campaign("c-gbp", {
    platform: "google_business",
    reviewState: "approved",
    reviewedAt: "2026-12-02T10:00:00Z",
    publishState: null,
    publishAt: null,
    postId: null,
    publishNote: "It was already published Thu 3 Dec, 6:12 AM ET. Its scheduled post was removed, so it is not scheduled again.",
  });
  const published = post("post-gbp", { draftId: "c-gbp", platform: "google_business", status: "published", scheduledFor: "2026-12-03T11:12:00Z", publishedAt: "2026-12-03T11:12:00Z" });
  render(
    planner({
      drafts: [settled],
      posts: [published],
      reschedule: async (draftId, plannedAt) => {
        asked.push([draftId, plannedAt]);
        return { ok: true, draft: { ...settled, plannedFor: "2026-12-06", plannedAt, reviewState: "waiting", reviewedAt: null, publishNote: null, updatedAt: "2026-12-04T12:00:05Z" } };
      },
    }),
  );
  const card = cardIn("2026-12-05@540", /Payroll taxes done right/)!;
  assert.ok(badgesIn(card).includes("Published"), String(badgesIn(card)));
  fireEvent.click(card);
  dialog().getByText("Published");
  dialog().getByText(/It was already published Thu 3 Dec, 6:12 AM ET\./);
  type(dateField(), "2026-12-06");
  type(timeField(), "10:00");
  await act(async () => {
    fireEvent.click(dialog().getByRole("button", { name: "Reschedule" }));
  });
  await tick();
  assert.deepEqual(asked, [["c-gbp", "2026-12-06T15:00:00.000Z"]]);
  dialog().getByText("It is now planned for Sun 6 Dec, 10:00 AM ET, waiting for approval.");
});

test("canReplaceFailedPost allows auto-removing proven-unposted failures and refuses outcome_unknown failures", () => {
  assert.equal(
    canReplaceFailedPost({
      status: "failed",
      failureKind: "other",
      errorMessage: "Google refused the local post. Google refused the call (HTTP 403, SERVICE_DISABLED). Nothing was published.",
    }),
    true,
  );
  assert.equal(canReplaceFailedPost({ status: "failed", failureKind: "rejected", errorMessage: "Bad image." }), true);
  assert.equal(canReplaceFailedPost({ status: "failed", failureKind: "missed_time", errorMessage: "Late." }), true);
  assert.equal(
    canReplaceFailedPost({
      status: "failed",
      failureKind: "other",
      errorMessage: "The connection to Google broke during the call. It may have been posted: check the Business Profile before scheduling it again.",
    }),
    false,
  );
  assert.equal(canReplaceFailedPost({ status: "published", failureKind: null, errorMessage: null }), false);
});

test("an approved draft the schedule refused, at a time still ahead, is scheduled again from its modal at the same time: put back, then approved", async () => {
  const refused = campaign("c-fb-refused", {
    reviewState: "approved",
    reviewedAt: "2026-12-03T10:00:00Z",
    publishState: "refused",
    publishNote: "This draft's last send to that account failed.",
  });
  const asked: string[] = [];
  render(
    planner({
      drafts: [refused],
      reschedule: async (draftId, plannedAt) => {
        asked.push(`move ${draftId} ${plannedAt}`);
        return { ok: true, draft: { ...refused, reviewState: "waiting", reviewedAt: null, publishState: null, updatedAt: "2026-12-04T12:00:01Z" } };
      },
      approve: async (draftId) => {
        asked.push(`approve ${draftId}`);
        return {
          ok: true,
          draft: { ...refused, publishState: "scheduled", publishAt: "2026-12-05T14:00:00Z", publishNote: null, updatedAt: "2026-12-04T12:00:02Z" },
        };
      },
    }),
  );
  fireEvent.click(within(cell("2026-12-05@540")).getByRole("button", { name: /Payroll taxes done right/ }));
  assert.equal(dialog().queryByRole("button", { name: "Approve" }), null);
  await act(async () => {
    fireEvent.click(dialog().getByRole("button", { name: "Schedule again" }));
  });
  assert.equal(asked.length, 2);
  assert.match(asked[0], /^move c-fb-refused 2026-12-05T14:00:00(\.000)?Z$/);
  assert.equal(asked[1], "approve c-fb-refused");
  dialog().getByText(/scheduled for/);
});

test("Day, Week, and Month pills switch calendar views, keep URL in sync, and navigate day-by-day in Day view", () => {
  render(
    planner({
      drafts: [daily("daily-fb", { plannedFor: "2026-12-04" }), campaign("c-next", { plannedFor: "2026-12-05", plannedAt: "2026-12-05T15:00:00Z" })],
    }),
  );

  // Switch to Day view (starts on today: Fri 4 Dec 2026).
  fireEvent.click(screen.getByRole("button", { name: "Day" }));
  screen.getByRole("heading", { name: "Friday, 4 December 2026" });
  assert.equal(window.location.search, "?view=day");
  assert.equal(screen.getByRole("button", { name: "Day" }).getAttribute("aria-pressed"), "true");
  assert.ok(cardIn("2026-12-04@420", /Leads go cold after five/));
  assert.equal(document.querySelector('[data-cell="2026-12-05@600"]'), null);

  // Move to next day and back.
  fireEvent.click(screen.getByRole("button", { name: "The day after" }));
  screen.getByRole("heading", { name: "Saturday, 5 December 2026" });
  assert.ok(cardIn("2026-12-05@600", /Payroll taxes done right/));

  fireEvent.click(screen.getByRole("button", { name: "The day before" }));
  screen.getByRole("heading", { name: "Friday, 4 December 2026" });

  // Switch from Day -> Month -> Week cleanly.
  fireEvent.click(screen.getByRole("button", { name: "Month" }));
  screen.getByRole("heading", { name: "December 2026" });
  assert.equal(window.location.search, "?view=month");

  fireEvent.click(screen.getByRole("button", { name: "Week" }));
  screen.getByRole("heading", { name: "29 November to 5 December 2026" });
  assert.equal(window.location.search, "");
});

test("Calendar dialogs offer Delete post with confirmation for drafts and non-published posts, and hide it for published posts", async () => {
  const deletedDrafts: [string, string[]][] = [];
  const deletedPosts: [string, string | null | undefined][] = [];
  const scheduledDraft = campaign("c-sched", {
    plannedFor: "2026-12-05",
    plannedAt: "2026-12-05T15:00:00Z",
    reviewState: "approved",
    publishState: "scheduled",
    publishAt: "2026-12-05T15:00:00Z",
  });
  const linkedPost = post("p-linked", {
    draftId: "c-sched",
    status: "scheduled",
    scheduledFor: "2026-12-05T15:00:00Z",
    platform: "facebook",
  });
  const standaloneFailed = post("p-fail-solo", {
    draftId: "d-solo",
    status: "failed",
    scheduledFor: "2026-12-03T15:30:00Z",
    platform: "facebook",
    bodyText: "Standalone failed post",
  });
  const publishedSolo = post("p-pub-solo", {
    draftId: "d-pub",
    status: "published",
    scheduledFor: "2026-12-02T15:00:00Z",
    platform: "linkedin",
    bodyText: "Already published post",
  });

  render(
    <ToastProvider>
      <PlannerCalendar
        posts={[linkedPost, standaloneFailed, publishedSolo]}
        drafts={[scheduledDraft]}
        accounts={[]}
        accountsProblem={null}
        runOfDraft={{}}
        capped={false}
        draftsCapped={false}
        approve={never("approved") as (draftId: string) => Promise<ApproveResult>}
        approveDays={never("approved") as (from: string, to: string) => Promise<ApproveDaysResult>}
        reschedule={never("moved") as (draftId: string, plannedAt: string) => Promise<RescheduleResult>}
        editWords={never("edited") as (draftId: string, words: DraftWords) => Promise<EditWordsResult>}
        deleteDraft={async (draftId, removableIds) => {
          deletedDrafts.push([draftId, removableIds]);
          return { ok: true, message: "Post deleted." };
        }}
        deletePost={async (postId, draftId) => {
          deletedPosts.push([postId, draftId]);
          return { ok: true, message: "Post deleted." };
        }}
        dailyPlan={DEFAULT_DAILY_PLAN}
      />
    </ToastProvider>,
  );

  // 1. Delete scheduled draft from DailyDraftDialog passes linked scheduled post id to unschedule first.
  fireEvent.click(cardIn("2026-12-05@600", /Payroll taxes done right/)!);
  fireEvent.click(dialog().getByRole("button", { name: "Delete post" }));
  await act(async () => {
    fireEvent.click(dialog().getByRole("button", { name: "Confirm delete" }));
  });
  assert.equal(screen.queryByRole("dialog"), null);
  assert.deepEqual(deletedDrafts, [["c-sched", ["p-linked"]]]);

  // 2. Delete standalone failed post from PickedPost dialog.
  fireEvent.click(within(cell("2026-12-03@630")).getByRole("button", { name: /Standalone failed post/ }));
  fireEvent.click(dialog().getByRole("button", { name: "Delete post" }));
  await act(async () => {
    fireEvent.click(dialog().getByRole("button", { name: "Confirm delete" }));
  });
  assert.equal(screen.queryByRole("dialog"), null);
  assert.deepEqual(deletedPosts, [["p-fail-solo", "d-solo"]]);

  // 3. Published post never shows Delete post.
  fireEvent.click(within(cell("2026-12-02@600")).getByRole("button", { name: /Already published post/ }));
  assert.equal(dialog().queryByRole("button", { name: "Delete post" }), null);
});

test("Calendar post cards display the destination account (Personal vs Page and location) in Week and Month views", () => {
  const accounts = [
    {
      id: "acc-li-personal",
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
    },
    {
      id: "acc-li-org",
      workspaceId: "ws-1",
      platform: "linkedin_organization",
      platformAccountId: "urn:li:organization:1",
      displayName: "Geek @ Your Spot LLC",
      canRenew: true,
      accessExpiresAt: null,
      refreshExpiresAt: null,
      status: "connected",
      statusReason: null,
      connectedAt: "2026-12-01T00:00:00Z",
      updatedAt: "2026-12-01T00:00:00Z",
      demo: false,
    },
    {
      id: "acc-gbp",
      workspaceId: "ws-1",
      platform: "google_business",
      platformAccountId: "loc-1",
      displayName: "Geek @ Your Spot LLC (Delray Beach)",
      canRenew: true,
      accessExpiresAt: null,
      refreshExpiresAt: null,
      status: "connected",
      statusReason: null,
      connectedAt: "2026-12-01T00:00:00Z",
      updatedAt: "2026-12-01T00:00:00Z",
      demo: false,
    },
  ];

  const posts = [
    post("p-li-personal", { scheduledFor: "2026-12-03T15:00:00Z", platform: "linkedin", accountId: "acc-li-personal", title: "Personal post" }),
    post("p-li-org", { scheduledFor: "2026-12-03T15:00:00Z", platform: "linkedin", accountId: "acc-li-org", title: "Company post" }),
    post("p-gbp", { scheduledFor: "2026-12-03T15:00:00Z", platform: "google_business", accountId: "acc-gbp", title: "Local post" }),
  ];

  render(
    <ToastProvider>
      <PlannerCalendar
        posts={posts}
        drafts={[]}
        accounts={accounts}
        accountsProblem={null}
        runOfDraft={{}}
        capped={false}
        draftsCapped={false}
        approve={never("approved") as (draftId: string) => Promise<ApproveResult>}
        approveDays={never("approved") as (from: string, to: string) => Promise<ApproveDaysResult>}
        reschedule={never("moved") as (draftId: string, plannedAt: string) => Promise<RescheduleResult>}
        editWords={never("edited") as (draftId: string, words: DraftWords) => Promise<EditWordsResult>}
        dailyPlan={DEFAULT_DAILY_PLAN}
      />
    </ToastProvider>,
  );

  const slot = within(cell("2026-12-03@600"));
  slot.getByText(/Personal: Jeff Martin/);
  slot.getByText(/Page: Geek @ Your Spot LLC/);
  slot.getByText(/Geek @ Your Spot LLC \(Delray Beach\)/);

  // Switch to Month view and confirm destinations still appear on Month cards.
  fireEvent.click(screen.getByRole("button", { name: "Month" }));
  screen.getByText("Personal: Jeff Martin");
  screen.getByText("Page: Geek @ Your Spot LLC");
  screen.getByText("Geek @ Your Spot LLC (Delray Beach)");
});
