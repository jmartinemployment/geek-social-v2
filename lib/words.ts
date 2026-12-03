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

export const workflowStatusWords = lookup(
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
    planner_insertion: "Adding drafts to the planner",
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

export const stepLogStatusWords = lookup(
  {
    started: "Running",
    succeeded: "Finished",
    failed: "Failed",
  },
  "log status",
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

export const heldPostStatusWords = lookup(
  {
    draft: "Draft",
    scheduled: "Scheduled",
    publishing: "Publishing",
    published: "Published",
    failed: "Failed",
  },
  "status",
);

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

/** The planner's columns, in the order a post moves through them. */
export const HELD_POST_STATUSES = ["draft", "scheduled", "publishing", "published", "failed"] as const;
