import assert from "node:assert/strict";
import { test } from "node:test";
import type { Cta, ProjectBriefView, RagPage } from "@/lib/geekapi/runs/types";
import { NO_LINK, readiness, type NewRunFacts, type PieceChoice } from "@/lib/new-run";

const finished: ProjectBriefView = {
  id: "project-1",
  name: "Juniper Ledger",
  siteUrl: null,
  partnerUrls: [],
  competitorUrls: [],
  readable: true,
  fields: [],
  eeat: [],
  failures: [],
  unfinished: [],
  refusal: null,
};
const page: RagPage = {
  id: "page-1",
  type: "pillar",
  name: "Month-end close",
  writtenAt: "2026-11-20T00:00:00Z",
  address: "https://juniperledger.example/month-end-close",
  noAddress: null,
};
const NO_ADDRESS =
  'The crawl of your site holds no one page that is "Close your books", so the short pieces would have nothing to link to. Crawl the site again once the page is published, then start the run.';
const unlinked: RagPage = { ...page, id: "page-2", name: "Close your books", address: null, noAddress: NO_ADDRESS };
const cta = (id: string, isActive: boolean): Cta => ({
  id,
  workspaceId: "ws-1",
  label: "Book a free books review",
  purpose: "Review",
  targetUrl: "https://juniperledger.example/books-review",
  isActive,
  createdAt: "2026-11-01T00:00:00Z",
  updatedAt: "2026-11-01T00:00:00Z",
});

const facts = (change: Partial<NewRunFacts> = {}): NewRunFacts => ({
  projectId: "project-1",
  brief: { ok: true, value: finished },
  pages: { ok: true, value: [page] },
  videos: 1,
  ctas: { ok: true, value: [cta("cta-1", true)] },
  ragOwner: false,
  ...change,
});
const noProject = { projectId: null, brief: null, pages: null };

/** One text post to LinkedIn, linked to the project's page: a choice GeekAPI takes. */
const choice = (change: Partial<PieceChoice> = {}): PieceChoice => ({ counts: { text_post: "1" }, places: ["linkedin"], linkPage: "page-1", ctaId: "", ...change });

test("a project run is offered once a project is chosen and its brief is finished", () => {
  assert.equal(readiness("brief", facts(noProject), choice()), "Choose a project to run.");
  assert.equal(readiness("brief", facts(), choice()), null);
  assert.equal(readiness("page", facts(), choice()), null);
});

test("an unfinished brief is said before the form is filled, in GeekAPI's own words, and Write the pieces is not offered", () => {
  const refusal = "Finish this project's brief in Content Creator: Buying stage, Tone of voice.";
  assert.equal(readiness("brief", facts({ brief: { ok: true, value: { ...finished, unfinished: ["Buying stage", "Tone of voice"], refusal } } }), choice()), refusal);
  assert.equal(
    readiness("page", facts({ brief: { ok: true, value: { ...finished, readable: false, refusal: "This project's brief cannot be read." } } }), choice()),
    "This project's brief cannot be read.",
  );
});

test("a brief or pages that could not be read never let a run start", () => {
  const failed = { ok: false as const, error: { message: "GeekAPI is down", status: 503, code: null } };
  assert.equal(readiness("brief", facts({ brief: failed, pages: null }), choice()), "The project's brief could not be read, so the run cannot start.");
  assert.equal(
    readiness("brief", facts({ pages: failed }), choice()),
    "The project's pages could not be read, so the page the short pieces link to cannot be chosen.",
  );
});

test("a run from a page needs the project to have a published page", () => {
  assert.equal(readiness("page", facts({ pages: { ok: true, value: [] } }), choice()), "This project has no published long-form page yet. Start from the brief instead.");
  assert.equal(readiness("brief", facts({ pages: { ok: true, value: [] } }), choice({ linkPage: "" })), null);
});

test("text needs nothing more, and a video needs one on the media server", () => {
  assert.equal(readiness("text", facts(noProject), choice()), null);
  assert.equal(readiness("video", facts({ ...noProject, videos: 0 }), choice()), "There is no video on the media server to start from.");
  assert.equal(readiness("video", facts({ ...noProject, videos: 2 }), choice()), null);
});

test("GeekAPI's refusals of what a run makes are said before Write the pieces, in the order it checks them", () => {
  const refused = (change: Partial<PieceChoice>, start: "brief" | "text" | "video" = "brief", factChange: Partial<NewRunFacts> = {}) =>
    readiness(start, facts(factChange), choice(change));

  assert.equal(refused({ counts: {} }), "Tick at least one short piece to make: Text post, Graphic, Carousel or Video script.");
  assert.equal(refused({ counts: {} }, "video"), "Tick at least one short piece to make: Text post, Graphic, Carousel, Video script or Short video.");
  assert.equal(refused({ counts: { text_post: "11" } }), "Text post: make 1 to 10.");
  assert.equal(refused({ counts: { text_post: "0" } }), "Text post: make 1 to 10.");
  assert.equal(refused({ counts: { carousel: "two" } }), "Carousel: make 1 to 10.");
  assert.equal(refused({ counts: { short_video: "3" }, places: ["youtube"] }), "A Short video is cut from a video, and this run has none. Start from A video to make Short videos.");
  assert.equal(refused({ counts: { short_video: "6" }, places: ["youtube"] }, "video"), "Short video: a video is cut into 3 to 5 Shorts.");
  assert.equal(refused({ counts: { carousel: "1" }, places: [] }), "Carousel is ticked, but no place that takes it is. Tick LinkedIn Page under Where it goes.");
  assert.equal(
    refused({ counts: { text_post: "1" }, places: ["instagram"] }),
    "Text post is ticked, but no place that takes it is. Tick LinkedIn Page or Facebook Page under Where it goes.",
  );
  assert.equal(refused({ counts: { text_post: "1" }, places: ["linkedin", "youtube"] }), "YouTube is ticked, but nothing ticked goes there: it takes Short videos.");
  assert.equal(refused({ counts: { video_script: "1" }, places: [] }), null);
});

test("graphics need a project outside the RAG owner's workspace", () => {
  const graphics = { counts: { graphic: "2" }, places: ["linkedin" as const] };
  assert.equal(
    readiness("text", facts(noProject), choice(graphics)),
    "A graphic carries its project's mark, and a run from text has no project. Start from the brief or a page to make graphics.",
  );
  assert.equal(readiness("text", facts({ ...noProject, ragOwner: true }), choice(graphics)), null);
  assert.equal(readiness("brief", facts(), choice(graphics)), null);
});

test("a run from the brief asks which page the short pieces link to, or None, when the project has one", () => {
  assert.equal(readiness("brief", facts(), choice({ linkPage: "" })), "Choose the page the short pieces link to, or None.");
  assert.equal(readiness("brief", facts(), choice({ linkPage: NO_LINK })), null);
  assert.equal(readiness("brief", facts(), choice({ linkPage: "page-gone" })), "Choose the page the short pieces link to, or None.");
});

test("a page with no address in the crawl cannot be linked to or started from, as GeekAPI would refuse it", () => {
  const both = facts({ pages: { ok: true, value: [page, unlinked] } });
  assert.equal(readiness("brief", both, choice({ linkPage: "page-2" })), "Choose the page the short pieces link to, or None.");
  assert.equal(readiness("brief", both, choice({ linkPage: "page-1" })), null);
  assert.equal(readiness("page", both, choice()), null);
  assert.equal(
    readiness("page", facts({ pages: { ok: true, value: [unlinked] } }), choice()),
    "No page of this project has an address in the crawl of your site, so a run cannot start from one. Each page says why under Page to start from.",
  );
  assert.equal(readiness("brief", facts({ pages: { ok: true, value: [unlinked] } }), choice({ linkPage: NO_LINK })), null);
});

test("graphics sent to an ad place need an active CTA for the ads", () => {
  const ads = { counts: { graphic: "1" }, places: ["meta_ads" as const] };
  assert.equal(readiness("brief", facts(), choice(ads)), "Choose the CTA for the ads.");
  assert.equal(readiness("brief", facts(), choice({ ...ads, ctaId: "cta-1" })), null);
  assert.equal(
    readiness("brief", facts({ ctas: { ok: true, value: [cta("cta-1", false)] } }), choice({ ...ads, ctaId: "cta-1" })),
    "Graphics go to Meta ads or Google ads, and an ad points to a CTA, but you have no active CTA. Add one in the CTA library.",
  );
  assert.equal(
    readiness("brief", facts({ ctas: { ok: false, error: { message: "GeekAPI is down", status: 503, code: null } } }), choice(ads)),
    "Your CTAs could not be read, so the ads have no CTA to point to: GeekAPI is down",
  );
});
