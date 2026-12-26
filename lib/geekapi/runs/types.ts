/**
 * What GeekAPI's api/geek-content-creator routes answer, field for field (camelCase, as GeekAPI writes JSON): Content
 * Creator's multi-agent runs, their steps and drafts, the CTA library, RAG projects and media. The stored outputs inside a
 * run (`contentBrief`, `editorialOutputs`, `videoOutputs`, `qaReport`) and a step's payloads arrive as JSON the agents
 * wrote, so they are `unknown` here and read through `outputs.ts`, which says when one cannot be read.
 */

export interface AgentRun {
  id: string;
  workspaceId: string;
  /** The multi-agent method the run follows; `repurpose` is the only one so far. */
  method: string;
  sourceType: string;
  ragProjectId: string | null;
  ragAngle: string | null;
  ragPageId: string | null;
  sourceMediaId: string | null;
  sourceText: string | null;
  sourceTitle: string | null;
  status: string;
  currentStep: string;
  contentBrief: unknown;
  editorialOutputs: unknown;
  videoOutputs: unknown;
  qaReport: unknown;
  /**
   * What the run was asked to make and where it goes ({counts, places, linkPageId, ctaId}), read through `run-pieces.ts`. Null for a
   * run started before the choice existed, which made what its source fixed.
   */
  pieces: unknown;
  derivedMediaIds: string[];
  failureStep: string | null;
  errorMessage: string | null;
  workerLockId: string | null;
  lockedUntil: string | null;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
}

export interface AgentRunStep {
  id: string;
  /** The step's place in the run's timeline. A step keeps its seq when it finishes. */
  seq: number;
  runId: string;
  workspaceId: string;
  step: string;
  agentName: string;
  attemptNumber: number;
  status: string;
  inputPayload: unknown;
  outputPayload: unknown;
  qaCritique: string | null;
  toolCalls: unknown;
  modelUsed: string | null;
  promptTokens: number | null;
  completionTokens: number | null;
  durationMs: number | null;
  errorDetails: string | null;
  startedAt: string;
  finishedAt: string | null;
}

export interface Cta {
  id: string;
  workspaceId: string;
  label: string;
  purpose: string;
  targetUrl: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

/** POST api/geek-content-creator/ctas and PUT …/{id}. */
export interface CtaInput {
  label: string;
  purpose: string;
  targetUrl: string;
  isActive: boolean;
}

export interface CarouselSlide {
  heading: string;
  body: string;
}


/** Where a draft stands with the person who approves it (GeekAPI's DraftReviewStates). Stopped is set by the checks, never by a button. */
export type DraftReviewState = "waiting" | "in_review" | "changes_requested" | "rewriting" | "approved" | "stopped";

/** The three kinds of daily post, one a day in turn (GeekAPI's DailyPostKinds). */
export type DailyPostKind = "problem" | "prize" | "news";

/**
 * A piece a run wrote for one place, kept by Content Creator: a text post, a graphic (on an ad place, the ad, one draft per size), a
 * carousel, a Short, an article or a script. Scheduling copies it into a post (Publishing's), so an edit here never reaches a post
 * already scheduled.
 *
 * A daily draft (method `daily_post`) is written by the workspace's daily plan, not by a run: one graphic for each of Facebook,
 * Instagram, LinkedIn and Google Business Profile, with the headline drawn on it in `title` and its caption in `bodyText`. It carries
 * the day it is planned for and its kind, and waits for the person's approval in the Planner calendar.
 */
export interface AgentRunDraft {
  id: string;
  workspaceId: string;
  /** The run that wrote it; null once that run is deleted, and always null on a daily draft, which no run writes. */
  runId: string | null;
  /** `repurpose` (a run's) or `daily_post` (the daily plan's). */
  method: string;
  /** The place it is written for. */
  platform: string;
  postType: string;
  title: string | null;
  bodyText: string;
  mediaId: string | null;
  carouselSlides: unknown;
  slideMediaIds?: string[] | null;
  hashtags: unknown;
  createdAt: string;
  updatedAt: string;
  /**
   * The one link code set on it when the run wrote it, kept apart from its words: the page a text post or a social graphic points to,
   * or the CTA an ad points to. Null when it has none. No edit changes it.
   */
  linkUrl: string | null;
  /**
   * Where it stands with the person who approves it (`DraftReviewState`; a state this app does not know is shown as it is). A daily
   * draft is written waiting; every earlier draft reads approved. Absent from a GeekAPI before approvals, which this app reads as
   * approved too.
   */
  reviewState?: string;
  /** When it was approved; null until then, and absent from a GeekAPI before approvals. */
  reviewedAt?: string | null;
  /**
   * The day a daily draft is planned for, as "YYYY-MM-DD": a date, not an instant, so it is placed by its own letters and never moved by
   * a time zone. Null on every other draft, and absent from a GeekAPI before the daily posts.
   */
  plannedFor?: string | null;
  /** A daily draft's kind (`DailyPostKind`); null on every other draft, and absent from a GeekAPI before the daily posts. */
  postKind?: string | null;
  /**
   * A campaign draft's test campaign (method "campaign_post"): its name, its variant ("A", "B" or "C") and the callout drawn on its
   * starburst, the tool and the Use Case it advertises, and the instant it is planned for (its time slot). Null on every other draft,
   * and absent from a GeekAPI before the campaigns.
   */
  campaign?: string | null;
  variant?: string | null;
  callout?: string | null;
  tool?: string | null;
  useCase?: string | null;
  plannedAt?: string | null;
  /**
   * An approved daily or campaign draft's publishing (approving is scheduling): "waiting_account", "scheduling", "scheduled", "missed"
   * or "refused"; the instant it publishes or was to publish; the post that publishes it once scheduled; and why, in GeekAPI's words.
   * Null on every other draft, and absent from a GeekAPI before approving scheduled.
   */
  publishState?: string | null;
  publishAt?: string | null;
  postId?: string | null;
  publishNote?: string | null;
  /**
   * The headline drawn on a daily or campaign draft's picture, once GeekAPI sends it apart from `title` (the edit route's `headline`).
   * Absent from a GeekAPI before editing, which this app reads as `title`.
   */
  headline?: string | null;
  /** Deterministic UnifiedCopyGuardrail report persisted with the draft. */
  validationReport?: unknown;
  /** SHA-256 content hash recorded when the draft was validated or approved. */
  validationContentHash?: string | null;
  /** Structured CarouselBlueprint JSON persisted with carousel drafts. */
  carouselSpecJson?: unknown;
  /** Deterministic render preflight report (contrast, overflow, byte size, staged slide IDs). */
  renderPreflightJson?: unknown;
  /** Video Studio project id when this draft was created from a Video Studio long-form render or Short. */
  sourceVideoProjectId?: string | null;
  /** True while a repurposed Short draft is waiting for its parent YouTube video URL before scheduling. */
  awaitingYouTubeUrl?: boolean;
}

/** POST api/geek-content-creator/drafts/{id}/carousel/edit. */
export interface CarouselEditRequest {
  title: string | null;
  bodyText: string;
  blueprint: unknown;
  hashtags?: string[] | null;
}

/** Response from POST api/geek-content-creator/drafts/{id}/carousel/edit. */
export interface CarouselEditView {
  draft: AgentRunDraft;
  preflight: unknown;
  slideMediaIds: string[];
}

/**
 * POST api/geek-content-creator/drafts/{id}/edit: a daily or campaign draft's words, each one absent left as it is. `bodyText` is the
 * caption, `headline` the words drawn on the picture, `callout` the words on its starburst; changing either of those two draws the
 * picture again, and GeekAPI answers the draft with its new file.
 */
export interface DraftWords {
  bodyText?: string;
  headline?: string;
  callout?: string;
}

/**
 * GET api/geek-content-creator/daily-posts/plans, as far as the Planner reads a plan: the hour of the day its daily drafts publish at
 * (0 to 23) and the time zone that hour is in, such as "America/New_York".
 */
export interface DailyPlanTime {
  hour: number;
  timeZone: string;
}

/** PATCH api/geek-content-creator/drafts/{id}. */
export interface DraftEdit {
  title: string | null;
  bodyText: string;
  carouselSlides: CarouselSlide[] | null;
  hashtags: string[] | null;
}

/** POST api/geek-content-creator/drafts: a manually authored standalone draft outside an AI run. */
export interface CreateDraftRequest {
  platform: string;
  postType: string;
  title?: string | null;
  bodyText: string;
  mediaId?: string | null;
  slideMediaIds?: string[] | null;
  hashtags?: string[] | null;
  linkUrl?: string | null;
  firstCommentText?: string | null;
}

/** GET api/geek-content-creator/rag-projects: the RAG owner's Content Creator projects. */
export interface RagProject {
  id: string;
  name: string;
  topic: string | null;
  status: string;
  startDate: string;
  createdAtUtc: string;
}

/**
 * GET api/geek-content-creator/rag-projects/{id}: the project and its Content Creator brief as GeekAPI reads it (ProjectBrief.ViewOf),
 * read-only. Each field carries its label on Content Creator's form and its value in the brief's own words, null when left empty.
 * `unfinished` names the fields still to fill in; `refusal` is what a run from the project would be refused with, null when one may
 * start. An unreadable brief has no fields and says so in `refusal`.
 */
export interface ProjectBriefView {
  id: string;
  name: string;
  siteUrl: string | null;
  partnerUrls: string[];
  competitorUrls: string[];
  readable: boolean;
  fields: BriefField[];
  eeat: string[];
  failures: BriefFailure[];
  unfinished: string[];
  refusal: string | null;
}

export interface BriefField {
  label: string;
  value: string | null;
}

/** One of the operator's evidence rows: where the reader's work goes wrong, and what fixes it. */
export interface BriefFailure {
  problem: string;
  remedy: string;
}

/**
 * GET api/geek-content-creator/rag-projects/{id}/pages: a long-form page a run may start from or link its short pieces to, with its
 * address found as a run's start finds it. Exactly one of `address` and `noAddress` is set: a page the crawl of the site holds no one
 * page for has no address, and `noAddress` says why in the words a start from it would be refused with.
 */
export interface RagPage {
  id: string;
  type: string;
  name: string;
  writtenAt: string;
  address: string | null;
  noAddress: string | null;
  /**
   * When the crawl of the site its address was looked for in was made: the newest finished crawl, whatever started it
   * (plans/workflow-ready-to-test.md Step 2b). Null when it could not be read; absent from a GeekAPI before 8 Dec 2026.
   */
  crawledAt?: string | null;
}

export interface ChosenCta {
  id: string;
  label: string;
  targetUrl: string;
}

/** GET api/geek-content-creator/agent-runs/{id}/article. `html` is SectionHtmlRenderer's fragment, shown as it is. */
export interface ArticleView {
  title: string;
  html: string;
  words: number;
  cta: ChosenCta | null;
}

/**
 * What a new run makes and where it goes: each short kind ticked with its count, the places ticked, the published page the short
 * pieces link to (a project run that does not start from a page), and the CTA the ads point to (only when graphics go to an ad place).
 */
export interface PiecesRequest {
  counts: Record<string, number>;
  places: string[];
  linkPageId: string | null;
  ctaId: string | null;
}

/**
 * GET api/geek-content-creator/rag-projects/{id}/site-pages: the pages of the project's site from its newest finished crawl, whatever
 * started it (plans/workflow-ready-to-test.md Step 2c): the crawl, when it was made, and each page's id in it, title, address and
 * section (the first part of its path; "home" for the home page).
 */
export interface SitePage {
  pageId: string;
  title: string;
  url: string;
  section: string;
}

export interface SitePageList {
  runId: string;
  crawledAt: string | null;
  pages: SitePage[];
}

/** POST api/geek-content-creator/agent-runs. */
export type StartRequest = PiecesRequest &
  (
    | {
        sourceType: "rag_project";
        ragProjectId: string;
        ragAngle: string | null;
        ragPageId: string | null;
        /** A page of the site to start from (Step 2c), with the crawl it was listed from; never with ragPageId or linkPageId. */
        siteRunId?: string | null;
        sitePageId?: string | null;
      }
    | { sourceType: "text"; sourceTitle: string | null; sourceText: string }
    | { sourceType: "video"; sourceMediaId: string; sourceTitle: string | null }
  );

/** One of the workspace's files on the media server: an upload (source) or a clip cut from one (derived). */
export interface MediaItem {
  mediaId: string;
  kind: "source" | "derived";
  contentType: string;
  bytes: number;
  name: string;
  /** When it arrived. Staging keeps it until it is in the Media Library and nothing waiting needs it; nothing deletes it by a day count. */
  createdAt: string;
}

/** Where the app puts a file GeekAPI lists as unsaved: what AI made in its own folder (video/shorts, Images/Post graphics, Documents/Carousels), a person's in its kind's folder. */
export type SaveFolder = "video" | "video/shorts" | "Images" | "Images/Post graphics" | "Documents" | "Documents/Carousels";

/** One stored file not yet in the Media Library, and the signed address the app fetches it from for the next hour. */
export interface UnsavedMedia {
  mediaId: string;
  kind: "video" | "image" | "pdf";
  origin: "person" | "ai";
  name: string;
  contentType: string;
  folder: SaveFolder;
  fetchUrl: string;
  fetchExpiresAt: string;
}

/** GET api/geek-content-creator/media/unsaved. */
export interface UnsavedMediaView {
  media: UnsavedMedia[];
}

/** A run that names a staged file as its source or among its clips. */
export interface MediaRunUse {
  runId: string;
  status: string;
}

/** A draft that holds a staged file, and whether one of its posts is published or not sent. */
export interface MediaDraftUse {
  draftId: string;
  platform: string;
  postType: string;
  title: string | null;
  done: boolean;
}

/** A post that holds a staged file. */
export interface MediaPostUse {
  postId: string;
  platform: string;
  postType: string;
  status: string;
  scheduledFor: string;
}

/**
 * One file GeekAPI recorded on the media server and has not deleted from it: its Media Library name (null until the app saves it),
 * whether any run, draft or post has ever named it, and only the runs, drafts and posts that still need it. GeekAPI's staging rule
 * decides by this same answer.
 */
export interface StagedMediaUse {
  mediaId: string;
  libraryName: string | null;
  used: boolean;
  runs: MediaRunUse[];
  drafts: MediaDraftUse[];
  posts: MediaPostUse[];
  /** The colours this file is chosen as the workspace's logo in: a chosen logo is kept (plans/workflow-ready-to-test.md Step 2a). */
  logos?: string[];
}

/** GET api/geek-content-creator/media/staged. */
export interface StagedMediaView {
  media: StagedMediaUse[];
}

/** GET api/geek-content-creator/media: the files and how much of the quota they take. */
export interface MediaView {
  media: MediaItem[];
  usedBytes: number;
  quotaBytes: number;
}
