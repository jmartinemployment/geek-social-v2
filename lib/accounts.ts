/**
 * Connected accounts and scheduling, as the screens need them: the kinds of account GeekAPI connects, the network each one
 * posts to, what a chosen time must be, and where a published post can be seen. GeekAPI checks every rule again; these are
 * here so a form says what is wrong before anything is sent.
 */

/** The kinds of account GeekAPI connects, in the order the accounts page offers them (SocialAccountPlatforms). */
export const ACCOUNT_PLATFORMS = ["linkedin_organization", "linkedin_member", "facebook", "instagram", "instagram_direct", "threads", "youtube", "google_business"] as const;
export type AccountPlatform = (typeof ACCOUNT_PLATFORMS)[number];

export const isAccountPlatform = (value: unknown): value is AccountPlatform =>
  typeof value === "string" && (ACCOUNT_PLATFORMS as readonly string[]).includes(value);

/**
 * The network a draft and its post name for an account of this kind (SocialAccountPlatforms.Network): both LinkedIn kinds post to
 * LinkedIn, both Instagram kinds post to Instagram, and a Google Business Profile location to Google Business Profile. Null for a
 * kind this app does not know, so such an account is never offered for a post.
 */
export function networkOf(platform: string): string | null {
  switch (platform) {
    case "linkedin_organization":
    case "linkedin_member":
      return "linkedin";
    case "instagram":
    case "instagram_direct":
      return "instagram";
    case "facebook":
    case "threads":
    case "youtube":
    case "google_business":
      return platform;
    default:
      return null;
  }
}

/** What each connect button says, whose sign-in it opens, and what it does, in a sentence or two under it. */
export const CONNECT_WORDS: Record<AccountPlatform, { button: string; host: string; explains: string }> = {
  linkedin_organization: {
    button: "Connect a LinkedIn Page",
    host: "LinkedIn",
    explains: "Sends you to LinkedIn to sign in as a Page administrator, then back here. Text posts, ads, carousels and Shorts go out as the Page.",
  },
  linkedin_member: {
    button: "Connect your LinkedIn profile",
    host: "LinkedIn",
    explains: "Sends you to LinkedIn to sign in, then back here. Text posts, ads, carousels and Shorts go out as you.",
  },
  facebook: {
    button: "Connect a Facebook Page",
    host: "Facebook",
    explains: "Sends you to Facebook to sign in, then back here. Text posts and ads go out to the Page, and Shorts as Reels.",
  },
  instagram: {
    button: "Connect an Instagram account",
    host: "Facebook",
    explains:
      "Sends you to Facebook, which manages the Instagram professional accounts linked to your Pages. Ads go out as posts, and Shorts as Reels.",
  },
  instagram_direct: {
    button: "Connect Instagram (no Facebook Page)",
    host: "Instagram",
    explains:
      "Sends you straight to Instagram to sign in with an Instagram Creator or Business account without linking a Facebook Page. Photos, carousels and Reels go out directly to your profile.",
  },
  threads: {
    button: "Connect a Threads account",
    host: "Threads",
    explains:
      "Sends you to Threads to sign in with your personal or business Threads account, then back here. Text posts, images, carousels and short videos go out to your Threads profile.",
  },
  youtube: {
    button: "Connect a YouTube channel",
    host: "Google",
    explains: "Sends you to Google to sign in with the account that owns the channel, then back here. Shorts and long-form videos go out to the channel.",
  },
  google_business: {
    button: "Connect a Google Business Profile",
    host: "Google",
    explains:
      "Sends you to Google to sign in with an owner or manager of the Business Profile, then back here, where you choose the location. Graphics go out to the location as local posts.",
  },
};

/**
 * The pages each network sends the browser back to after its sign-in, `/connect/{callback}/callback`, and the kinds of account that
 * return to each (GeekAPI's PublishingPlatformSettings.CallbackOf). They are the redirect addresses the first GeekSocial app registered
 * with each network's app, kept as they are, so GeekAPI sends the same ones. Facebook and Instagram share Meta's, and YouTube and
 * Google Business Profile share the Google OAuth client's: GeekAPI tells them apart by the platform in the state it signed when the
 * connection started. Threads returns to `/connect/threads/callback`, and direct Instagram Login returns to `/connect/instagram/callback`.
 */
export const CONNECT_CALLBACKS = {
  meta: ["facebook", "instagram"],
  instagram: ["instagram_direct"],
  threads: ["threads"],
  linkedin: ["linkedin_organization"],
  "linkedin-profile": ["linkedin_member"],
  youtube: ["youtube", "google_business"],
} as const satisfies Record<string, readonly AccountPlatform[]>;
export type ConnectCallback = keyof typeof CONNECT_CALLBACKS;

/** The kinds of post GeekAPI publishes (PostTypes.Publishable). An article and a video script are copied out instead. */
export const PUBLISHABLE_POST_TYPES = ["authority_post", "carousel_pdf", "carousel_images", "short_video", "video_long_form", "graphic"] as const;

export const isPublishable = (postType: string) => (PUBLISHABLE_POST_TYPES as readonly string[]).includes(postType);

/** Whether this platform supports chained first comments after the main post publishes. */
export const supportsFirstComment = (platform: string) => platform === "linkedin" || platform === "facebook";

/** Whether this post is an Instagram multi-image carousel (2 to 10 JPEG slides). */
export const isInstagramCarousel = (postType: string, platform: string) => postType === "carousel_images" && platform === "instagram";

/**
 * Why a draft for this place is never scheduled, in GeekAPI's own words (PostPlatforms.CopiedOut), or null when it may be.
 * A graphic on Meta ads or Google ads is the ad: its words and its files are copied into the ad manager by hand, so no post
 * is ever scheduled. Google Business Profile locations publish directly as local posts once connected on the Accounts page.
 */
export function copiedOut(platform: string): string | null {
  switch (platform) {
    case "meta_ads":
      return "An ad for Meta is not posted: copy its words and its files into Meta Ads Manager.";
    case "google_ads":
      return "An ad for Google is not posted: copy its words and its files into Google Ads.";
    default:
      return null;
  }
}

/** Meta prepares a Reel half an hour before its time, so a Reel is scheduled at least that far ahead (GeekAPI's ReelLead). */
export const REEL_LEAD_MINUTES = 30;
const MINUTE = 60_000;

/** A Short for Instagram or Facebook: a Reel. */
export const isReel = (postType: string, platform: string) => postType === "short_video" && (platform === "instagram" || platform === "facebook");

/** A Short for YouTube: scheduling it asks the three questions YouTube needs answered. */
export const isYouTubeShort = (postType: string, platform: string) => postType === "short_video" && platform === "youtube";

/** A Short or long-form video for YouTube: scheduling it asks the three questions YouTube needs answered. */
export const isYouTubeVideo = (postType: string, platform: string) =>
  (postType === "short_video" || postType === "video_long_form") && platform === "youtube";

/** A datetime-local value ("2026-12-14T09:00") as the instant it names in this browser's time zone, or null when it names none. */
export function instantOf(local: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(local)) return null;
  const at = new Date(local);
  return Number.isFinite(at.getTime()) ? at : null;
}

/**
 * Why a chosen time cannot be used, in words, or null when it can: a time is chosen, it is ahead (a Reel at least 30 minutes
 * ahead), and it falls before the access of an account that cannot renew ends.
 */
export function scheduleProblem(
  local: string,
  now: number,
  { reel, accessEndsAt }: { reel: boolean; accessEndsAt: string | null },
): string | null {
  const at = instantOf(local);
  if (!at) return "Choose a date and a time.";
  if (reel && at.getTime() < now + REEL_LEAD_MINUTES * MINUTE) {
    return `Choose a time at least ${REEL_LEAD_MINUTES} minutes from now: Meta prepares a Reel half an hour before it goes out.`;
  }
  if (at.getTime() < now + MINUTE) return "Choose a time at least 1 minute from now.";
  if (accessEndsAt !== null && at.getTime() >= new Date(accessEndsAt).getTime()) {
    const ends = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric" }).format(new Date(accessEndsAt));
    return `This account's sign-in ends on ${ends} and cannot be renewed. Choose an earlier time, or connect the account again.`;
  }
  return null;
}

/** When an account's access ends without a way to renew it, or null when it renews or has no end. */
export const accessEndsAt = (account: { canRenew: boolean; accessExpiresAt: string | null }) =>
  account.canRenew ? null : account.accessExpiresAt;

/**
 * Where a published post can be seen, from the network's id for it, or null where the id alone does not give an address
 * (Instagram's media id is not its address).
 */
export function publishedAddress(
  platform: string,
  platformPostId: string | null | undefined,
  postType?: string | null,
): string | null {
  if (!platformPostId) return null;
  switch (platform) {
    case "linkedin":
      return platformPostId.startsWith("urn:li:") ? `https://www.linkedin.com/feed/update/${platformPostId}/` : null;
    case "youtube":
      if (!/^[A-Za-z0-9_-]{6,20}$/.test(platformPostId)) return null;
      return postType === "video_long_form"
        ? `https://www.youtube.com/watch?v=${platformPostId}`
        : `https://www.youtube.com/shorts/${platformPostId}`;
    case "facebook":
      return /^\d+$/.test(platformPostId) ? `https://www.facebook.com/reel/${platformPostId}` : null;
    default:
      return null;
  }
}
