/**
 * What GeekAPI's api/publishing routes answer, field for field (camelCase, as GeekAPI writes JSON): posts, connected
 * accounts and the choices a sign-in offers.
 */

/** Status of an optional chained first comment on LinkedIn or Facebook. */
export type FirstCommentStatus = "pending" | "published" | "failed";

/** Deterministic UTM query-string overrides for non-Instagram posts with a link URL. */
export interface UtmParams {
  source?: string | null;
  medium?: string | null;
  campaign?: string | null;
  content?: string | null;
  term?: string | null;
}

/** One channel pre-flight failure found before scheduling. */
export interface MediaPreflightViolation {
  code: string;
  message: string;
}

/** Structured pre-flight verdict stored in geek_publishing.posts.media_preflight_json. */
export interface MediaPreflightReport {
  passed: boolean;
  platform: string;
  postType: string;
  checkedAtUtc: string;
  checksRun: string[];
  violations: MediaPreflightViolation[];
}

/** Structured quota and pre-publish refusal codes returned by GeekAPI. */
export const QUOTA_REFUSAL_CODES = ["PLATFORM_DAILY_QUOTA_REACHED", "QUOTA_EXCEEDED"] as const;
export type QuotaRefusalCode = (typeof QUOTA_REFUSAL_CODES)[number];

/**
 * A post: a draft's content copied as it was when it was scheduled, sent through one connected account at its time. It is
 * scheduled, publishing, published or failed, or not_sent when it belongs to the demo account, which never publishes; unscheduling
 * deletes it and the draft stays. A draft may have several.
 */
export interface Post {
  id: string;
  workspaceId: string;
  /** The draft it was scheduled from; null once that draft is deleted. */
  draftId: string | null;
  platform: string;
  postType: string;
  title: string | null;
  bodyText: string;
  mediaId: string | null;
  carouselSlides: unknown;
  slideMediaIds?: string[] | null;
  hashtags: unknown;
  status: string;
  scheduledFor: string;
  publishedAt: string | null;
  errorMessage: string | null;
  createdAt: string;
  updatedAt: string;
  /** The connected account it goes out through; null once that account is disconnected. */
  accountId: string | null;
  /** The network's id for the post once it is published. */
  platformPostId: string | null;
  /** When Meta was asked to prepare a Reel. */
  preparedAt: string | null;
  /** A YouTube Short or Long-Form video's answers, given when it is scheduled. */
  youTubePrivacy: string | null;
  youTubeMadeForKids: boolean | null;
  youTubeAlteredContent: boolean | null;
  /** The draft's link, copied with it: each network is sent it in its own way (Instagram not at all: its caption points to the bio). */
  linkUrl: string | null;
  /**
   * Why a failed post failed (GeekAPI's PostFailureKinds), null otherwise: `missed_time` (GeekAPI was not running at its time) and
   * `still_processing` (the network had not finished the media) can be sent again as they are; for `rejected` and `other`, the draft
   * is moved to a new time (or scheduled again), which replaces the failed post and brings it back for approval.
   */
  failureKind: string | null;
  /** Optional chained first comment for LinkedIn or Facebook posts. */
  firstCommentText?: string | null;
  /** The platform id of the chained first comment once published. */
  firstCommentPlatformId?: string | null;
  /** State of the chained first comment: pending, published, or failed. */
  firstCommentStatus?: FirstCommentStatus | null;
  /** Normalized deterministic UTM parameters stored when scheduled. */
  utmParamsJson?: Record<string, string> | null;
  /** SHA-256 content hash stamped at schedule time and verified before publish. */
  validationContentHash?: string | null;
  /** Deterministic channel media & metadata pre-flight report recorded at schedule time. */
  mediaPreflightJson?: MediaPreflightReport | null;
}

/** A YouTube Short or Long-Form video's three answers, asked when it is scheduled and never assumed. */
export interface YouTubeSettings {
  privacy: "public" | "unlisted" | "private";
  madeForKids: boolean;
  alteredContent: boolean;
}

/** POST api/publishing/posts. `youTube` only, and always, for a YouTube Short or Long-Form video. */
export interface ScheduleRequest {
  draftId: string;
  accountId: string;
  /** ISO-8601 with its offset. */
  scheduledFor: string;
  youTube?: YouTubeSettings;
  firstCommentText?: string | null;
  utmParams?: UtmParams | null;
  /** When true, overrides the awaiting_youtube_url schedule guard for repurposed Short drafts. */
  allowWithoutYouTubeUrl?: boolean;
}

/** One connected account as GeekAPI shows it: never its tokens. */
export interface SocialAccount {
  id: string;
  workspaceId: string;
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
  /**
   * A demo connection, made in the demo account's workspace with a name and no network sign-in: it holds no access, and a post
   * scheduled through it is never sent (it ends `not_sent`).
   */
  demo: boolean;
}

/** Whether a platform can be connected now, and why not when it cannot. */
export interface AccountPlatformView {
  platform: string;
  configured: boolean;
  problem: string | null;
}

/** GET api/publishing/accounts. */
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

/**
 * POST api/publishing/accounts/callbacks/{callback}/complete: the platform GeekAPI read from the state it signed, which the choice is
 * made for, and what the sign-in came to.
 */
export interface CallbackOutcome {
  platform: string;
  outcome: ConnectOutcome;
}

/** GET api/publishing/accounts/choices/{id}: a held choice, its accounts' names and ids, and when it lapses. */
export interface ConnectChoiceOffer {
  choiceId: string;
  platform: string;
  expiresAt: string;
  accounts: ConnectChoice[];
}

/** DELETE api/publishing/accounts/{id}. */
export interface DisconnectOutcome {
  accountId: string;
  platform: string;
  displayName: string;
  /** The account's scheduled posts, deleted with it; their drafts stay. */
  removedPostIds: string[];
  accessRevoked: boolean | null;
  accessNote: string | null;
}

/**
 * What GeekAPI answers a Send now with (200): the post was published, failed, or not_sent (a demo account's, which never publishes).
 * A failed post carries GeekAPI's reason in `error`, and its kind in `failureKind`.
 */
export interface ReleaseOutcome {
  status: "published" | "failed" | "not_sent";
  platformPostId: string | null;
  error: string | null;
  failureKind: string | null;
}

/**
 * A Send now as this app reads it. 409 (GeekAPI did not take the post: it is being sent or sent, it failed in a way whose cause must
 * be fixed first, or it is a Reel not yet prepared) carries GeekAPI's own sentence; 404 (no such post) is named here. Both are
 * answers, not thrown: nothing was sent, and the post is listed as it stands.
 */
export type ReleaseAnswer = { ok: true; outcome: ReleaseOutcome } | { ok: false; reason: "refused"; message: string } | { ok: false; reason: "not_found" };

/** The failure kinds that can be sent again as they are: their cause has passed. */
export const TRY_AGAIN_FAILURES = ["missed_time", "still_processing"] as const;

export const isTryAgain = (post: Pick<Post, "status" | "failureKind">) =>
  post.status === "failed" && (TRY_AGAIN_FAILURES as readonly (string | null)[]).includes(post.failureKind);
