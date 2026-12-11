import { z } from "zod";

export const LISTENING_TRIGGER_KINDS = ["crawl_diff", "scheduled", "manual"] as const;
export type ListeningTriggerKind = (typeof LISTENING_TRIGGER_KINDS)[number];

export const LISTENING_DIGEST_STATUSES = ["completed", "blocked_policy", "no_signals", "failed"] as const;
export type ListeningDigestStatus = (typeof LISTENING_DIGEST_STATUSES)[number];

export const CONTENT_IDEA_URGENCIES = ["breaking", "weekly", "evergreen"] as const;
export type ContentIdeaUrgency = (typeof CONTENT_IDEA_URGENCIES)[number];

export const CONTENT_IDEA_STATUSES = ["new", "queued_for_run", "dismissed", "archived"] as const;
export type ContentIdeaStatus = (typeof CONTENT_IDEA_STATUSES)[number];

export const listeningDigestSchema = z.object({
  id: z.string().min(1),
  workspaceId: z.string().min(1),
  triggerKind: z.enum(LISTENING_TRIGGER_KINDS),
  periodStart: z.string().min(1),
  periodEnd: z.string().min(1),
  inputSignalCount: z.number().int().nonnegative(),
  rawClusterCount: z.number().int().nonnegative(),
  deduplicatedCount: z.number().int().nonnegative(),
  rejectedCount: z.number().int().nonnegative(),
  modelUsed: z.string().nullable(),
  status: z.enum(LISTENING_DIGEST_STATUSES),
  statusReason: z.string().nullable(),
  createdAt: z.string().min(1),
});

export type ListeningDigest = z.infer<typeof listeningDigestSchema>;

export const contentIdeaSchema = z.object({
  id: z.string().min(1),
  workspaceId: z.string().min(1),
  digestId: z.string().nullable(),
  topic: z.string().min(1),
  recommendedAngle: z.string().min(1),
  signalCount: z.number().int().min(1),
  relevanceScore: z.number().min(0).max(1),
  urgency: z.enum(CONTENT_IDEA_URGENCIES),
  evidenceUrls: z.array(z.string()),
  suggestedFormats: z.array(z.string()),
  topicFingerprint: z.string().min(1),
  status: z.enum(CONTENT_IDEA_STATUSES),
  promotedRunId: z.string().nullable(),
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1),
});

export type ContentIdea = z.infer<typeof contentIdeaSchema>;

export const saveListeningDigestResultSchema = z.object({
  digest: listeningDigestSchema,
  ideas: z.array(contentIdeaSchema),
});

export type SaveListeningDigestResult = z.infer<typeof saveListeningDigestResultSchema>;

export const promoteIdeaAnswerSchema = z.object({
  idea: contentIdeaSchema,
  runId: z.string().min(1),
});

export type PromoteIdeaAnswer = z.infer<typeof promoteIdeaAnswerSchema>;

export function ideaUrgencyLabel(urgency: ContentIdeaUrgency): string {
  switch (urgency) {
    case "breaking":
      return "Breaking";
    case "weekly":
      return "Weekly";
    case "evergreen":
      return "Evergreen";
  }
}

export function ideaStatusLabel(status: ContentIdeaStatus): string {
  switch (status) {
    case "new":
      return "New";
    case "queued_for_run":
      return "Sent to Repurposing";
    case "dismissed":
      return "Dismissed";
    case "archived":
      return "Archived";
  }
}

export function ideaFormatLabel(format: string): string {
  switch (format) {
    case "authority_post":
      return "Authority post";
    case "carousel_pdf":
      return "Carousel PDF";
    case "carousel_images":
      return "IG Carousel";
    case "graphic":
      return "Graphic";
    case "short_video":
      return "Short video";
    case "video_script":
      return "Video script";
    default:
      return format;
  }
}

export function digestTriggerLabel(trigger: ListeningTriggerKind): string {
  switch (trigger) {
    case "crawl_diff":
      return "Competitor crawl diff";
    case "scheduled":
      return "Weekly schedule";
    case "manual":
      return "Manual scan";
  }
}

export function digestStatusLabel(status: ListeningDigestStatus): string {
  switch (status) {
    case "completed":
      return "Completed";
    case "blocked_policy":
      return "Held by policy";
    case "no_signals":
      return "No fresh signals";
    case "failed":
      return "Failed";
  }
}

export function formatEvidenceHost(url: string): string {
  try {
    const parsed = new URL(url);
    const path = parsed.pathname === "/" ? "" : parsed.pathname;
    const compact = `${parsed.hostname.replace(/^www\./, "")}${path}`;
    return compact.length > 48 ? `${compact.slice(0, 45)}...` : compact;
  } catch {
    return url;
  }
}
