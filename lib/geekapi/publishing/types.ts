/**
 * What GeekAPI's api/publishing routes answer, field for field (camelCase, as GeekAPI writes JSON): posts, connected
 * accounts and the choices a sign-in offers.
 */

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
  /** A YouTube Short's answers, given when it is scheduled. */
  youTubePrivacy: string | null;
  youTubeMadeForKids: boolean | null;
  youTubeAlteredContent: boolean | null;
  /** The draft's link, copied with it: each network is sent it in its own way (Instagram not at all: its caption points to the bio). */
  linkUrl: string | null;
}

/** A YouTube Short's three answers, asked when it is scheduled and never assumed. */
export interface YouTubeSettings {
  privacy: "public" | "unlisted" | "private";
  madeForKids: boolean;
  alteredContent: boolean;
}

/** POST api/publishing/posts. `youTube` only, and always, for a YouTube Short. */
export interface ScheduleRequest {
  draftId: string;
  accountId: string;
  /** ISO-8601 with its offset. */
  scheduledFor: string;
  youTube?: YouTubeSettings;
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
 * What GeekAPI answers a release with (200): the post was published, failed, or not_sent (a demo account's, which never publishes).
 * A failed post carries GeekAPI's reason in `error`.
 */
export interface ReleaseOutcome {
  status: "published" | "failed" | "not_sent";
  platformPostId: string | null;
  error: string | null;
}

/**
 * A release as this app reads it. 409 (the post is no longer scheduled: sent, or being sent) and 404 (no such post) are answers
 * here, not thrown: the release sent nothing, and the post is listed as it stands.
 */
export type ReleaseAnswer = { ok: true; outcome: ReleaseOutcome } | { ok: false; reason: "not_scheduled" | "not_found" };
