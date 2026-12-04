/**
 * What a run makes, which today is fixed by what it starts from (GeekAPI's RepurposeWorkflowProcessor.DraftsOf): an article unless the
 * run starts from a published page, which is then the long-form piece; a LinkedIn post and a carousel always; and a video script to
 * record, or a video run's Shorts cut from its video. Each lands in the planner as a draft for the place named here. The screens say
 * this plainly rather than offer a choice the run does not have.
 */

export type PieceKey = "article" | "post" | "carousel" | "script" | "shorts";

export interface PlannedPiece {
  key: PieceKey;
  /** The piece in words, as its row on the run screen names it. */
  name: string;
  /** Where its draft goes, and how it leaves. */
  place: string;
}

const PIECES: Record<PieceKey, PlannedPiece> = {
  article: { key: "article", name: "Article", place: "LinkedIn, copied out: LinkedIn has no API for writing an article" },
  post: { key: "post", name: "LinkedIn post", place: "LinkedIn" },
  carousel: { key: "carousel", name: "LinkedIn carousel", place: "LinkedIn, as a PDF" },
  script: { key: "script", name: "Video script", place: "YouTube, copied out to record" },
  shorts: { key: "shorts", name: "Shorts", place: "YouTube, one clip each" },
};

/** The run's pieces in the order its screen lists them, or null for a source this app does not know. */
export function piecesFor(sourceType: string, startsFromPage: boolean): PlannedPiece[] | null {
  if (sourceType !== "rag_project" && sourceType !== "text" && sourceType !== "video") return null;
  const writesArticle = !(sourceType === "rag_project" && startsFromPage);
  return [
    ...(writesArticle ? [PIECES.article] : []),
    PIECES.post,
    PIECES.carousel,
    sourceType === "video" ? PIECES.shorts : PIECES.script,
  ];
}

const ARTICLE_WORDS: Record<PieceKey, string> = {
  article: "an article",
  post: "a LinkedIn post",
  carousel: "a LinkedIn carousel",
  script: "a video script to record",
  shorts: "Shorts",
};

function listed(words: string[]): string {
  return words.length < 2 ? words.join("") : `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}`;
}

/** The sentence a run screen opens its Pieces column with: what this run makes, and from what. */
export function makesSentence(sourceType: string, startsFromPage: boolean): string {
  const pieces = piecesFor(sourceType, startsFromPage);
  if (!pieces) return `This app does not know what a run from "${sourceType}" makes.`;
  const made = listed(pieces.map((piece) => ARTICLE_WORDS[piece.key]));
  const from =
    sourceType === "video"
      ? "from what is said in the video, cuts each Short from it"
      : sourceType === "text"
        ? "from the text you paste"
        : startsFromPage
          ? "from the page, which is the long-form piece the short pieces link to"
          : "from the brief and the project's research";
  return `The run writes ${made} ${from}, and checks every quote and figure before they reach your planner.`;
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
