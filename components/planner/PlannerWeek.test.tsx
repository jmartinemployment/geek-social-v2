import "@/test/dom";
import assert from "node:assert/strict";
import { afterEach, beforeEach, mock, test } from "node:test";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { ApproveDaysResult, ApproveResult, EditWordsResult, RescheduleResult } from "@/app/(app)/planner/actions";
import { PlannerCalendar } from "@/components/planner/PlannerCalendar";
import { BRAND } from "@/lib/draft-edit";
import { DEFAULT_DAILY_PLAN } from "@/lib/draft-moves";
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

test("the week moves on and back, Today returns to this week, and Week or Month is kept in the page's address", () => {
  render(planner({ drafts: [] }));
  fireEvent.click(screen.getByRole("button", { name: "The week after" }));
  screen.getByRole("heading", { name: "6 to 12 December 2026" });
  fireEvent.click(screen.getByRole("button", { name: "The week before" }));
  fireEvent.click(screen.getByRole("button", { name: "The week before" }));
  screen.getByRole("heading", { name: "22 to 28 November 2026" });
  fireEvent.click(screen.getByRole("button", { name: "Today" }));
  screen.getByRole("heading", { name: "29 November to 5 December 2026" });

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

test("a published, missed or rewritten draft stays put in the week and says why; a daily draft whose time is unknown is listed apart", () => {
  render(
    planner({
      drafts: [
        campaign("c-missed", { reviewState: "approved", publishState: "missed", publishAt: "2026-12-05T14:00:00Z" }),
        campaign("c-rewriting", { platform: "instagram", reviewState: "rewriting" }),
        daily("daily-li", { platform: "linkedin" }),
      ],
      dailyPlan: null,
    }),
  );
  assert.equal(cardIn("2026-12-05@540", /Facebook/)?.getAttribute("title"), "It was missed, so it does not move.");
  assert.equal(cardIn("2026-12-05@540", /Instagram/)?.getAttribute("title"), "It is being rewritten, so it does not move until the rewrite is done.");
  assert.equal(cardIn("2026-12-05@540", /Facebook/)?.getAttribute("aria-roledescription"), null);
  const untimed = screen.getByRole("rowheader", { name: "Time not known" }).closest("tr") as HTMLElement;
  assert.match(within(untimed).getByRole("button", { name: /LinkedIn/ }).textContent ?? "", /Time not known/);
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

test("an approved, scheduled draft is edited and stays approved and scheduled; a missed or published one is shown as it is, with why", () => {
  const scheduled = campaign("c-fb-a", { reviewState: "approved", publishState: "scheduled", publishAt: "2026-12-05T14:00:00Z", postId: "post-1" });
  render(planner({ drafts: [scheduled], posts: [post("post-1", { platform: "facebook", scheduledFor: "2026-12-05T14:00:00Z" })] }));
  open("2026-12-05@540", /A: Payroll/);
  dialog().getByText("It stays approved and scheduled; the scheduled post uses your changes.");
  field("Caption");
  cleanup();

  render(planner({ drafts: [campaign("c-fb-a", { reviewState: "approved", publishState: "missed", publishAt: "2026-12-05T14:00:00Z" })] }));
  open();
  dialog().getByText("It was missed, so it is not edited.");
  assert.equal(dialog().queryByRole("textbox"), null);
  assert.equal(dialog().queryByRole("button", { name: "Save" }), null);
  dialog().getByText("Payroll taxes done right");
  cleanup();

  render(planner({ drafts: [scheduled], posts: [post("post-1", { platform: "facebook", status: "published", scheduledFor: "2026-12-05T14:00:00Z" })] }));
  open("2026-12-05@540", /A: Payroll/);
  dialog().getByText("It is published, so it is not edited.");
  assert.equal(dialog().queryByRole("textbox"), null);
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
