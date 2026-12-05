import "@/test/set-env";
import "@/test/dom";
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { LiveContext } from "@/components/LiveProvider";
import { RunScreen, type NewRunScreen, type RunStateScreen } from "@/components/run/RunScreen";
import { briefAddress } from "@/lib/content-creator";
import type { AgentRun, AgentRunDraft, Cta, ProjectBriefView, RagPage } from "@/lib/geekapi/runs/types";

afterEach(cleanup);

/** The live stream stands still: no message arrives, so the run log shows what it was given. */
const still = { state: { kind: "live" as const }, subscribe: () => () => {}, reconnect: () => {} };
const replaced: string[] = [];
const router = {
  replace: (href: string) => replaced.push(href),
  push: () => {},
  refresh: () => {},
  prefetch: () => {},
  back: () => {},
  forward: () => {},
} as never;

const BRIEF: ProjectBriefView = {
  id: "project-1",
  name: "Juniper Ledger",
  siteUrl: "https://juniperledger.example",
  partnerUrls: ["https://ledgerflow.example"],
  competitorUrls: ["https://quickclose.example/"],
  readable: true,
  fields: [
    { label: "Target keyword", value: "month end close checklist" },
    { label: "Tone of voice", value: "Consultant / Professional" },
  ],
  eeat: ["first-hand experience"],
  failures: [],
  unfinished: [],
  refusal: null,
};

const PAGES: RagPage[] = [
  { id: "page-1", type: "pillar", name: "Month-end close for service businesses", writtenAt: "2026-11-20T00:00:00Z" },
  { id: "page-2", type: "blog", name: "Close your books in five days", writtenAt: "2026-11-22T00:00:00Z" },
];

const CTA: Cta = {
  id: "cta-1",
  workspaceId: "ws-1",
  label: "Book a free books review",
  purpose: "Review",
  targetUrl: "https://juniperledger.example/books-review",
  isActive: true,
  createdAt: "2026-11-01T00:00:00Z",
  updatedAt: "2026-11-01T00:00:00Z",
};

function shown(props: NewRunScreen | RunStateScreen) {
  return render(
    <AppRouterContext.Provider value={router}>
      <LiveContext.Provider value={still}>
        <RunScreen {...props} />
      </LiveContext.Provider>
    </AppRouterContext.Provider>,
  );
}

const column = (name: string) => screen.getByRole("heading", { level: 2, name }).closest("section") as HTMLElement;
const columns = () => screen.getAllByRole("heading", { level: 2 }).map((heading) => heading.textContent);

// ----- New run -----

const NEW: NewRunScreen = {
  mode: "new",
  ragAccess: true,
  demo: true,
  projects: { ok: true, value: [{ id: "project-1", name: "Juniper Ledger", topic: "Month-end close", status: "active", startDate: "2026-11-01", createdAtUtc: "2026-11-01T00:00:00Z" }] },
  projectId: "project-1",
  brief: { ok: true, value: BRIEF },
  pages: { ok: true, value: PAGES },
  media: { ok: true, value: { media: [], usedBytes: 0, quotaBytes: 1 } },
  ctas: { ok: true, value: [CTA] },
};

const footerSays = (text: string | RegExp) => screen.getByText(text);
const writeOffered = () => screen.queryByRole("button", { name: "Write the pieces" });
const tick = (name: string) => fireEvent.click(screen.getByRole("checkbox", { name }));

test("a new run is the run screen's new state: Project, Brief and Pieces, with Content type and Where it goes under the brief", () => {
  shown(NEW);
  assert.deepEqual(columns(), ["Project", "Brief", "Pieces"]);
  const brief = within(column("Brief"));
  assert.equal(brief.getByRole("link", { name: "Edit in Content Creator" }).getAttribute("href"), briefAddress("project-1"));
  brief.getByText("month end close checklist");
  brief.getByRole("region", { name: "Content type" });
  brief.getByText(/^There is no Ad type and no Image type\./);
  brief.getByText("Emails come in Stage 5, once Geek-Accounting's CRM exists.");
  brief.getByText(/^The run writes one article of its own, copied out from the planner/);
  for (const kind of ["Text post", "Graphic", "Carousel", "Video script"]) brief.getByRole("checkbox", { name: kind });
  for (const place of ["LinkedIn Page", "Facebook Page", "Instagram", "YouTube", "Meta ads", "Google ads"]) brief.getByRole("checkbox", { name: place });
  // Long form is a later workflow: no tick that does nothing. A Short video is cut from a video, so a run from the brief has no tick for it.
  for (const none of ["Pillar", "Blog", "Tool page", "Short video"]) assert.equal(brief.queryByRole("checkbox", { name: none }), null);
  brief.getByText(/^Sent to Meta ads or Google ads|the graphic is the ad/);
  within(column("Project")).getByRole("combobox", { name: "Short pieces link to" });
  within(column("Pieces")).getByText("Nothing written yet");
});

test("each of GeekAPI's refusals is said before Write the pieces is offered, and it is offered once none is left", () => {
  shown(NEW);
  footerSays("Tick at least one short piece to make: Text post, Graphic, Carousel or Video script.");
  assert.equal(writeOffered(), null);

  tick("Text post");
  assert.equal((screen.getByRole("spinbutton", { name: "How many: Text post" }) as HTMLInputElement).value, "1");
  footerSays("Text post is ticked, but no place that takes it is. Tick LinkedIn Page or Facebook Page under Where it goes.");

  tick("LinkedIn Page");
  tick("YouTube");
  footerSays("YouTube is ticked, but nothing ticked goes there: it takes Short videos.");
  tick("YouTube");

  fireEvent.change(screen.getByRole("spinbutton", { name: "How many: Text post" }), { target: { value: "12" } });
  footerSays("Text post: make 1 to 10.");
  fireEvent.change(screen.getByRole("spinbutton", { name: "How many: Text post" }), { target: { value: "6" } });

  footerSays("Choose the page the short pieces link to, or None.");
  fireEvent.change(screen.getByRole("combobox", { name: "Short pieces link to" }), { target: { value: "page-1" } });
  assert.ok(writeOffered());

  tick("Graphic");
  tick("Meta ads");
  footerSays("Choose the CTA for the ads.");
  assert.equal(writeOffered(), null);
  fireEvent.change(screen.getByRole("combobox", { name: "CTA for the ads" }), { target: { value: "cta-1" } });
  assert.ok(writeOffered());
  within(column("Pieces")).getByText(/^Press Write the pieces\. The run writes an article, 6 text posts and 1 graphic from the brief and the research/);
});

test("an unfinished brief is said in GeekAPI's words, with the way to finish it, and Write the pieces is not offered", () => {
  const refusal = "Finish this project's brief in Content Creator: Audience segment.";
  shown({ ...NEW, brief: { ok: true, value: { ...BRIEF, unfinished: ["Audience segment"], refusal } } });
  tick("Text post");
  tick("LinkedIn Page");
  assert.equal(screen.getAllByText(refusal).length, 2);
  within(column("Brief")).getByRole("link", { name: "Finish it in Content Creator" });
  assert.equal(writeOffered(), null);
});

test("a run from text offers Short video only from a video, and refuses graphics outside the RAG owner's workspace", () => {
  shown({ ...NEW, ragAccess: false, demo: false, projects: null, projectId: null, brief: null, pages: null });
  assert.deepEqual(
    within(column("Project")).getAllByRole("button").map((button) => button.textContent),
    ["Text", "A video"],
  );
  assert.equal(screen.queryByRole("checkbox", { name: "Short video" }), null);
  tick("Graphic");
  tick("Instagram");
  footerSays("A graphic carries its project's mark, and a run from text has no project. Start from the brief or a page to make graphics.");
  fireEvent.click(screen.getByRole("button", { name: "A video" }));
  screen.getByRole("checkbox", { name: "Short video" });
});

test("a project with no published page says its short pieces carry no link, and asks nothing", () => {
  shown({ ...NEW, pages: { ok: true, value: [] } });
  within(column("Project")).getByText("No link: this project has no published page. Its text posts and graphics go out without one.");
  tick("Carousel");
  tick("LinkedIn Page");
  assert.ok(writeOffered());
});

// ----- A run -----

const GRAPHIC = (n: number, violator: string) => ({
  headline: `Close your books ${n}`,
  orangeWords: "in five days",
  line: "Three Friday habits that move month-end from day fifteen to day five.",
  violator,
  violatorWords: violator === "check-mark" ? null : "Free books review",
  picturePrompt: "The Robot at a tidy desk, a calendar behind it",
  captions: { linkedin: `Graphic ${n} on LinkedIn.`, facebook: `Graphic ${n} on Facebook.`, instagram: `Graphic ${n}. Link in bio.` },
  ads: { meta_ads: { primaryText: `A free books review ${n}.`, headline: `Free Books Review ${n}` }, google_ads: null },
});

const LINK = "https://juniperledger.example/blog/five-day-close";

const RUN: AgentRun = {
  id: "run-1",
  workspaceId: "ws-1",
  method: "repurpose",
  sourceType: "rag_project",
  ragProjectId: "project-1",
  ragAngle: null,
  ragPageId: null,
  sourceMediaId: null,
  sourceText: null,
  sourceTitle: null,
  status: "completed",
  currentStep: "done",
  contentBrief: {
    brief: { angle: "Close the books by day five.", audience: "Owners of service firms", keyPoints: ["Three Friday habits"], citations: [], quotableMoments: [] },
    page: null,
    link: LINK,
    violators: ["starburst", "ribbon"],
    adsCta: { id: "cta-1", label: "Book a free books review", targetUrl: "https://juniperledger.example/books-review", purpose: "Review" },
    brand: { projectId: "project-1", name: "Juniper Ledger", siteUrl: null },
  },
  editorialOutputs: {
    article: null,
    cta: null,
    textPosts: [
      { linkedin: { text: "Most small businesses close their books around day fifteen.", hashtags: ["bookkeeping", "monthend", "smallbusiness"] }, facebook: { text: "Still closing in week three?" } },
      { linkedin: { text: "Second post.", hashtags: ["a1", "b2", "c3"] }, facebook: { text: "Second post on Facebook." } },
    ],
    graphics: [GRAPHIC(1, "starburst"), GRAPHIC(2, "ribbon")],
    carousels: [{ title: "The five-day close", slides: [{ heading: "One", body: "Two" }] }],
  },
  videoOutputs: { scripts: [{ hook: "Why do your books close so late?", beats: [{ spoken: "Because.", bRoll: "Desk" }], close: "Try it." }], shorts: null },
  qaReport: null,
  pieces: {
    counts: { text_post: 2, graphic: 2, carousel: 1, video_script: 1 },
    places: ["linkedin", "facebook", "instagram", "meta_ads"],
    linkPageId: "page-2",
    ctaId: "cta-1",
  },
  derivedMediaIds: [],
  failureStep: null,
  errorMessage: null,
  workerLockId: null,
  lockedUntil: null,
  createdAt: "2026-12-04T09:00:00Z",
  updatedAt: "2026-12-04T09:08:00Z",
  completedAt: "2026-12-04T09:08:00Z",
};

const draft = (id: string, platform: string, title: string | null, bodyText: string, linkUrl: string | null): AgentRunDraft => ({
  id,
  workspaceId: "ws-1",
  runId: "run-1",
  method: "repurpose",
  platform,
  postType: "graphic",
  title,
  bodyText,
  mediaId: `media-${id}`,
  carouselSlides: null,
  hashtags: null,
  createdAt: "2026-12-04T09:08:00Z",
  updatedAt: "2026-12-04T09:08:00Z",
  linkUrl,
});

const DRAFTS: AgentRunDraft[] = [
  draft("g1-li", "linkedin", "Close your books 1", "Graphic 1 on LinkedIn.", LINK),
  draft("g1-fb", "facebook", "Close your books 1", "Graphic 1 on Facebook.", LINK),
  draft("g1-ig", "instagram", "Close your books 1", "Graphic 1. Link in bio.", LINK),
  draft("g1-meta-sq", "meta_ads", "Free Books Review 1", "Meta ads, 1080 by 1080\n\nPrimary text: A free books review 1.\nHeadline: Free Books Review 1", CTA.targetUrl),
  draft("g1-meta-tall", "meta_ads", "Free Books Review 1", "Meta ads, 1080 by 1920\n\nPrimary text: A free books review 1.\nHeadline: Free Books Review 1", CTA.targetUrl),
];

function runScreen(change: Partial<RunStateScreen> = {}, run: Partial<AgentRun> = {}): RunStateScreen {
  return {
    mode: "run",
    run: { ...RUN, ...run },
    project: { ok: true, value: BRIEF },
    pages: { ok: true, value: PAGES },
    article: { ok: false, error: { message: "The article is not written yet.", status: 404, code: "not_found" } },
    steps: { ok: true, value: [] },
    drafts: { ok: true, value: DRAFTS },
    ctas: { ok: true, value: [CTA] },
    piece: null,
    n: null,
    ...change,
  };
}

const rowTexts = () =>
  within(column("Pieces"))
    .getAllByRole("link")
    .filter((link) => link.getAttribute("href")?.includes("?piece=") && !link.getAttribute("href")?.includes("&n="))
    .map((link) => link.textContent);

test("a run is the same screen in its run state: four columns, and the choices it was started with read-only", () => {
  shown(runScreen());
  assert.deepEqual(columns(), ["Project", "Brief", "Pieces", "What goes out"]);
  const brief = within(column("Brief"));
  assert.equal(brief.queryAllByRole("checkbox").length, 0);
  assert.equal(brief.queryAllByRole("spinbutton").length, 0);
  brief.getByText(/^There is no Ad type and no Image type\./);
  brief.getByText("Emails come in Stage 5, once Geek-Accounting's CRM exists.");
  brief.getByText("LinkedIn Page, Facebook Page, Instagram and Meta ads");
  brief.getByText("Not ticked: YouTube and Google ads");

  const project = within(column("Project"));
  project.getByText("Juniper Ledger");
  assert.equal(project.getByText("The brief").getAttribute("aria-current"), "true");
  project.getByText("Close your books in five days");
  assert.equal(project.getByRole("link", { name: LINK }).getAttribute("href"), LINK);
  project.getByText("juniperledger.example");
});

test("Pieces has a row per kind with its count, its places and its state", () => {
  shown(runScreen());
  assert.deepEqual(rowTexts(), [
    "The run's briefWritten",
    "ArticleLinkedIn, copied outNot written",
    "2 text postsLinkedIn, FacebookWritten",
    "2 graphicsLinkedIn, Facebook, Instagram, Meta adsWritten",
    "1 carouselLinkedInWritten",
    "1 video scriptCopied out to recordWritten",
  ]);
  screen.getByText("This run makes 2 text posts, 2 graphics, 1 carousel and 1 video script. The 2 graphics are also the Meta ads.");
});

test("the open kind pages through its pieces, read-only, and each graphic names its violator", () => {
  shown(runScreen({ piece: "graphic", n: 2 }));
  const pieces = within(column("Pieces"));
  const open = pieces.getByRole("region", { name: "Graphic 2 of 2" });
  within(open).getByText("Close your books 2");
  within(open).getByText("Violator");
  within(open).getByText("Ribbon");
  assert.equal(within(open).getByRole("link", { name: "‹ Previous" }).getAttribute("href"), "/runs/run-1?piece=graphic&n=1");
  assert.equal(within(open).queryByRole("link", { name: "Next ›" }), null);
  within(open).getByText("Next ›");
  assert.equal(within(open).queryAllByRole("textbox").length, 0);
});

test("What goes out shows the open text post on each place it goes, each with its link at the end", () => {
  shown(runScreen({ piece: "text_post", n: 1 }));
  const out = within(column("What goes out"));
  const linkedIn = within(out.getByRole("article", { name: "LinkedIn Page: text post 1" }));
  linkedIn.getByText("Most small businesses close their books around day fifteen.");
  linkedIn.getByText("#bookkeeping");
  assert.equal(linkedIn.getByRole("link", { name: LINK }).getAttribute("href"), LINK);
  const facebook = within(out.getByRole("article", { name: "Facebook Page: text post 1" }));
  facebook.getByText("Still closing in week three?");
  facebook.getByRole("link", { name: LINK });
  assert.equal(facebook.queryByText(/^#/), null);
  out.getByText("The video script is not posted: copy it from the planner to record.");
});

test("without a published page each piece says it has no link", () => {
  const noLink = { ...RUN.contentBrief as object, link: null };
  shown(
    runScreen({ pages: { ok: true, value: [] }, piece: "text_post" }, { contentBrief: noLink, pieces: { ...(RUN.pieces as object), linkPageId: null } }),
  );
  const out = within(column("What goes out"));
  assert.equal(out.getAllByText("No link: this project has no published page.").length, 2);
  within(column("Project")).getByText("No link: this project has no published page.");
});

test("each graphic is shown from its draft's file on every place, and each ad at its sizes with its words and its CTA", () => {
  shown(runScreen({ piece: "graphic" }));
  const out = within(column("What goes out"));
  const linkedIn = within(out.getByRole("article", { name: "LinkedIn Page: graphic 1" }));
  assert.equal(linkedIn.getByRole("img").getAttribute("src"), "/api/drafts/g1-li/graphic.jpg");
  linkedIn.getByRole("link", { name: LINK });
  within(out.getByRole("article", { name: "Instagram: graphic 1" })).getByText("Instagram links no caption: its link is the one in your bio.");

  const meta = within(out.getByRole("article", { name: "Meta ads: graphic 1" }));
  assert.deepEqual(
    meta.getAllByRole("img").map((img) => img.getAttribute("src")),
    ["/api/drafts/g1-meta-sq/graphic.jpg", "/api/drafts/g1-meta-tall/graphic.jpg"],
  );
  meta.getByText("A free books review 1.");
  meta.getByText("Free Books Review 1");
  meta.getByRole("link", { name: CTA.targetUrl });
  meta.getByText("Not posted: its words and its files are copied into Meta Ads Manager from the planner.");
});

test("a graphic not yet drawn says when it will be, and the footer offers the run's copy-out drafts once it is done", () => {
  shown(runScreen({ piece: "graphic", drafts: null }, { status: "in_progress", currentStep: "channel_qa_agent" }));
  assert.ok(screen.getAllByText(/^Drawn once every piece has passed the judge/).length > 0);
  assert.equal(screen.queryByRole("link", { name: /^Copy/ }), null);
  cleanup();

  shown(runScreen());
  assert.equal(screen.getByRole("link", { name: "Copy the article, the ads and the script" }).getAttribute("href"), "/planner?view=list&copy=run-1");
  screen.getByRole("link", { name: "Book a free books review" });
  cleanup();

  shown(runScreen({ article: null }, { ragPageId: "page-1" }));
  screen.getByRole("link", { name: "Copy the ads and the script" });
});

test("a run stored before it was asked what to make still renders: its one post, carousel and script, and no link", () => {
  shown(
    runScreen(
      { piece: "text_post", drafts: null, ctas: null },
      {
        pieces: null,
        contentBrief: { brief: { angle: "a", audience: "b", keyPoints: [], citations: [], quotableMoments: [] }, page: null },
        editorialOutputs: { article: null, cta: null, post: { text: "The old post.", hashtags: ["a1", "b2", "c3"] }, carousel: { title: "Old deck", slides: [] } },
        videoOutputs: { script: { hook: "Old hook?", beats: [], close: "Done." } },
      },
    ),
  );
  assert.deepEqual(rowTexts(), [
    "The run's briefWritten",
    "ArticleLinkedIn, copied outNot written",
    "1 text postLinkedInWritten",
    "1 carouselLinkedInWritten",
    "1 video scriptCopied out to recordWritten",
  ]);
  within(column("Brief")).getByText("This run was started before a run was asked what to make, so it made what its source fixed then.");
  const out = within(column("What goes out"));
  within(out.getByRole("article", { name: "LinkedIn Page: text post 1" })).getByText("The old post.");
  out.getByText("No link: this run was made before pieces carried their link.");
  assert.equal(out.queryByRole("article", { name: /Facebook/ }), null);
});

test("a run whose stored pieces cannot be read says so where they would be, and still shows the rest", () => {
  shown(runScreen({}, { editorialOutputs: { textPosts: [{ linkedin: { text: 5 } }] } }));
  assert.match(within(column("Pieces")).getByRole("link", { name: /2 text posts/ }).textContent ?? "", /Cannot be read$/);
  within(column("Pieces")).getByRole("link", { name: /1 video script/ });
});
