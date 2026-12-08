import type { Outcome } from "@/lib/api-error";
import type { Cta, ProjectBriefView, RagPage, SitePageList } from "@/lib/geekapi/runs/types";
import { KINDS, MAX_COUNT, MAX_SHORTS, MIN_COUNT, MIN_SHORTS, TAKING, isAdPlace, kindPlural, listed, type Kind, type Place } from "@/lib/run-pieces";
import { kindWords, placeWords } from "@/lib/words";

/**
 * What a new run starts from: a project's brief, one of its published Content Creator pages, a page of the site from its newest crawl
 * (Step 2c), pasted text, or a video on the media server.
 */
export type Start = "brief" | "page" | "site" | "text" | "video";

export const START_WORDS: Record<Start, string> = { brief: "The brief", page: "A page", site: "A page of your site", text: "Text", video: "A video" };

export const START_HELP: Record<Start, string> = {
  brief: "Written from the project's brief and its research alone. No existing page is needed.",
  page: "Written from one of the project's published long-form pages. The page is the long-form piece, and the short pieces link to it.",
  site: "Written from any page of your site, as its newest crawl read it. The page is the long-form piece, and the short pieces link to it.",
  text: "Written from the text you paste. Every quote and figure in the pieces must come from it.",
  video: "Written from what is said in the video, which is transcribed first. Its Shorts are cut from it.",
};

/** The source type GeekAPI is asked for, and whether the run starts from a page, for each choice. */
export const SOURCE: Record<Start, [string, boolean]> = {
  brief: ["rag_project", false],
  page: ["rag_project", true],
  site: ["rag_project", true],
  text: ["text", false],
  video: ["video", false],
};

/** The kinds a start offers: a Short video is cut from a video, so only a run from a video offers it. */
export const offeredKinds = (start: Start): Kind[] => KINDS.filter((kind) => kind !== "short_video" || start === "video");

/** "None" under "Short pieces link to": the run's short pieces carry no link. */
export const NO_LINK = "none";

/**
 * Whether a page can be written from or linked to: the crawl of the site holds its address. GeekAPI refuses a start from a page with
 * none, or one whose short pieces link to it, with the reason the page carries.
 */
export const hasAddress = (page: RagPage): boolean => page.address !== null;

/** What the person has ticked: each kind with its count as typed, the places, the page the short pieces link to, and the ads' CTA. */
export interface PieceChoice {
  counts: Partial<Record<Kind, string>>;
  places: Place[];
  /** A page's id, NO_LINK, or "" while nothing is chosen. Asked only of a run from the brief whose project has a published page. */
  linkPage: string;
  /** The ads' CTA, or "" while none is chosen. */
  ctaId: string;
}

export interface NewRunFacts {
  projectId: string | null;
  brief: Outcome<ProjectBriefView> | null;
  pages: Outcome<RagPage[]> | null;
  /** The pages of the project's site from its newest crawl, for a run from one (Step 2c); null when not read. */
  sitePages?: Outcome<SitePageList> | null;
  /** How many videos the media server holds to start from, or null when it could not be read. */
  videos: number | null;
  ctas: Outcome<Cta[]>;
}

/** A count as typed, read as a whole number, or null when it is not one. */
export function wholeNumber(typed: string | undefined): number | null {
  const text = (typed ?? "").trim();
  return /^\d{1,3}$/.test(text) ? Number(text) : null;
}

/**
 * Whether the run may be started, and if not, what stands in the way, said where Write the pieces would be. Each of GeekAPI's
 * refusals that can be seen from here is said before the form is sent (the project's brief, the page, the video, and every rule of
 * what a run makes and where it goes); GeekAPI refuses the run all the same.
 */
export function readiness(start: Start, facts: NewRunFacts, choice: PieceChoice): string | null {
  return sourceReadiness(start, facts) ?? piecesRefusal(start, facts, choice);
}

function sourceReadiness(start: Start, facts: NewRunFacts): string | null {
  if (start === "site") {
    if (!facts.projectId) return "Choose a project to run.";
    if (!facts.brief) return "The project's brief has not been read.";
    if (!facts.brief.ok) return "The project's brief could not be read, so the run cannot start.";
    if (facts.brief.value.refusal) return facts.brief.value.refusal;
    if (!facts.sitePages || !facts.sitePages.ok) return "Your site's pages could not be read, so a run cannot start from one.";
    if (facts.sitePages.value.pages.length === 0) return "The newest crawl of your site holds no page to start from.";
    return null;
  }
  if (start === "brief" || start === "page") {
    if (!facts.projectId) return "Choose a project to run.";
    if (!facts.brief) return "The project's brief has not been read.";
    if (!facts.brief.ok) return "The project's brief could not be read, so the run cannot start.";
    if (facts.brief.value.refusal) return facts.brief.value.refusal;
    if (!facts.pages || !facts.pages.ok) {
      return start === "page"
        ? "The project's pages could not be read, so a run cannot start from one."
        : "The project's pages could not be read, so the page the short pieces link to cannot be chosen.";
    }
    if (start === "page" && facts.pages.value.length === 0) return "This project has no published long-form page yet. Start from the brief instead.";
    if (start === "page" && !facts.pages.value.some(hasAddress)) {
      return "No page of this project has an address in the crawl of your site, so a run cannot start from one. Each page says why under Page to start from.";
    }
    return null;
  }
  if (start === "video" && facts.videos === null) return "Your uploads could not be read, so a video cannot be chosen.";
  if (start === "video" && facts.videos === 0) return "There is no video on the media server to start from.";
  return null;
}

/**
 * GeekAPI's rules for what a run makes and where it goes (RunPieces.Check and the starter), in the order it checks them, each said in
 * the screen's words.
 */
export function piecesRefusal(start: Start, facts: NewRunFacts, choice: PieceChoice): string | null {
  const ticked = KINDS.filter((kind) => choice.counts[kind] !== undefined);
  if (ticked.length === 0) {
    return `Tick at least one short piece to make: ${listed(offeredKinds(start).map((kind) => kindWords(kind)), "or")}.`;
  }

  for (const kind of ticked) {
    const count = wholeNumber(choice.counts[kind]);
    if (kind === "short_video") {
      if (start !== "video") return "A Short video is cut from a video, and this run has none. Start from A video to make Short videos.";
      if (count === null || count < MIN_SHORTS || count > MAX_SHORTS) return `Short video: a video is cut into ${MIN_SHORTS} to ${MAX_SHORTS} Shorts.`;
    } else if (count === null || count < MIN_COUNT || count > MAX_COUNT) {
      return `${kindWords(kind)}: make ${MIN_COUNT} to ${MAX_COUNT}.`;
    }
  }

  for (const kind of ticked) {
    const takers = TAKING[kind];
    if (takers.length > 0 && !takers.some((place) => choice.places.includes(place))) {
      return `${kindWords(kind)} is ticked, but no place that takes it is. Tick ${listed(takers.map((place) => placeWords(place)), "or")} under Where it goes.`;
    }
  }
  for (const place of choice.places) {
    if (!ticked.some((kind) => TAKING[kind].includes(place))) {
      const takes = KINDS.filter((kind) => TAKING[kind].includes(place)).map(kindPlural);
      return `${placeWords(place)} is ticked, but nothing ticked goes there: it takes ${listed(takes)}.`;
    }
  }

  if (start === "brief" && facts.pages?.ok && facts.pages.value.length > 0) {
    // Only a page with an address can be linked to: GeekAPI refuses a start whose page the crawl holds no one page for.
    const linkable = facts.pages.value.filter(hasAddress).map((page) => page.id);
    if (choice.linkPage !== NO_LINK && !linkable.includes(choice.linkPage)) return "Choose the page the short pieces link to, or None.";
  }

  if (ticked.includes("graphic") && choice.places.some(isAdPlace)) {
    if (!facts.ctas.ok) return `Your CTAs could not be read, so Ads (Paid) have no CTA to point to: ${facts.ctas.error.message}`;
    const active = facts.ctas.value.filter((cta) => cta.isActive);
    if (active.length === 0) {
      return "Ads (Paid) point to a CTA, but you have no active CTA. Add one in the CTA library.";
    }
    if (!active.some((cta) => cta.id === choice.ctaId)) return "Choose the CTA for Ads (Paid).";
  }
  return null;
}
