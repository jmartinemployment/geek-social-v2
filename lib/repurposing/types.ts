/**
 * What GeekAPI's api/repurposing routes answer, field for field (camelCase, as GeekAPI writes JSON). The stored outputs
 * inside a workflow (`contentBrief`, `editorialOutputs`, `videoOutputs`, `qaReport`) and a step log's payloads arrive as
 * JSON the agents wrote, so they are `unknown` here and read through `outputs.ts`, which says when one cannot be read.
 */

export interface Tenant {
  id: string;
  ownerUserId: string;
  name: string;
  storageQuotaBytes: number;
  createdAt: string;
}

/** GET/POST api/repurposing/tenant. */
export interface TenantView {
  tenant: Tenant;
  /** True only for the workspace whose owner may use the RAG library. */
  ragAccess: boolean;
}

export interface Workflow {
  id: string;
  tenantId: string;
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

export interface StepLog {
  id: string;
  /** The log's place in the workflow's timeline. A log keeps its seq when it finishes. */
  seq: number;
  workflowId: string;
  tenantId: string;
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
  tenantId: string;
  label: string;
  purpose: string;
  targetUrl: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

/** POST api/repurposing/ctas and PUT …/{id}. */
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

export interface HeldPost {
  id: string;
  tenantId: string;
  workflowId: string | null;
  platform: string;
  postType: string;
  title: string | null;
  bodyText: string;
  mediaId: string | null;
  carouselSlides: unknown;
  hashtags: unknown;
  status: string;
  scheduledFor: string | null;
  publishedAt: string | null;
  errorMessage: string | null;
  createdAt: string;
  updatedAt: string;
  /** The connected account a scheduled, publishing, published or failed post goes out through. */
  accountId?: string | null;
  /** The network's id for the post once it is published. */
  platformPostId?: string | null;
  /** When Meta was asked to prepare a Reel. */
  preparedAt?: string | null;
  /** A YouTube Short's answers, given when it is scheduled. */
  youTubePrivacy?: string | null;
  youTubeMadeForKids?: boolean | null;
  youTubeAlteredContent?: boolean | null;
}

/** A YouTube Short's three answers, asked when it is scheduled and never assumed. */
export interface YouTubeSettings {
  privacy: "public" | "unlisted" | "private";
  madeForKids: boolean;
  alteredContent: boolean;
}

/** POST api/repurposing/held-posts/{id}/schedule. `youTube` only, and always, for a YouTube Short. */
export interface ScheduleRequest {
  accountId: string;
  /** ISO-8601 with its offset. */
  scheduledFor: string;
  youTube?: YouTubeSettings;
}

/** One connected account as GeekAPI shows it: never its tokens. */
export interface SocialAccount {
  id: string;
  tenantId: string;
  platform: string;
  platformAccountId: string;
  displayName: string;
  canRenew: boolean;
  accessExpiresAt: string | null;
  refreshExpiresAt: string | null;
  status: string;
  statusReason: string | null;
  connectedAt: string;
  updatedAt: string;
}

/** Whether a platform can be connected now, and why not when it cannot. */
export interface AccountPlatformView {
  platform: string;
  configured: boolean;
  problem: string | null;
}

/** GET api/repurposing/accounts. */
export interface AccountsView {
  accounts: SocialAccount[];
  platforms: AccountPlatformView[];
}

/** An account a sign-in offered, to choose from. */
export interface ConnectChoice {
  platformAccountId: string;
  displayName: string;
}

/**
 * What finishing a sign-in or a choice answers: the accounts connected, or the accounts to choose from with the id of the offer
 * GeekAPI holds meanwhile. The offer itself never leaves GeekAPI.
 */
export interface ConnectOutcome {
  connected: SocialAccount[];
  choices: ConnectChoice[];
  choiceId: string | null;
  choiceExpiresAt: string | null;
  notices: string[];
}

/** GET api/repurposing/accounts/choices/{id}: a held choice, its accounts' names and ids, and when it lapses. */
export interface ConnectChoiceOffer {
  choiceId: string;
  platform: string;
  expiresAt: string;
  accounts: ConnectChoice[];
}

/** DELETE api/repurposing/accounts/{id}. */
export interface DisconnectOutcome {
  accountId: string;
  platform: string;
  displayName: string;
  unscheduledPostIds: string[];
  accessRevoked: boolean | null;
  accessNote: string | null;
}

/** PATCH api/repurposing/held-posts/{id}. */
export interface HeldPostDraft {
  title: string | null;
  bodyText: string;
  carouselSlides: CarouselSlide[] | null;
  hashtags: string[] | null;
}

/** GET api/repurposing/rag-projects: the RAG owner's Content Creator projects. */
export interface RagProject {
  id: string;
  name: string;
  topic: string | null;
  status: string;
  startDate: string;
  createdAtUtc: string;
}

/** GET api/repurposing/rag-projects/{id}/pages: a published long-form page a run may start from. */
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

/** GET api/repurposing/workflows/{id}/article. `html` is SectionHtmlRenderer's fragment, shown as it is. */
export interface ArticleView {
  title: string;
  html: string;
  words: number;
  cta: ChosenCta | null;
}

/** POST api/repurposing/workflows. */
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
  createdAt: string;
  /** When the sweep deletes an upload nothing uses; null for a clip, which is kept while something uses it. */
  deletesAt: string | null;
}

/** GET api/repurposing/media: the files and how much of the quota they take. */
export interface MediaView {
  media: MediaItem[];
  usedBytes: number;
  quotaBytes: number;
}
