import "@/test/set-env";
import "@/test/dom";
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { LiveContext } from "@/components/LiveProvider";
import { RunScreen, type NewRunScreen, type RunStateScreen } from "@/components/run/RunScreen";
import type { EarlierRun } from "@/lib/earlier-runs";
import type { AgentRun, AgentRunDraft, Cta, ProjectBriefView, RagPage } from "@/lib/geekapi/runs/types";

afterEach(cleanup);

/** The live stream stands still: no message arrives, so the run log shows what it was given. */
const still = { state: { kind: "live" as const }, subscribe: () => () => {}, reconnect: () => {} };
const replaced: string[] = [];
const pushed: string[] = [];
const router = {
  replace: (href: string) => replaced.push(href),
  push: (href: string) => pushed.push(href),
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

const PILLAR_ADDRESS = "https://juniperledger.example/month-end-close";

const PAGES: RagPage[] = [
  { id: "page-1", type: "pillar", name: "Month-end close for service businesses", writtenAt: "2026-11-20T00:00:00Z", address: PILLAR_ADDRESS, noAddress: null },
  {
    id: "page-2",
    type: "blog",
    name: "Close your books in five days",
    writtenAt: "2026-11-22T00:00:00Z",
    address: "https://juniperledger.example/blog/five-day-close",
    noAddress: null,
  },
];

const NO_ADDRESS =
  'The newest crawl of your site holds no one page that is "What a bookkeeper does each month", so the short pieces would have nothing to link to. Once the page is published and the site is crawled again, write the pieces again.';
const UNCRAWLED: RagPage = {
  id: "page-3",
  type: "blog",
  name: "What a bookkeeper does each month",
  writtenAt: "2026-11-24T00:00:00Z",
  address: null,
  noAddress: NO_ADDRESS,
};

/** The workspace's runs as "Earlier posts" lists them, newest first. */
const EARLIER: EarlierRun[] = [
  { id: "run-2", createdAt: "2026-12-05T10:30:00Z", start: "A video", title: "Cash flow Q&A for contractors", state: "In progress" },
  { id: "run-1", createdAt: "2026-12-04T09:00:00Z", start: "The brief", title: null, state: "Completed" },
];

/** A time as the picker says it in the browser: the viewer's own time zone, as <Time> says it. */
const localTime = (iso: string) =>
  new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));

const picker = () => screen.getByRole("combobox", { name: "Earlier posts" }) as HTMLSelectElement;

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
  earlier: { ok: true, value: EARLIER },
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
  assert.equal(brief.queryByRole("link", { name: "Edit in Content Creator" }), null);
  brief.getByText("month end close checklist");
  brief.getByRole("region", { name: "Content type" });
  brief.getByText(/^An Ad is a post you don't pay for\./);
  brief.getByText("Emails come in Stage 5, once Geek-Accounting's CRM exists.");
  brief.getByText(/^The run writes one article of its own, copied out from the planner/);
  for (const kind of ["Text post", "Ad", "Carousel", "Video script"]) brief.getByRole("checkbox", { name: kind });
  for (const place of ["LinkedIn Page", "Facebook Page", "Instagram", "YouTube", "Meta ads", "Google ads"]) brief.getByRole("checkbox", { name: place });
  // Long form is a later workflow: no tick that does nothing. A Short video is cut from a video, so a run from the brief has no tick for it.
  for (const none of ["Pillar", "Blog", "Tool page", "Short video"]) assert.equal(brief.queryByRole("checkbox", { name: none }), null);
  brief.getByText(/a post on LinkedIn, Facebook or Instagram/);
  brief.getByText("Ads (Paid)");
  within(column("Project")).getByRole("combobox", { name: "Short pieces link to" });
  within(column("Pieces")).getByText("Nothing written yet");
});

test("each of GeekAPI's refusals is said before Write the pieces is offered, and it is offered once none is left", () => {
  shown(NEW);
  footerSays("Tick at least one short piece to make: Text post, Ad, Carousel or Video script.");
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

  tick("Ad");
  tick("Meta ads");
  footerSays("Choose the CTA for Ads (Paid).");
  assert.equal(writeOffered(), null);
  fireEvent.change(screen.getByRole("combobox", { name: "CTA for Ads (Paid)" }), { target: { value: "cta-1" } });
  assert.ok(writeOffered());
  within(column("Pieces")).getByText(/^Press Write the pieces\. The run writes an article, 6 text posts and 1 ad from the brief and the research/);
});

test("an unfinished brief is said in GeekAPI's words, with the way to finish it, and Write the pieces is not offered", () => {
  const refusal = "Finish this project's brief in Content Creator: Audience segment.";
  shown({ ...NEW, brief: { ok: true, value: { ...BRIEF, unfinished: ["Audience segment"], refusal } } });
  tick("Text post");
  tick("LinkedIn Page");
  assert.equal(screen.getAllByText(refusal).length, 2);
  assert.equal(within(column("Brief")).queryByRole("link", { name: /Content Creator/ }), null);
  assert.equal(writeOffered(), null);
});

test("a run from text offers Short video only from a video, and makes Ads like any other (they carry the workspace's own logo)", () => {
  shown({ ...NEW, ragAccess: false, demo: false, projects: null, projectId: null, brief: null, pages: null });
  assert.deepEqual(
    within(column("Project")).getAllByRole("button").map((button) => button.textContent),
    ["Text", "A video"],
  );
  assert.equal(screen.queryByRole("checkbox", { name: "Short video" }), null);
  tick("Ad");
  tick("Instagram");
  assert.equal(screen.queryByText(/carries its project's mark/), null);
  fireEvent.click(screen.getByRole("button", { name: "A video" }));
  screen.getByRole("checkbox", { name: "Short video" });
});

test("a project with no published page says its short pieces carry no link, and asks nothing", () => {
  shown({ ...NEW, pages: { ok: true, value: [] } });
  within(column("Project")).getByText("No link: this project has no published page. Its text posts and ads go out without one.");
  tick("Carousel");
  tick("LinkedIn Page");
  assert.ok(writeOffered());
});

test("Post has Earlier posts above the columns, with no New run choice: the workspace's runs newest first, each opened when chosen", () => {
  pushed.length = 0;
  shown(NEW);
  assert.equal(picker().value, "");
  assert.equal(picker().closest("section"), null);
  assert.equal(screen.queryByText("New run"), null);
  assert.equal(screen.queryByText("Open an earlier run"), null);
  assert.deepEqual(
    within(picker()).getAllByRole("option").map((option) => [option.textContent, (option as HTMLOptionElement).disabled]),
    [
      ["Choose one to open", true],
      [`${localTime("2026-12-05T10:30:00Z")} · A video · Cash flow Q&A for contractors · In progress`, false],
      [`${localTime("2026-12-04T09:00:00Z")} · The brief · Completed`, false],
    ],
  );
  fireEvent.change(picker(), { target: { value: "run-1" } });
  assert.deepEqual(pushed, ["/post/run-1"]);
});

test("with no earlier posts, Earlier posts says None yet instead of an empty picker", () => {
  shown({ ...NEW, earlier: { ok: true, value: [] } });
  screen.getByText("None yet.");
  assert.equal(screen.queryByRole("combobox", { name: "Earlier posts" }), null);
});

test("runs that could not be read are said where the picker would be, never shown as none", () => {
  shown({ ...NEW, earlier: { ok: false, error: { message: "GeekAPI is down", status: 503, code: "store_unavailable" } } });
  screen.getByText("Your earlier posts could not be read: GeekAPI is down");
  assert.equal(screen.queryByRole("combobox", { name: "Earlier posts" }), null);
  assert.deepEqual(columns(), ["Project", "Brief", "Pieces"]);
});

test("Short pieces link to shows the chosen page's address under the select, as drawn", () => {
  shown(NEW);
  const project = within(column("Project"));
  assert.equal(project.queryByText(PILLAR_ADDRESS), null);
  fireEvent.change(project.getByRole("combobox", { name: "Short pieces link to" }), { target: { value: "page-1" } });
  project.getByText(PILLAR_ADDRESS);
});

test("a page with no address cannot be picked to link to or to start from, and says why in GeekAPI's words", () => {
  shown({ ...NEW, pages: { ok: true, value: [...PAGES, UNCRAWLED] } });
  const project = within(column("Project"));
  const link = project.getByRole("combobox", { name: "Short pieces link to" });
  const uncrawled = within(link).getByRole("option", { name: "What a bookkeeper does each month (Blog): no address" }) as HTMLOptionElement;
  assert.equal(uncrawled.disabled, true);
  assert.equal((within(link).getByRole("option", { name: "Month-end close for service businesses (Pillar)" }) as HTMLOptionElement).disabled, false);
  project.getByText(NO_ADDRESS);

  tick("Text post");
  tick("LinkedIn Page");
  fireEvent.change(link, { target: { value: "page-3" } });
  assert.equal(project.queryByText(/^https:/), null);
  footerSays("Choose the page the short pieces link to, or None.");
  assert.equal(writeOffered(), null);

  fireEvent.click(project.getByRole("button", { name: "A page" }));
  const start = project.getByRole("combobox", { name: "Page to start from" });
  assert.equal((within(start).getByRole("option", { name: "What a bookkeeper does each month (Blog): no address" }) as HTMLOptionElement).disabled, true);
  project.getByText(NO_ADDRESS);
  fireEvent.change(start, { target: { value: "page-1" } });
  project.getByText(PILLAR_ADDRESS);
  assert.ok(writeOffered());
});

test("the page pickers say which crawl of the site the addresses come from, and say nothing when GeekAPI gives no date", () => {
  const crawledAt = "2026-12-08T14:30:00Z";
  shown({ ...NEW, pages: { ok: true, value: PAGES.map((page) => ({ ...page, crawledAt })) } });
  const project = within(column("Project"));
  const note = project.getByText(/^Addresses from the crawl of your site made/);
  assert.equal(note.querySelector("time")?.getAttribute("datetime"), crawledAt);

  fireEvent.click(project.getByRole("button", { name: "A page" }));
  project.getByText(/^Addresses from the crawl of your site made/);
  cleanup();

  shown(NEW);
  assert.equal(within(column("Project")).queryByText(/^Addresses from the crawl/), null);
});

test("A page of your site lists the newest crawl's pages by section, with the crawl's date and the chosen page's address", () => {
  const sitePages = {
    ok: true as const,
    value: {
      runId: "crawl-1",
      crawledAt: "2026-12-08T08:40:00Z",
      pages: [
        { pageId: "site-1", title: "Close faster", url: "https://geekatyourspot.com/blog/close-faster", section: "blog" },
        { pageId: "site-2", title: "Ad Spend Optimization", url: "https://geekatyourspot.com/use-cases/ad-spend-optimization", section: "use-cases" },
      ],
    },
  };
  shown({ ...NEW, sitePages });
  const project = within(column("Project"));
  fireEvent.click(project.getByRole("button", { name: "A page of your site" }));
  const select = project.getByRole("combobox", { name: "Page of your site" });
  assert.deepEqual([...select.querySelectorAll("optgroup")].map((group) => group.getAttribute("label")), ["blog", "use-cases"]);
  project.getByText(/^2 pages from the crawl of your site made/);
  assert.equal((document.querySelector('input[name="siteRunId"]') as HTMLInputElement).value, "crawl-1");

  fireEvent.change(select, { target: { value: "site-2" } });
  project.getByText("https://geekatyourspot.com/use-cases/ad-spend-optimization");
});

test("a project none of whose pages has an address cannot start a run from a page, and says so before Write the pieces", () => {
  shown({ ...NEW, pages: { ok: true, value: [UNCRAWLED] } });
  fireEvent.click(within(column("Project")).getByRole("button", { name: "A page" }));
  tick("Text post");
  tick("LinkedIn Page");
  footerSays("No page of this project has an address in the crawl of your site, so a run cannot start from one. Each page says why under Page to start from.");
  assert.equal(writeOffered(), null);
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
    earlier: { ok: true, value: EARLIER },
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
  brief.getByText(/^An Ad is a post you don't pay for\./);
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

test("on an earlier post's page, Earlier posts has it chosen, offers no New run, and opens another when chosen", () => {
  pushed.length = 0;
  shown(runScreen());
  assert.equal(picker().value, "run-1");
  assert.equal(picker().closest("section"), null);
  assert.ok(within(picker()).getAllByRole("option").every((option) => option.textContent !== "New run" && option.textContent !== "Choose one to open"));
  fireEvent.change(picker(), { target: { value: "run-2" } });
  assert.deepEqual(pushed, ["/post/run-2"]);
});

test("Pieces has a row per kind with its count, its places and its state", () => {
  shown(runScreen());
  assert.deepEqual(rowTexts(), [
    "The run's briefWritten",
    "ArticleLinkedIn, copied outNot written",
    "2 text postsLinkedIn, FacebookWritten",
    "2 adsLinkedIn, Facebook, Instagram, Meta adsWritten",
    "1 carouselLinkedInWritten",
    "1 video scriptCopied out to recordWritten",
  ]);
  screen.getByText("This run makes 2 text posts, 2 ads, 1 carousel and 1 video script. The 2 ads are also made for Ads (Paid): Meta ads.");
});

test("the open kind pages through its pieces, read-only, and each graphic names its violator", () => {
  shown(runScreen({ piece: "graphic", n: 2 }));
  const pieces = within(column("Pieces"));
  const open = pieces.getByRole("region", { name: "Ad 2 of 2" });
  within(open).getByText("Close your books 2");
  within(open).getByText("Violator");
  within(open).getByText("Ribbon");
  assert.equal(within(open).getByRole("link", { name: "‹ Previous" }).getAttribute("href"), "/post/run-1?piece=graphic&n=1");
  assert.equal(within(open).queryByRole("link", { name: "Next ›" }), null);
  within(open).getByText("Next ›");
  assert.equal(within(open).queryAllByRole("textbox").length, 0);
});

test("What goes out shows every piece on every place it goes at once, whichever piece is open, as drawn", () => {
  const cards = () =>
    within(column("What goes out"))
      .getAllByRole("article")
      .map((card) => card.getAttribute("aria-label"));
  const every = [
    "LinkedIn Page: text post 1",
    "Facebook Page: text post 1",
    "LinkedIn Page: text post 2",
    "Facebook Page: text post 2",
    "LinkedIn Page: ad 1",
    "Facebook Page: ad 1",
    "Instagram: ad 1",
    "Meta ads: ad 1",
    "LinkedIn Page: ad 2",
    "Facebook Page: ad 2",
    "Instagram: ad 2",
    "Meta ads: ad 2",
    "LinkedIn Page: carousel 1",
  ];
  shown(runScreen());
  assert.deepEqual(cards(), every);
  cleanup();
  shown(runScreen({ piece: "carousel", n: 1 }));
  assert.deepEqual(cards(), every);

  const out = within(column("What goes out"));
  within(out.getByRole("article", { name: "LinkedIn Page: ad 1" })).getByText("Links to the page");
  within(out.getByRole("article", { name: "Facebook Page: text post 2" })).getByText("Links to the page");
  within(out.getByRole("article", { name: "Instagram: ad 1" })).getByText("Link in bio");
  within(out.getByRole("article", { name: "Meta ads: ad 2" })).getByText("CTA linked");
  within(out.getByRole("article", { name: "LinkedIn Page: carousel 1" })).getByText("1 of 1");
  out.getByText("Article: not written.");
  out.getByText("The video script is not posted: copy it from the planner to record.");
});

test("What goes out shows every text post on each place it goes, each with its link at the end", () => {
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
  within(out.getByRole("article", { name: "LinkedIn Page: text post 2" })).getByText("Second post.");
  within(out.getByRole("article", { name: "Facebook Page: text post 2" })).getByText("Second post on Facebook.");
  out.getByText("The video script is not posted: copy it from the planner to record.");
});

test("every graphic's file loads lazily, and a card says so when its graphic's draft is missing or doubled", () => {
  shown(runScreen());
  const out = within(column("What goes out"));
  const images = out.getAllByRole("img");
  assert.equal(images.length, 5);
  assert.ok(images.every((image) => image.getAttribute("loading") === "lazy"));
  within(out.getByRole("article", { name: "LinkedIn Page: ad 2" })).getByText(/^Its draft is not among your newest drafts in the planner/);
  cleanup();

  shown(runScreen({ drafts: { ok: true, value: [...DRAFTS, { ...DRAFTS[0], id: "g1-li-again" }] } }));
  within(within(column("What goes out")).getByRole("article", { name: "LinkedIn Page: ad 1" })).getByText(
    "More than one draft holds these same words, so which file is this ad's cannot be told.",
  );
});

test("without a published page each piece says it has no link", () => {
  const noLink = { ...RUN.contentBrief as object, link: null };
  shown(
    runScreen({ pages: { ok: true, value: [] }, piece: "text_post" }, { contentBrief: noLink, pieces: { ...(RUN.pieces as object), linkPageId: null } }),
  );
  const out = within(column("What goes out"));
  // Two text posts on LinkedIn and Facebook, and two graphics on LinkedIn and Facebook: Instagram's link is the bio's.
  assert.equal(out.getAllByText("No link: this project has no published page.").length, 8);
  assert.equal(within(out.getByRole("article", { name: "LinkedIn Page: text post 1" })).getByText("No link").className.includes("text-soft"), true);
  within(column("Project")).getByText("No link: this project has no published page.");
});

test("each graphic is shown from its draft's file on every place, and each ad at its sizes with its words and its CTA", () => {
  shown(runScreen({ piece: "graphic" }));
  const out = within(column("What goes out"));
  const linkedIn = within(out.getByRole("article", { name: "LinkedIn Page: ad 1" }));
  assert.equal(linkedIn.getByRole("img").getAttribute("src"), "/api/drafts/g1-li/graphic.jpg?file=media-g1-li");
  linkedIn.getByRole("link", { name: LINK });
  within(out.getByRole("article", { name: "Instagram: ad 1" })).getByText("Instagram links no caption: its link is the one in your bio.");

  const meta = within(out.getByRole("article", { name: "Meta ads: ad 1" }));
  assert.deepEqual(
    meta.getAllByRole("img").map((img) => img.getAttribute("src")),
    ["/api/drafts/g1-meta-sq/graphic.jpg?file=media-g1-meta-sq", "/api/drafts/g1-meta-tall/graphic.jpg?file=media-g1-meta-tall"],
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
  assert.equal(screen.getByRole("link", { name: "Copy the article, the Ads (Paid) and the script" }).getAttribute("href"), "/planner?view=list&copy=run-1");
  screen.getByRole("link", { name: "Book a free books review" });
  cleanup();

  shown(runScreen({ article: null }, { ragPageId: "page-1" }));
  screen.getByRole("link", { name: "Copy the Ads (Paid) and the script" });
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
