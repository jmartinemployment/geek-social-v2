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


/**
 * A piece a run wrote, kept by Content Creator: a LinkedIn post, a carousel, a Short, an article or a script. Scheduling
 * copies it into a post (Publishing's), so an edit here never reaches a post already scheduled.
 */
export interface AgentRunDraft {
  id: string;
  workspaceId: string;
  /** The run that wrote it; null once that run is deleted. */
  runId: string | null;
  method: string;
  platform: string;
  postType: string;
  title: string | null;
  bodyText: string;
  mediaId: string | null;
  carouselSlides: unknown;
  hashtags: unknown;
  createdAt: string;
  updatedAt: string;
}

/** PATCH api/geek-content-creator/drafts/{id}. */
export interface DraftEdit {
  title: string | null;
  bodyText: string;
  carouselSlides: CarouselSlide[] | null;
  hashtags: string[] | null;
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

/** GET api/geek-content-creator/rag-projects/{id}/pages: a published long-form page a run may start from. */
export interface RagPage {
  id: string;
  type: string;
  name: string;
  writtenAt: string;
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

/** POST api/geek-content-creator/agent-runs. */
export type StartRequest =
  | { sourceType: "rag_project"; ragProjectId: string; ragAngle: string; ragPageId: string | null }
  | { sourceType: "text"; sourceTitle: string | null; sourceText: string }
  | { sourceType: "video"; sourceMediaId: string; sourceTitle: string | null };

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

/** Where the app puts a file GeekAPI lists as unsaved: an AI-made video in video/shorts, a person's in video. */
export type SaveFolder = "video" | "video/shorts" | "Images" | "Documents";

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

/** GET api/geek-content-creator/media: the files and how much of the quota they take. */
export interface MediaView {
  media: MediaItem[];
  usedBytes: number;
  quotaBytes: number;
}
