import "@/test/dom";
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { cleanup, render, screen, within } from "@testing-library/react";
import { LiveContext } from "@/components/LiveProvider";
import { BriefColumn, OutColumn, PiecesColumn, ProjectColumn, type RunScreen } from "@/components/run/RunColumns";
import { readRunOutputs } from "@/components/run/RunOutputs";
import { briefAddress } from "@/lib/content-creator";
import type { AgentRun, ProjectBriefView } from "@/lib/geekapi/runs/types";

afterEach(cleanup);

/** The live stream stands still: no message arrives, so the run log shows what it was given. */
const still = { state: { kind: "live" as const }, subscribe: () => () => {}, reconnect: () => {} };

const RUN: AgentRun = {
  id: "run-1",
  workspaceId: "ws-1",
  method: "repurpose",
  sourceType: "rag_project",
  ragProjectId: "project-1",
  ragAngle: null,
  ragPageId: "page-1",
  sourceMediaId: null,
  sourceText: null,
  sourceTitle: "Month-end close for service businesses",
  status: "in_progress",
  currentStep: "parallel_generation",
  contentBrief: {
    brief: {
      angle: "Close the books by day five.",
      audience: "Owners of service firms",
      keyPoints: ["Three Friday habits"],
      citations: [],
      quotableMoments: [],
    },
    page: { pageId: "page-1", title: "Month-end close for service businesses", text: "The page." },
  },
  editorialOutputs: { post: { text: "Most small businesses close their books around day fifteen.", hashtags: ["bookkeeping"] } },
  videoOutputs: null,
  qaReport: null,
  derivedMediaIds: [],
  failureStep: null,
  errorMessage: null,
  workerLockId: null,
  lockedUntil: null,
  createdAt: "2026-12-04T09:00:00Z",
  updatedAt: "2026-12-04T09:05:00Z",
  completedAt: null,
};

const BRIEF: ProjectBriefView = {
  id: "project-1",
  name: "Juniper Ledger",
  siteUrl: "https://juniperledger.example",
  partnerUrls: ["https://ledgerflow.example"],
  competitorUrls: ["https://quickclose.example/"],
  readable: true,
  fields: [
    { label: "Target keyword", value: "month end close checklist" },
    { label: "Primary intent", value: "Commercial investigation" },
    { label: "Buying stage", value: "Consideration" },
    { label: "Tone of voice", value: "Consultant / Professional" },
    { label: "The core problem", value: "The books close 9 days after month end, too late to act on." },
  ],
  eeat: ["first-hand experience", "expertise"],
  failures: [{ problem: "Receipts pile up until the last week of the month.", remedy: "Capture each receipt the day it arrives." }],
  unfinished: [],
  refusal: null,
};

function screenOf(change: Partial<RunScreen> = {}, run: Partial<AgentRun> = {}): RunScreen {
  const whole = { ...RUN, ...run };
  return {
    run: whole,
    project: { ok: true, value: BRIEF },
    startPage: { ok: true, value: { id: "page-1", type: "pillar", name: "Month-end close for service businesses", writtenAt: "2026-11-20T00:00:00Z" } },
    outputs: readRunOutputs(whole),
    article: { ok: true, value: null },
    steps: { ok: true, value: [] },
    picked: null,
    ...change,
  };
}

function shown(screenData: RunScreen) {
  return render(
    <LiveContext.Provider value={still}>
      <div>
        <ProjectColumn screen={screenData} />
        <BriefColumn screen={screenData} />
        <PiecesColumn screen={screenData} />
        <OutColumn screen={screenData} />
      </div>
    </LiveContext.Provider>,
  );
}

const column = (name: string) => screen.getByRole("heading", { level: 2, name }).closest("section") as HTMLElement;

test("a run is four columns: Project, Brief, Pieces and What goes out", () => {
  shown(screenOf());
  assert.deepEqual(
    screen.getAllByRole("heading", { level: 2 }).map((heading) => heading.textContent),
    ["Project", "Brief", "Pieces", "What goes out"],
  );
});

test("the Project column names the project, the page the run started from, what short pieces link to, and the research", () => {
  shown(screenOf());
  const project = within(column("Project"));
  project.getByText("Juniper Ledger");
  project.getByText("A page");
  project.getByText("Pillar");
  assert.match(project.getByText(/^Month-end close for service businesses, at the address/).textContent ?? "", /added to each piece when it is\s+scheduled/);
  project.getByText("juniperledger.example");
  project.getByText("Your site");
  project.getByText("ledgerflow.example");
  project.getByText("Partner");
  project.getByText("quickclose.example");
  project.getByText("Competitor");
});

test("the Brief column shows Content Creator's brief read-only, with a link to edit it there", () => {
  shown(screenOf());
  const brief = within(column("Brief"));
  assert.equal(brief.getByRole("link", { name: "Edit in Content Creator" }).getAttribute("href"), briefAddress("project-1"));
  brief.getByText("Target keyword");
  brief.getByText("month end close checklist");
  brief.getByText("Consultant / Professional");
  brief.getByText("first-hand experience");
  brief.getByText("Fix: Capture each receipt the day it arrives.");
  assert.equal(brief.queryAllByRole("textbox").length, 0);
  assert.equal(brief.queryAllByRole("combobox").length, 0);
});

test("an unfinished brief is marked field by field, and the run screen says a new run is refused until it is finished", () => {
  shown(
    screenOf({
      project: {
        ok: true,
        value: {
          ...BRIEF,
          fields: [...BRIEF.fields, { label: "Audience segment", value: null }],
          unfinished: ["Audience segment"],
          refusal: "Finish this project's brief in Content Creator: Audience segment.",
        },
      },
    }),
  );
  const brief = within(column("Brief"));
  brief.getByText("Finish this project's brief in Content Creator: Audience segment. A new run from this project is refused until it is.");
  brief.getByText("To fill in");
  brief.getByText("Not filled in");
});

test("a run from a page writes no article; each piece shows its state, and the first one written is open", () => {
  shown(screenOf());
  const pieces = within(column("Pieces"));
  const rows = pieces.getAllByRole("link").map((link) => link.textContent);
  assert.deepEqual(rows, [
    "The run's briefWritten",
    "LinkedIn postLinkedInWritten",
    "LinkedIn carouselLinkedIn, as a PDFBeing written",
    "Video scriptYouTube, copied out to recordBeing written",
  ]);
  assert.equal(pieces.getByRole("link", { current: true }).getAttribute("href"), "/runs/run-1?piece=post");
  pieces.getByRole("region", { name: "LinkedIn post" });
  pieces.getByText("Most small businesses close their books around day fifteen.");
  pieces.getByText(/^The run writes a LinkedIn post, a LinkedIn carousel and a video script to record from the page/);
});

test("the piece picked in the address is the one open", () => {
  shown(screenOf({ picked: "brief" }));
  const pieces = within(column("Pieces"));
  pieces.getByRole("region", { name: "The run's brief" });
  pieces.getByText("Close the books by day five.");
});

test("What goes out shows each written piece where it goes, and nothing for a piece not yet written", () => {
  shown(screenOf());
  const out = within(column("What goes out"));
  out.getByText("LinkedIn: post");
  out.getByText("#bookkeeping");
  out.getByText("The link to the long-form piece is added when it is scheduled.");
  assert.equal(out.queryByText("LinkedIn: carousel"), null);
  assert.equal(out.queryByText(/drafts are in your/), null);
});

test("a failed run says where and why, and a piece it never wrote is said as not written", () => {
  shown(screenOf({}, { status: "failed", failureStep: "channel_qa_agent", errorMessage: "The judge refused the carousel twice." }));
  const pieces = within(column("Pieces"));
  pieces.getByText('The run failed at "Checking the pieces": The judge refused the carousel twice.');
  assert.match(pieces.getByRole("link", { name: /LinkedIn carousel/ }).textContent ?? "", /Not written$/);
});

test("a stored piece that cannot be read is said, never shown as unwritten", () => {
  shown(screenOf({}, { editorialOutputs: { post: { text: 5 } } }));
  const pieces = within(column("Pieces"));
  assert.match(pieces.getByRole("link", { name: /LinkedIn post/ }).textContent ?? "", /Cannot be read$/);
  assert.match(pieces.getByRole("link", { name: /LinkedIn carousel/ }).textContent ?? "", /Cannot be read$/);
});

test("a run from text has no Content Creator brief and says what it quotes", () => {
  shown(screenOf({ project: null, startPage: null }, { sourceType: "text", ragProjectId: null, ragPageId: null, sourceText: "Our close takes five days." }));
  within(column("Project")).getByText("The text alone: every quote and figure in the pieces comes from it.");
  within(column("Brief")).getByText(/A run from text has no Content Creator brief/);
  assert.deepEqual(
    within(column("Pieces"))
      .getAllByRole("link")
      .map((link) => link.textContent?.split(/(?=Written|Being written)/)[0]),
    ["The run's brief", "ArticleLinkedIn, copied out: LinkedIn has no API for writing an article", "LinkedIn postLinkedIn", "LinkedIn carouselLinkedIn, as a PDF", "Video scriptYouTube, copied out to record"],
  );
});
