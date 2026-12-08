import { z } from "zod";
import { readStored, type Read } from "@/lib/geekapi/runs/outputs";
import type { AgentRun } from "@/lib/geekapi/runs/types";
import { placeWords, platformWords, sourceTypeWords } from "@/lib/words";

/**
 * What a run makes and where it goes (plans/screens.md, Stage 2), as GeekAPI decides it (AgentRunVocabulary.cs, RunPieces.cs): each
 * short kind with its count, the places it goes, and the article the run writes of its own until the long-form workflow replaces it.
 * A run started before a run was asked (its `pieces` null) made what its source fixed, and reads that way here as it does in GeekAPI.
 * GeekAPI checks every rule again when a run starts; these are here so the screens say the same thing first.
 */

/** The short kinds, in the order the screens list them. There is no Ad kind and no Image kind: an ad is a graphic sent to an ad place. */
export const KINDS = ["text_post", "graphic", "carousel", "video_script", "short_video"] as const;
export type Kind = (typeof KINDS)[number];

/** The places, in the order Where it goes lists them. Email comes with Stage 5. */
export const PLACES = ["linkedin", "facebook", "instagram", "youtube", "meta_ads", "google_ads"] as const;
export type Place = (typeof PLACES)[number];

/**
 * Ads (Paid): Meta ads and Google ads, where an Ad is also drawn at that system's sizes with its ad words, to copy into Meta Ads
 * Manager or Google Ads. Never posted. Jeff's Ads are posts he does not pay for (7 Dec 2026), so paid ones are named apart.
 */
export const AD_PLACES = ["meta_ads", "google_ads"] as const satisfies readonly Place[];
/** The places a graphic is a social post on, with its caption. */
export const SOCIAL_GRAPHIC_PLACES = ["linkedin", "facebook", "instagram"] as const satisfies readonly Place[];

export const isAdPlace = (place: string): boolean => (AD_PLACES as readonly string[]).includes(place);

/**
 * The places that take each kind (AgentRunPlaces.Taking): a text post on LinkedIn and Facebook; a graphic on LinkedIn, Facebook,
 * Instagram, Meta ads and Google ads; a carousel on LinkedIn only, as a PDF; a Short video on Facebook, Instagram and YouTube; a video
 * script nowhere, since it is copied out to record.
 */
export const TAKING: Record<Kind, readonly Place[]> = {
  text_post: ["linkedin", "facebook"],
  graphic: ["linkedin", "facebook", "instagram", "meta_ads", "google_ads"],
  carousel: ["linkedin"],
  video_script: [],
  short_video: ["facebook", "instagram", "youtube"],
};

/** A count's bounds: each writer hands in its whole count in one reply, so 10 is the most of one kind a run makes. */
export const MIN_COUNT = 1;
export const MAX_COUNT = 10;
/** A video is cut into 3 to 5 Shorts. */
export const MIN_SHORTS = 3;
export const MAX_SHORTS = 5;

/** The sizes each ad place's graphic is drawn at (SocialGraphicSize.For). A social place takes the one square. */
export const GRAPHIC_SIZES: Record<Place, readonly { width: number; height: number }[]> = {
  linkedin: [{ width: 1080, height: 1080 }],
  facebook: [{ width: 1080, height: 1080 }],
  instagram: [{ width: 1080, height: 1080 }],
  youtube: [],
  meta_ads: [
    { width: 1080, height: 1080 },
    { width: 1080, height: 1920 },
  ],
  google_ads: [
    { width: 1200, height: 628 },
    { width: 1200, height: 1200 },
  ],
};

/** Each kind's name counted, one and many, as a Pieces row and a sentence say it. */
const COUNTED: Record<Kind, [string, string]> = {
  text_post: ["text post", "text posts"],
  graphic: ["ad", "ads"],
  carousel: ["carousel", "carousels"],
  video_script: ["video script", "video scripts"],
  short_video: ["Short video", "Short videos"],
};

export const kindCounted = (kind: Kind, count: number): string => `${count} ${COUNTED[kind][count === 1 ? 0 : 1]}`;
export const kindPlural = (kind: Kind): string => COUNTED[kind][1];

/** What each kind is, in the line under its name on Content type. */
export const KIND_HELP: Record<Kind, string> = {
  text_post: "words and a link",
  graphic: "your words, a shape and a picture made by the Image Generator, on your brand's design: a post on LinkedIn, Facebook or Instagram",
  carousel: "slides, made into a PDF",
  video_script: "a script to film yourself",
  short_video: "clips cut from a video you upload; only when starting from a video",
};

/** Where each place sends a piece, in a word, for a Pieces row. */
export const placesWords = (places: readonly string[]): string => places.map((place) => platformWords(place)).join(", ");

export interface RunPieces {
  /** Each kind the run makes, with its count. A run fixed by its source makes 3 to 5 Shorts, held here as 3. */
  counts: Partial<Record<Kind, number>>;
  places: Place[];
  /** The published page the short pieces link to, picked when the run did not start from one. */
  linkPageId: string | null;
  /** The CTA the ads point to. */
  ctaId: string | null;
  /** A run started before a run was asked what to make: it made what its source fixed, and its Shorts agent chose 3 to 5 Shorts. */
  fixedBySource: boolean;
}

const piecesSchema = z.object({
  counts: z.partialRecord(z.enum(KINDS), z.number().int()),
  places: z.array(z.enum(PLACES)),
  linkPageId: z.string().nullable(),
  ctaId: z.string().nullable(),
});

/** What a run started before the choice existed made (RunPieces.Fixed): one LinkedIn post, one carousel, and a script or a video's Shorts. */
export function fixedPieces(sourceType: string): RunPieces {
  const video = sourceType === "video";
  return {
    counts: video ? { text_post: 1, carousel: 1, short_video: MIN_SHORTS } : { text_post: 1, carousel: 1, video_script: 1 },
    places: video ? ["linkedin", "youtube"] : ["linkedin"],
    linkPageId: null,
    ctaId: null,
    fixedBySource: true,
  };
}

/** What the run was asked to make and where it goes, or why that cannot be read. */
export function runPiecesOf(run: Pick<AgentRun, "pieces" | "sourceType">): Read<RunPieces> {
  if (run.sourceType !== "rag_project" && run.sourceType !== "text" && run.sourceType !== "video") {
    return { ok: false, error: `This app does not know what a run from "${run.sourceType}" makes.` };
  }
  if (run.pieces === null) return { ok: true, value: fixedPieces(run.sourceType) };
  const read = readStored(piecesSchema, run.pieces, "What the run was asked to make");
  if (!read.ok) return read;
  if (!read.value) return { ok: true, value: fixedPieces(run.sourceType) };
  return { ok: true, value: { ...read.value, fixedBySource: false } };
}

/** The kinds a run makes, in the screens' order. */
export const kindsOf = (pieces: RunPieces): Kind[] => KINDS.filter((kind) => (pieces.counts[kind] ?? 0) > 0);

/** The ticked places that take `kind`, in Where it goes' order. */
export const placesOf = (pieces: RunPieces, kind: Kind): Place[] => TAKING[kind].filter((place) => pieces.places.includes(place));

/** Whether the run's graphics go to Meta ads or Google ads, so each one is also an ad. */
export const makesAds = (pieces: RunPieces): boolean => kindsOf(pieces).includes("graphic") && pieces.places.some(isAdPlace);

/** Whether a run writes an article of its own: every run but one that starts from a published page, which is its long-form piece. */
export const writesArticle = (run: Pick<AgentRun, "sourceType" | "ragPageId">): boolean => !(run.sourceType === "rag_project" && run.ragPageId !== null);

/** How the run started, in the words New run offers. */
export function startWords(run: Pick<AgentRun, "sourceType" | "ragPageId"> & Partial<Pick<AgentRun, "sourceTitle">>): string {
  // A run from a page of the site (Step 2c) keeps the page's title as its own; a run from the brief has none.
  if (run.sourceType === "rag_project") return run.ragPageId !== null ? "A page" : run.sourceTitle ? "A page of your site" : "The brief";
  if (run.sourceType === "text") return "Text";
  if (run.sourceType === "video") return "A video";
  return sourceTypeWords(run.sourceType);
}

/** Words joined as a sentence lists them: "a, b and c", or "a, b or c". */
export function listed(words: string[], last = "and"): string {
  return words.length < 2 ? words.join("") : `${words.slice(0, -1).join(", ")} ${last} ${words[words.length - 1]}`;
}

/** How many of a kind the run makes, in words: a run fixed by its source cut 3 to 5 Shorts, as many as are written once they are. */
export function countWords(pieces: RunPieces, kind: Kind, written: number | null): string {
  if (kind === "short_video" && pieces.fixedBySource) {
    return written !== null ? kindCounted(kind, written) : `${MIN_SHORTS} to ${MAX_SHORTS} ${kindPlural(kind)}`;
  }
  return kindCounted(kind, pieces.counts[kind] ?? 0);
}

/**
 * The sentence the footer of a run says: what it makes, and that its ads also go to the paid ad places. A video script is copied out and a
 * Short video goes out as a clip, each counted as what it is.
 */
export function summarySentence(pieces: RunPieces): string {
  const kinds = kindsOf(pieces);
  if (kinds.length === 0) return "This run makes no short piece.";
  const made = listed(kinds.map((kind) => countWords(pieces, kind, null)));
  const ads = AD_PLACES.filter((place) => pieces.places.includes(place)).map((place) => placeWords(place));
  const graphics = pieces.counts.graphic ?? 0;
  const also = makesAds(pieces) ? ` ${graphics === 1 ? "The ad is also made" : `The ${graphics} ads are also made`} for Ads (Paid): ${listed(ads)}.` : "";
  return `This run makes ${made}.${also}`;
}

/** The sentence a run screen opens its Pieces column with: what this run makes, from what, and that it is checked. */
export function makesSentence(run: Pick<AgentRun, "sourceType" | "ragPageId">, pieces: RunPieces): string {
  const made = [
    ...(writesArticle(run) ? ["an article"] : []),
    ...kindsOf(pieces).map((kind) => countWords(pieces, kind, null)),
  ];
  const from =
    run.sourceType === "video"
      ? "from what is said in the video"
      : run.sourceType === "text"
        ? "from the text you pasted"
        : run.ragPageId !== null
          ? "from the page, which is the long-form piece"
          : "from the brief and the project's research";
  return `The run writes ${listed(made)} ${from}, fits each piece to every place it goes, and checks every quote and figure before they reach your planner.`;
}

export type PieceState = "waiting" | "writing" | "written" | "not_written" | "unknown";

/**
 * A piece's state from the run's status and whether the piece is stored yet. A finished run without the piece did not write it, which
 * is said, never left blank. A status this app does not know is said as unknown.
 */
export function pieceState(runStatus: string, written: boolean): PieceState {
  if (written) return "written";
  switch (runStatus) {
    case "queued":
    case "waiting_for_vps":
      return "waiting";
    case "in_progress":
      return "writing";
    case "completed":
    case "failed":
      return "not_written";
    default:
      return "unknown";
  }
}

export const PIECE_STATE_WORDS: Record<PieceState, string> = {
  waiting: "Waiting",
  writing: "Being written",
  written: "Written",
  not_written: "Not written",
  unknown: "Run status unknown",
};

/**
 * Where a run's text posts and social graphics link, once its brief is written: the address, or the sentence that says why there is
 * none. `link` is the brief's (undefined on a run stored before pieces carried one); `projectPages` is how many published pages the
 * project has now, or null when they could not be read. A page the run starts from or links to always has an address (GeekAPI refuses
 * the start otherwise), so a missing one is a fault and is said as one.
 */
export type LinkState = { kind: "link"; address: string } | { kind: "none"; reason: string } | { kind: "fault"; reason: string };

export function linkState(
  run: Pick<AgentRun, "sourceType" | "ragPageId">,
  pieces: RunPieces,
  link: string | null | undefined,
  projectPages: number | null,
): LinkState {
  if (typeof link === "string") return { kind: "link", address: link };
  if (pieces.fixedBySource || link === undefined) {
    return { kind: "none", reason: "No link: this run was made before pieces carried their link." };
  }
  if (run.sourceType === "text") return { kind: "none", reason: "No link: a run from text has no published page to link to." };
  if (run.sourceType === "video") return { kind: "none", reason: "No link: a run from a video has no published page to link to." };
  if (run.ragPageId !== null) {
    return { kind: "fault", reason: "The run started from a published page, but no address for it was kept with the run's brief." };
  }
  if (pieces.linkPageId !== null) {
    return { kind: "fault", reason: "A published page was picked for the short pieces, but no address for it was kept with the run's brief." };
  }
  if (projectPages === 0) return { kind: "none", reason: "No link: this project has no published page." };
  return { kind: "none", reason: "No link: no published page was picked for the short pieces to link to." };
}
