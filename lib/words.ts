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
    planner_insertion: "Making the carousel PDF and adding the drafts",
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

export const postTypeWords = lookup(
  {
    article: "Article",
    authority_post: "LinkedIn post",
    carousel_pdf: "LinkedIn carousel",
    short_video: "Short",
    short_script: "Video script",
  },
  "post type",
);

export const platformWords = lookup(
  {
    linkedin: "LinkedIn",
    youtube: "YouTube",
    facebook: "Facebook",
    instagram: "Instagram",
  },
  "platform",
);

/** The kinds of account GeekAPI connects (SocialAccountPlatforms). */
export const accountPlatformWords = lookup(
  {
    facebook: "Facebook Page",
    instagram: "Instagram account",
    linkedin_organization: "LinkedIn Page",
    linkedin_member: "LinkedIn profile",
    youtube: "YouTube channel",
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
