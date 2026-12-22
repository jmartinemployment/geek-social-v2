import type { BadgeTone } from "@/components/ui";
import type { Read, StoredBrief, StoredGraphic, WrittenPieces } from "@/lib/geekapi/runs/outputs";
import type {
  AgentRun,
  AgentRunDraft,
  AgentRunStep,
  ArticleView,
  Cta,
  MediaView,
  ProjectBriefView,
  RagPage,
  RagProject,
  SitePageList,
} from "@/lib/geekapi/runs/types";
import type { Outcome } from "@/lib/api-error";
import type { EarlierRun } from "@/lib/earlier-runs";
import type { RunOutputs } from "@/components/run/RunOutputs";
import {
  countWords,
  isAdPlace,
  kindsOf,
  linkState,
  listed,
  makesAds,
  pieceState,
  placesOf,
  placesWords,
  writesArticle,
  type Kind,
  type LinkState,
  type PieceState,
  type Place,
  type RunPieces,
} from "@/lib/run-pieces";
import { kindWords, platformWords } from "@/lib/words";

export interface NewRunScreen {
  mode: "new";
  /** The workspace's runs, newest first, for "Earlier posts". */
  earlier: Outcome<EarlierRun[]>;
  ragAccess: boolean;
  /** Whether the workspace is the demo account's, which may start project runs but is not the RAG owner. */
  demo: boolean;
  projects: Outcome<RagProject[]> | null;
  projectId: string | null;
  brief: Outcome<ProjectBriefView> | null;
  pages: Outcome<RagPage[]> | null;
  /** The pages of the project's site from its newest crawl, for "A page of your site" (Step 2c). */
  sitePages?: Outcome<SitePageList> | null;
  media: Outcome<MediaView>;
  ctas: Outcome<Cta[]>;
}

export interface RunStateScreen {
  mode: "run";
  /** The workspace's runs, newest first, this one among them, for "Earlier posts". */
  earlier: Outcome<EarlierRun[]>;
  run: AgentRun;
  /** The project and its brief; null for a run that did not start from a project. */
  project: Outcome<ProjectBriefView> | null;
  /** The project's published pages, for a project run: the page it starts from or links to. */
  pages: Outcome<RagPage[]> | null;
  /** The article as GeekAPI renders it; null for a run that writes none. */
  article: Outcome<ArticleView> | null;
  steps: Outcome<AgentRunStep[]>;
  /** The workspace's drafts, read once a run with graphics is complete, for the files its graphics were drawn into. */
  drafts: Outcome<AgentRunDraft[]> | null;
  /** The CTA library, read when the run names a CTA for its ads. */
  ctas: Outcome<Cta[]> | null;
  /** The row picked with ?piece=, and the piece of it with &n= (from 1). */
  piece: string | null;
  n: number | null;
}

export const COLUMN = {
  project: "lg:w-[280px] lg:shrink-0",
  brief: "lg:w-[400px] lg:shrink-0",
  pieces: "lg:min-w-0 lg:flex-1",
  out: "lg:w-[400px] lg:shrink-0",
} as const;

export const subLabel = "text-xs font-semibold tracking-[.02em] text-soft";

export interface RunView {
  props: RunStateScreen;
  run: AgentRun;
  outputs: RunOutputs;
  pieces: Read<RunPieces>;
  written: WrittenPieces;
  brief: StoredBrief | null;
  article: Read<ArticleView | null>;
  /** How many published pages the project has now, or null when not known. */
  projectPages: number | null;
}

export type RowKey = "brief" | "article" | Kind;
export type RowState = PieceState | "unreadable";

export interface Row {
  key: RowKey;
  name: string;
  places: string | null;
  state: RowState;
  /** Why it could not be read, when it could not. */
  error: string | null;
}

export const STATE_TONE: Record<RowState, BadgeTone> = {
  waiting: "neutral",
  writing: "busy",
  written: "good",
  not_written: "bad",
  unknown: "warn",
  unreadable: "bad",
};

/** The pieces of one kind the run has written, or null while it has none. */
export function listOf(written: WrittenPieces, kind: Kind): readonly unknown[] | null {
  switch (kind) {
    case "text_post":
      return written.textPosts;
    case "graphic":
      return written.graphics;
    case "carousel":
      return written.carousels;
    case "video_script":
      return written.scripts;
    case "short_video":
      return written.shorts;
  }
}

/** Each row of the Pieces column: the run's own brief, its article when it writes one, then each kind with its count and places. */
export function rowsOf(view: RunView): Row[] {
  const { run, outputs, pieces, written, article } = view;
  const row = (key: RowKey, name: string, places: string | null, read: Read<unknown>, done: boolean): Row =>
    read.ok ? { key, name, places, state: pieceState(run.status, done), error: null } : { key, name, places, state: "unreadable", error: read.error };

  const rows: Row[] = [row("brief", "The run's brief", null, outputs.brief, outputs.brief.ok && outputs.brief.value !== null)];
  if (writesArticle(run)) rows.push(row("article", "Article", "LinkedIn, copied out", article, article.ok && article.value !== null));
  if (!pieces.ok) return rows;
  for (const kind of kindsOf(pieces.value)) {
    const list = listOf(written, kind);
    const read = kind === "video_script" || kind === "short_video" ? outputs.video : outputs.editorial;
    const places = kind === "video_script" ? "Copied out to record" : placesWords(placesOf(pieces.value, kind));
    rows.push(row(kind, countWords(pieces.value, kind, list ? list.length : null), places, read, (list?.length ?? 0) > 0));
  }
  return rows;
}

/** The row shown open: the one picked, or else the first piece written, or else the run's brief once written. */
export function openRow(rows: Row[], picked: string | null): Row | null {
  const chosen = rows.find((row) => row.key === picked);
  if (chosen) return chosen;
  return rows.find((row) => row.key !== "brief" && row.state === "written") ?? rows.find((row) => row.state === "written") ?? null;
}

export const pieceHref = (runId: string, key: string, n?: number) =>
  `/post/${encodeURIComponent(runId)}?piece=${key}${n === undefined ? "" : `&n=${n}`}`;

/** Which of a kind's written pieces is open (from 1), or why the one asked for is not there. */
export function pieceNumber(view: RunView, kind: Kind): { n: number; total: number; missing: string | null } {
  const total = listOf(view.written, kind)?.length ?? 0;
  const asked = view.props.piece === kind ? view.props.n : null;
  if (asked === null) return { n: 1, total, missing: null };
  if (asked >= 1 && asked <= total) return { n: asked, total, missing: null };
  return { n: 1, total, missing: `This run has no ${kindWords(kind).toLowerCase()} ${asked}: it has written ${total}.` };
}

/** The note in a card's header ("Links to the blog post", "CTA linked", "1 of 7"), coloured for what it says. */
export interface CardNote {
  words: string;
  tone: "good" | "soft" | "bad";
}

export const NOTE_TONE: Record<CardNote["tone"], string> = { good: "text-status-good", soft: "text-soft", bad: "text-status-bad" };

/**
 * Where the run's text posts and social graphics link. The address is kept with the run's brief, so a brief that cannot be read, or a
 * run with pieces and no brief, is said as a fault, never as "no link".
 */
export function linkOf(view: RunView, pieces: RunPieces): LinkState {
  if (!view.outputs.brief.ok) return { kind: "fault", reason: `The link is kept with the run's brief, which cannot be read: ${view.outputs.brief.error}` };
  if (view.brief === null) return { kind: "fault", reason: "The link is kept with the run's brief, and this run has no brief stored." };
  return linkState(view.run, pieces, view.brief.link, view.projectPages);
}

/** A card's link note: that its piece links to the page, or that it carries no link (a fault in the bad colour). */
export function linkNote(link: LinkState): CardNote {
  if (link.kind === "link") return { words: "Links to the page", tone: "good" };
  return { words: "No link", tone: link.kind === "fault" ? "bad" : "soft" };
}

/** Where the drafts the run left in the planner stand, for finding the file a graphic was drawn into. */
export type DraftsNow = { kind: "not_yet" } | { kind: "never" } | { kind: "failed"; reason: string } | { kind: "read"; drafts: AgentRunDraft[] };

export function draftsNow(view: RunView): DraftsNow {
  if (view.run.status === "failed") return { kind: "never" };
  if (view.run.status !== "completed" || view.props.drafts === null) return { kind: "not_yet" };
  if (!view.props.drafts.ok) return { kind: "failed", reason: `Your drafts could not be read, so its file is not shown: ${view.props.drafts.error.message}` };
  return { kind: "read", drafts: view.props.drafts.value.filter((draft) => draft.runId === view.run.id && draft.postType === "graphic") };
}

/**
 * The draft a graphic was drawn into for one place and size. A social graphic's draft holds its caption on that place; an ad's draft is
 * laid out by GeekAPI under the place and size it is for ("Meta ads, 1080 by 1080") and titled with the ad's headline.
 */
export function graphicDraft(drafts: AgentRunDraft[], graphic: StoredGraphic, place: Place, size: { width: number; height: number }): Read<AgentRunDraft> {
  const heading = `${platformWords(place)}, ${size.width} by ${size.height}`;
  const adHeadline = place === "meta_ads" ? graphic.ads?.meta_ads?.headline : place === "google_ads" ? graphic.ads?.google_ads?.headline : undefined;
  const caption = place === "linkedin" || place === "facebook" || place === "instagram" ? graphic.captions?.[place] : undefined;
  const found = drafts.filter((draft) => {
    if (draft.platform !== place) return false;
    if (isAdPlace(place)) return draft.bodyText.split("\n", 1)[0] === heading && draft.title === adHeadline?.trim();
    return draft.bodyText === caption;
  });
  if (found.length === 1) return { ok: true, value: found[0] };
  if (found.length === 0) {
    return { ok: false, error: "Its draft is not among your newest drafts in the planner (deleted, or older), so its file is not shown." };
  }
  return { ok: false, error: "More than one draft holds these same words, so which file is this ad's cannot be told." };
}

/** What the run copies out rather than posts: its article, its Ads (Paid) and its scripts, as "Copy …" names them. */
export function copyOutWords(view: RunView): string | null {
  if (!view.pieces.ok) return null;
  const pieces = view.pieces.value;
  const scripts = pieces.counts.video_script ?? 0;
  const parts = [
    ...(writesArticle(view.run) ? ["the article"] : []),
    ...(makesAds(pieces) ? ["the Ads (Paid)"] : []),
    ...(scripts > 0 ? [scripts === 1 ? "the script" : "the scripts"] : []),
  ];
  return parts.length > 0 ? `Copy ${listed(parts)}` : null;
}
