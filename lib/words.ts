/**
 * The words the screens use for GeekAPI's codes. A code with no words here is shown as "Unrecognised …" with the code
 * itself, never hidden and never guessed at, so a new code from GeekAPI is visible the day it arrives.
 */

function lookup(table: Record<string, string>, kind: string) {
  return (code: string | null | undefined): string => {
    if (!code) return `No ${kind}`;
    return table[code] ?? `Unrecognised ${kind} (${code})`;
  };
}

export const sourceTypeWords = lookup(
  {
    rag_project: "Indexed project",
    text: "Text",
    video: "Video",
  },
  "source",
);

export const runStatusWords = lookup(
  {
    queued: "Queued",
    waiting_for_vps: "Waiting for the media server",
    in_progress: "In progress",
    completed: "Completed",
    failed: "Failed",
  },
  "status",
);

export const stepWords = lookup(
  {
    pending: "Waiting to start",
    vps_transcription: "Transcribing",
    ingestion_agent: "Writing the brief",
    parallel_generation: "Writing the pieces",
    vps_ffmpeg_slicing: "Cutting the clips",
    channel_qa_agent: "Checking the pieces",
    planner_insertion: "Drawing the ads and the carousel PDFs, and adding the drafts",
    done: "Done",
  },
  "step",
);

export const agentWords = lookup(
  {
    orchestrator_agent: "Orchestrator",
    rag_brief_agent: "Brief from the RAG library",
    source_brief_agent: "Brief from the source",
    article_agent: "Article",
    text_post_agent: "Text posts",
    ad_agent: "Ad specialist",
    // Batches written before 7 Dec 2026 logged the Ad specialist under its old name; their logs still read it.
    graphic_agent: "Ad specialist",
    // A run written before Stage 2 logged its one LinkedIn post under this name; its log still reads it.
    linkedin_post_agent: "LinkedIn post",
    carousel_agent: "Carousel",
    script_agent: "Script",
    shorts_agent: "Shorts",
    media_server: "Media server",
    channel_qa_agent: "QA instructions",
    channel_qa_judge: "Judge",
  },
  "agent",
);

export const stepStatusWords = lookup(
  {
    started: "Running",
    succeeded: "Finished",
    failed: "Failed",
  },
  "step status",
);

export const toolOutcomeWords = lookup(
  {
    ok: "ok",
    refused: "refused",
    failed: "failed",
    not_run: "not run",
  },
  "outcome",
);

/** A post's state. A draft has none: it is a draft until it is scheduled, and stays one after. */
export const postStatusWords = lookup(
  {
    scheduled: "Scheduled",
    publishing: "Being sent",
    published: "Published",
    not_sent: "Not sent",
    failed: "Failed",
  },
  "status",
);

/** Why a demo account's post ended not_sent, in the words every screen uses for it. */
export const NOT_SENT_REASON = "Not sent: demo account. Nothing was published.";

/**
 * What the planner says when GeekAPI does not send a post now and gives no sentence of its own: one GeekAPI does not know is not
 * there to send. Any other refusal is said in GeekAPI's words. Neither is retried.
 */
export const RELEASE_REFUSED = {
  not_found: "This post could not be found. It may have been deleted.",
} as const;

export const postTypeWords = lookup(
  {
    article: "Article",
    authority_post: "Text post",
    carousel_pdf: "LinkedIn carousel",
    carousel_images: "Photo carousel",
    short_video: "Short",
    video_long_form: "Long-form video",
    short_script: "Video script",
    graphic: "Ad",
  },
  "post type",
);

/** Status of an optional chained first comment on LinkedIn or Facebook. */
export const firstCommentStatusWords = lookup(
  {
    pending: "First comment pending",
    published: "First comment posted",
    failed: "First comment failed",
  },
  "first comment status",
);

/** Formats structured preflight, guardrail, and quota refusal errors cleanly for the planner UI. */
export function formatPublishingRefusal(error: string | null | undefined): string {
  if (!error) return "GeekAPI recorded no reason.";
  const trimmed = error.trim();
  if (trimmed.includes("PLATFORM_DAILY_QUOTA_REACHED")) {
    return `YouTube daily quota reached for the shared Google Cloud project. Schedule this video for tomorrow (after midnight Pacific Time). (${trimmed})`;
  }
  if (trimmed.includes("QUOTA_EXCEEDED")) {
    return `Instagram 24-hour publishing limit reached for this account. Try again once the rolling 24-hour window opens. (${trimmed})`;
  }
  if (trimmed.includes("CONTENT_HASH_MISMATCH")) {
    return "Post content changed after approval and failed pre-publish hash verification. Review and re-approve before scheduling again.";
  }
  const lower = trimmed.toLowerCase();
  if (lower.includes("awaiting_youtube_url") || lower.includes("waiting for the parent youtube video url")) {
    return "Waiting for the parent YouTube video URL before scheduling. Publish the YouTube video first, or confirm scheduling without the YouTube link.";
  }
  if (trimmed.includes("COPY_GUARDRAIL_BLOCKED")) {
    return trimmed;
  }
  return trimmed;
}

/**
 * The place a draft is written for. Meta ads and Google ads are drafts only: an ad is copied out, never posted. A Google Business
 * Profile post is copied out too, until Google approves its API access.
 */
export const platformWords = lookup(
  {
    linkedin: "LinkedIn",
    youtube: "YouTube",
    facebook: "Facebook",
    instagram: "Instagram",
    threads: "Threads",
    meta_ads: "Meta ads",
    google_ads: "Google ads",
    google_business: "Google Business Profile",
  },
  "platform",
);

/** A daily post's kind (GeekAPI's DailyPostKinds), one a day in turn. */
export const postKindWords = lookup(
  {
    problem: "Problem",
    prize: "Prize",
    news: "News",
  },
  "kind",
);

/** Where a draft stands with the person who approves it (GeekAPI's DraftReviewStates). */
export const reviewStateWords = lookup(
  {
    waiting: "Waiting for approval",
    in_review: "In review",
    changes_requested: "Changes requested",
    rewriting: "Being rewritten",
    approved: "Approved",
    stopped: "Stopped",
  },
  "review state",
);

/** A draft's review states, in the order a draft moves through them. */
export const REVIEW_STATES = ["waiting", "in_review", "changes_requested", "rewriting", "approved", "stopped"] as const;

/** A draft's review state; one from a GeekAPI before approvals has none and reads approved, as GeekAPI reads every earlier draft. */
export const reviewStateOf = (draft: { reviewState?: string }): string => draft.reviewState ?? "approved";

/** The short pieces a run is asked to make (GeekAPI's AgentRunPieceKinds), as the run screen's Content type names them. */
export const kindWords = lookup(
  {
    text_post: "Text post",
    graphic: "Ad",
    carousel: "Carousel",
    video_script: "Video script",
    short_video: "Short video",
  },
  "kind",
);

/** Where a run's pieces go (GeekAPI's AgentRunPlaces), as the run screen's Where it goes names them. */
export const placeWords = lookup(
  {
    linkedin: "LinkedIn Page",
    facebook: "Facebook Page",
    instagram: "Instagram",
    threads: "Threads",
    youtube: "YouTube",
    meta_ads: "Meta ads",
    google_ads: "Google ads",
  },
  "place",
);

/** The shape that breaks into a graphic to catch the eye (SocialGraphicRenderer.Violators), which graphics take in turn. */
export const violatorWords = lookup(
  {
    starburst: "Starburst",
    ribbon: "Ribbon",
    badge: "Badge",
    "speech-bubble": "Speech bubble",
    arrow: "Arrow",
    "check-mark": "Check mark",
  },
  "violator",
);

/** The kinds of account GeekAPI connects (SocialAccountPlatforms). */
export const accountPlatformWords = lookup(
  {
    facebook: "Facebook Page",
    instagram: "Instagram account",
    instagram_direct: "Instagram Creator / Business (direct)",
    threads: "Threads account",
    linkedin_organization: "LinkedIn Page",
    linkedin_member: "LinkedIn profile",
    youtube: "YouTube channel",
    google_business: "Google Business Profile",
  },
  "account kind",
);

export const accountStatusWords = lookup(
  {
    connected: "Connected",
    needs_reconnect: "Connect again",
  },
  "account status",
);

const PAGE_TYPES: Record<string, string> = {
  pillar: "Pillar",
  blog: "Blog",
  tool: "Tool page",
  aitool: "AI tool page",
};

/** Content Creator compares page types by their letters alone (GccRepurpose.IsSourceType), so this does too. */
export function pageTypeWords(type: string | null | undefined): string {
  if (!type) return "No page type";
  return PAGE_TYPES[type.toLowerCase().replace(/[^a-z]/g, "")] ?? `Unrecognised page type (${type})`;
}

/**
 * A post's states, in the order it moves through them. Unscheduling deletes a post; its draft stays. Only the demo account's posts
 * end not_sent, in place of being sent.
 */
export const POST_STATUSES = ["scheduled", "publishing", "published", "not_sent", "failed"] as const;

/** The states of a post under way: a draft has at most one such post for each account. */
export const UNDER_WAY_POST_STATUSES = ["scheduled", "publishing"] as const;
