import { z } from "zod";

/**
 * Zod schemas and TypeScript types for GeekAPI's `/api/geek-video/*` routes (camelCase JSON).
 * Shared between server API callers and client UI components (no server-only imports).
 */

export const VIDEO_SOURCE_TYPES = [
  "site_page",
  "rag_project",
  "script",
  "uploaded_video",
  "news_article",
] as const;
export const videoSourceTypeSchema = z.enum(VIDEO_SOURCE_TYPES);
export type VideoSourceType = z.infer<typeof videoSourceTypeSchema>;

export const VIDEO_CONTENT_ANGLES = ["tool_overview", "problem", "prize", "news"] as const;
export const videoContentAngleSchema = z.enum(VIDEO_CONTENT_ANGLES);
export type VideoContentAngle = z.infer<typeof videoContentAngleSchema>;

export const VIDEO_PROJECT_STATUSES = [
  "draft",
  "scripting",
  "storyboard_ready",
  "queued",
  "rendering",
  "rendered",
  "failed",
  "demo_preview_only",
] as const;
export const videoProjectStatusSchema = z.enum(VIDEO_PROJECT_STATUSES);
export type VideoProjectStatus = z.infer<typeof videoProjectStatusSchema>;

export const VIDEO_ASPECT_RATIOS = ["16:9", "9:16", "1:1", "4:5"] as const;
export const videoAspectRatioSchema = z.enum(VIDEO_ASPECT_RATIOS);
export type VideoAspectRatio = z.infer<typeof videoAspectRatioSchema>;

export const VIDEO_VISUAL_PRESETS = [
  "logo_intro",
  "mascot_explainer",
  "feature_callout",
  "comparison_card",
  "cta_outro",
] as const;
export const videoVisualPresetSchema = z.enum(VIDEO_VISUAL_PRESETS);
export type VideoVisualPreset = z.infer<typeof videoVisualPresetSchema>;

export const VIDEO_SHORT_SOURCE_MODES = ["native_scenes", "video_crop"] as const;
export const videoShortSourceModeSchema = z.enum(VIDEO_SHORT_SOURCE_MODES);
export type VideoShortSourceMode = z.infer<typeof videoShortSourceModeSchema>;

export const VIDEO_SHORT_CROP_MODES = [
  "native_vertical",
  "center_reframe",
  "branded_split",
] as const;
export const videoShortCropModeSchema = z.enum(VIDEO_SHORT_CROP_MODES);
export type VideoShortCropMode = z.infer<typeof videoShortCropModeSchema>;

export const VIDEO_SHORT_STATUSES = [
  "planned",
  "queued",
  "rendering",
  "rendered",
  "source_changed",
  "failed",
] as const;
export const videoShortStatusSchema = z.enum(VIDEO_SHORT_STATUSES);
export type VideoShortStatus = z.infer<typeof videoShortStatusSchema>;

export const RENDER_JOB_TYPES = [
  "long_form",
  "short_repurpose",
  "re_export",
  "preview_frame",
] as const;
export const renderJobTypeSchema = z.enum(RENDER_JOB_TYPES);
export type RenderJobType = z.infer<typeof renderJobTypeSchema>;

export const RENDER_JOB_STATUSES = [
  "queued",
  "claimed",
  "generating_speech",
  "assembling",
  "exporting",
  "uploading",
  "ready",
  "failed",
  "cancelled",
] as const;
export const renderJobStatusSchema = z.enum(RENDER_JOB_STATUSES);
export type RenderJobStatus = z.infer<typeof renderJobStatusSchema>;

export const YOUTUBE_PRIVACY_VALUES = ["public", "unlisted", "private"] as const;
export const youTubePrivacySchema = z.enum(YOUTUBE_PRIVACY_VALUES);
export type YouTubePrivacy = z.infer<typeof youTubePrivacySchema>;

export const SHORT_DRAFT_PLATFORMS = [
  "linkedin",
  "facebook",
  "instagram",
  "google_business",
] as const;
export const shortDraftPlatformSchema = z.enum(SHORT_DRAFT_PLATFORMS);
export type ShortDraftPlatform = z.infer<typeof shortDraftPlatformSchema>;

export const VISUAL_IMAGE_PROVIDERS = ["openai", "google-imagen", "ideogram"] as const;
export const visualImageProviderSchema = z.enum(VISUAL_IMAGE_PROVIDERS);
export type VisualImageProvider = z.infer<typeof visualImageProviderSchema>;

const uuidStringSchema = z.string().min(1);
const isoTimestampSchema = z
  .string()
  .min(1)
  .refine((value) => !Number.isNaN(Date.parse(value)), "Must be a valid ISO-8601 timestamp.");

// ----- Response DTO Schemas -----

export const themeTokensSchema = z.object({
  canvasColor: z.string().nullable().optional(),
  accentColor: z.string().nullable().optional(),
  accentHoverColor: z.string().nullable().optional(),
  headingFont: z.string().nullable().optional(),
  bodyFont: z.string().nullable().optional(),
  footerText: z.string().nullable().optional(),
});
export type ThemeTokens = z.infer<typeof themeTokensSchema>;

export const tenantBrandSchema = z.object({
  workspaceId: uuidStringSchema,
  slug: z.string().min(1),
  customDomain: z.string().nullable().optional(),
  appName: z.string(),
  logoMediaId: uuidStringSchema.nullable().optional(),
  faviconMediaId: uuidStringSchema.nullable().optional(),
  watermarkMediaId: uuidStringSchema.nullable().optional(),
  themeTokens: themeTokensSchema,
  defaultVoiceId: z.string().min(1),
  defaultFps: z.number().int().positive(),
  defaultResolution: z.string().min(1),
  brandAssets: z.record(z.string(), z.string()),
  updatedAt: isoTimestampSchema,
});
export type TenantBrand = z.infer<typeof tenantBrandSchema>;

export const videoToolsPageSchema = z.object({
  ragProjectId: uuidStringSchema,
  runId: uuidStringSchema,
  sitePageId: uuidStringSchema,
  url: z.string().min(1),
  title: z.string(),
  section: z.string(),
  crawledAt: isoTimestampSchema.nullable().optional(),
});
export type VideoToolsPage = z.infer<typeof videoToolsPageSchema>;

export const toolsPagesResponseSchema = z.object({
  pathPrefix: z.string().min(1),
  totalCount: z.number().int().nonnegative(),
  pages: z.array(videoToolsPageSchema),
});
export type ToolsPagesResponse = z.infer<typeof toolsPagesResponseSchema>;

export const videoProjectSchema = z.object({
  id: uuidStringSchema,
  workspaceId: uuidStringSchema,
  sourceType: videoSourceTypeSchema,
  ragProjectId: uuidStringSchema.nullable().optional(),
  sourcePageId: z.string().nullable().optional(),
  sourceUrl: z.string().nullable().optional(),
  sourceTitle: z.string(),
  contentAngle: videoContentAngleSchema,
  status: videoProjectStatusSchema,
  version: z.number().int().nonnegative(),
  longFormMediaId: uuidStringSchema.nullable().optional(),
  thumbnailMediaId: uuidStringSchema.nullable().optional(),
  durationMs: z.number().int().nonnegative().nullable().optional(),
  localProjectPath: z.string().nullable().optional(),
  youTubeDraftId: uuidStringSchema.nullable().optional(),
  youTubePostId: uuidStringSchema.nullable().optional(),
  youTubeUrl: z.string().nullable().optional(),
  createdByUserId: uuidStringSchema.nullable().optional(),
  createdAt: isoTimestampSchema,
  updatedAt: isoTimestampSchema,
});
export type VideoProject = z.infer<typeof videoProjectSchema>;

export const guardrailIssueSchema = z.object({
  field: z.string(),
  severity: z.string().min(1),
  code: z.string().min(1),
  message: z.string(),
  ruleId: uuidStringSchema.nullable().optional(),
  suggestion: z.string().nullable().optional(),
});
export type GuardrailIssue = z.infer<typeof guardrailIssueSchema>;

export const guardrailReportSchema = z.object({
  passed: z.boolean(),
  errorCount: z.number().int().nonnegative(),
  warningCount: z.number().int().nonnegative(),
  issues: z.array(guardrailIssueSchema),
});
export type GuardrailReport = z.infer<typeof guardrailReportSchema>;

export const videoSceneLayerSchema = z.object({
  kind: z.string().min(1),
  assetSlot: z.string().nullable().optional(),
  mediaId: uuidStringSchema.nullable().optional(),
  text: z.string().nullable().optional(),
  props: z.unknown().nullable().optional(),
});
export type VideoSceneLayer = z.infer<typeof videoSceneLayerSchema>;

export const videoSceneSchema = z.object({
  sceneId: z.string().min(1),
  chapterTitle: z.string(),
  narrationText: z.string(),
  visualPreset: videoVisualPresetSchema,
  layers: z.array(videoSceneLayerSchema).nullable().optional(),
  titleOverlay: z.string().nullable().optional(),
  generatedVisualMediaId: uuidStringSchema.nullable().optional(),
  shortCandidate: z.boolean().optional(),
  shortHookHint: z.string().nullable().optional(),
  estimatedDurationMs: z.number().int().nonnegative().nullable().optional(),
});
export type VideoScene = z.infer<typeof videoSceneSchema>;

export const videoStoryboardSchema = z.object({
  id: uuidStringSchema,
  workspaceId: uuidStringSchema,
  videoProjectId: uuidStringSchema,
  title: z.string(),
  description: z.string(),
  tags: z.array(z.string()),
  voiceId: z.string().min(1),
  canvasColor: z.string().min(1),
  aspectRatio: videoAspectRatioSchema,
  fps: z.number().int().positive(),
  scenes: z.array(videoSceneSchema),
  guardrailReport: guardrailReportSchema,
  version: z.number().int().nonnegative(),
  updatedAt: isoTimestampSchema,
});
export type VideoStoryboard = z.infer<typeof videoStoryboardSchema>;

export const videoShortSchema = z.object({
  id: uuidStringSchema,
  workspaceId: uuidStringSchema,
  videoProjectId: uuidStringSchema,
  title: z.string(),
  hookText: z.string(),
  sourceMode: videoShortSourceModeSchema,
  sceneIds: z.array(z.string()),
  startMs: z.number().int().nonnegative().nullable().optional(),
  endMs: z.number().int().nonnegative().nullable().optional(),
  cropMode: videoShortCropModeSchema,
  captionStyle: z.string(),
  ctaText: z.string().nullable().optional(),
  localProjectPath: z.string().nullable().optional(),
  outputMediaId: uuidStringSchema.nullable().optional(),
  thumbnailMediaId: uuidStringSchema.nullable().optional(),
  status: videoShortStatusSchema,
  createdAt: isoTimestampSchema,
  updatedAt: isoTimestampSchema,
});
export type VideoShort = z.infer<typeof videoShortSchema>;

export const plannedShortsResultSchema = z.object({
  projectId: uuidStringSchema,
  aspectRatio: videoAspectRatioSchema,
  scenePadMs: z.number().int().nonnegative(),
  shorts: z.array(videoShortSchema),
});
export type PlannedShortsResult = z.infer<typeof plannedShortsResultSchema>;

export const renderSpecSchema = z.object({
  jobId: uuidStringSchema,
  workspaceId: uuidStringSchema,
  videoProjectId: uuidStringSchema,
  videoShortId: uuidStringSchema.nullable().optional(),
  jobType: renderJobTypeSchema,
  voiceId: z.string().min(1),
  canvasColor: z.string().min(1),
  aspectRatio: videoAspectRatioSchema,
  fps: z.number().int().positive(),
  resolution: z.string().min(1),
  scenePadMs: z.number().int().nonnegative(),
  scenes: z.array(videoSceneSchema).nullable().optional(),
  brandAssets: z.record(z.string(), z.string()).nullable().optional(),
  captionStyle: z.string().nullable().optional(),
  ctaText: z.string().nullable().optional(),
  hookText: z.string().nullable().optional(),
  localProjectPath: z.string().nullable().optional(),
  sourceMediaId: uuidStringSchema.nullable().optional(),
  startMs: z.number().int().nonnegative().nullable().optional(),
  endMs: z.number().int().nonnegative().nullable().optional(),
  cropMode: z.string().nullable().optional(),
  appName: z.string().nullable().optional(),
  logoMediaId: uuidStringSchema.nullable().optional(),
  watermarkMediaId: uuidStringSchema.nullable().optional(),
});
export type RenderSpec = z.infer<typeof renderSpecSchema>;

export const renderJobSchema = z.object({
  id: uuidStringSchema,
  workspaceId: uuidStringSchema,
  videoProjectId: uuidStringSchema,
  videoShortId: uuidStringSchema.nullable().optional(),
  jobType: renderJobTypeSchema,
  renderSpec: renderSpecSchema,
  status: renderJobStatusSchema,
  progressPct: z.number().int().min(0).max(100),
  workerId: z.string().nullable().optional(),
  leaseExpiresAt: isoTimestampSchema.nullable().optional(),
  localProjectPath: z.string().nullable().optional(),
  outputMediaId: uuidStringSchema.nullable().optional(),
  thumbnailMediaId: uuidStringSchema.nullable().optional(),
  errorMessage: z.string().nullable().optional(),
  createdAt: isoTimestampSchema,
  updatedAt: isoTimestampSchema,
  completedAt: isoTimestampSchema.nullable().optional(),
});
export type RenderJob = z.infer<typeof renderJobSchema>;

export const videoDraftSchema = z.object({
  id: uuidStringSchema,
  workspaceId: uuidStringSchema,
  runId: uuidStringSchema.nullable().optional(),
  method: z.string(),
  platform: z.string().min(1),
  postType: z.string().min(1),
  title: z.string().nullable().optional(),
  bodyText: z.string(),
  mediaId: uuidStringSchema.nullable().optional(),
  carouselSlides: z.unknown().nullable().optional(),
  hashtags: z.unknown().nullable().optional(),
  createdAt: isoTimestampSchema,
  updatedAt: isoTimestampSchema,
  linkUrl: z.string().nullable().optional(),
  graphic: z.unknown().nullable().optional(),
  pictureMediaId: uuidStringSchema.nullable().optional(),
  reviewState: z.string().optional(),
  reviewedAt: isoTimestampSchema.nullable().optional(),
  plannedFor: z.string().nullable().optional(),
  postKind: z.string().nullable().optional(),
  campaign: z.string().nullable().optional(),
  variant: z.string().nullable().optional(),
  callout: z.string().nullable().optional(),
  tool: z.string().nullable().optional(),
  useCase: z.string().nullable().optional(),
  plannedAt: isoTimestampSchema.nullable().optional(),
  publishState: z.string().nullable().optional(),
  publishAt: isoTimestampSchema.nullable().optional(),
  postId: uuidStringSchema.nullable().optional(),
  publishNote: z.string().nullable().optional(),
  writtenFor: z.string().nullable().optional(),
  validationReport: z.unknown().nullable().optional(),
  validationContentHash: z.string().nullable().optional(),
  carouselSpecJson: z.unknown().nullable().optional(),
  renderPreflightJson: z.unknown().nullable().optional(),
  sourceVideoProjectId: uuidStringSchema.nullable().optional(),
  awaitingYouTubeUrl: z.boolean().optional(),
});
export type VideoDraft = z.infer<typeof videoDraftSchema>;

export const videoLiveTicketSchema = z.object({
  ticket: z.string().min(1),
  hubPath: z.string().min(1),
  expiresInSeconds: z.number().int().positive(),
});
export type VideoLiveTicket = z.infer<typeof videoLiveTicketSchema>;

export const videoMediaFetchUrlSchema = z.object({
  mediaId: uuidStringSchema,
  url: z.string().min(1),
  expiresAt: isoTimestampSchema,
});
export type VideoMediaFetchUrl = z.infer<typeof videoMediaFetchUrlSchema>;

export const generatedSceneVisualSchema = z.object({
  projectId: uuidStringSchema,
  sceneId: z.string().min(1),
  mediaId: uuidStringSchema,
  contentType: z.string().min(1),
  provider: z.string().min(1),
  storyboardVersion: z.number().int().nonnegative(),
  updatedAt: isoTimestampSchema,
});
export type GeneratedSceneVisual = z.infer<typeof generatedSceneVisualSchema>;

export const generatedThumbnailSchema = z.object({
  projectId: uuidStringSchema,
  thumbnailMediaId: uuidStringSchema,
  contentType: z.string().min(1),
  provider: z.string().min(1),
  projectVersion: z.number().int().nonnegative(),
  updatedAt: isoTimestampSchema,
});
export type GeneratedThumbnail = z.infer<typeof generatedThumbnailSchema>;

// ----- Request Input Types -----

export interface UpsertTenantBrandInput {
  slug: string;
  appName: string;
  customDomain?: string | null;
  logoMediaId?: string | null;
  faviconMediaId?: string | null;
  watermarkMediaId?: string | null;
  themeTokens?: ThemeTokens | null;
  defaultVoiceId?: string | null;
  defaultFps?: number | null;
  defaultResolution?: string | null;
  brandAssets?: Record<string, string> | null;
}

export interface ListToolsPagesInput {
  pathPrefix?: string;
  ragProjectId?: string;
  search?: string;
}

export interface CreateVideoProjectInput {
  sourceType: VideoSourceType;
  sourceTitle: string;
  contentAngle?: VideoContentAngle;
  ragProjectId?: string | null;
  sourcePageId?: string | null;
  sourceUrl?: string | null;
  longFormMediaId?: string | null;
  durationMs?: number | null;
}

export interface UpdateVideoProjectInput {
  expectedVersion: number;
  sourceTitle?: string | null;
  sourceUrl?: string | null;
  contentAngle?: VideoContentAngle | null;
  status?: VideoProjectStatus | null;
  longFormMediaId?: string | null;
  thumbnailMediaId?: string | null;
  durationMs?: number | null;
  localProjectPath?: string | null;
  youTubeDraftId?: string | null;
  youTubePostId?: string | null;
  youTubeUrl?: string | null;
}

export interface UpsertVideoStoryboardInput {
  expectedVersion: number;
  title: string;
  description: string;
  tags?: string[];
  voiceId?: string;
  canvasColor?: string;
  aspectRatio?: VideoAspectRatio;
  fps?: number;
  scenes?: VideoScene[];
  projectStatus?: VideoProjectStatus;
}

export interface RenderLongFormVideoInput {
  scenePadMs?: number;
}

export interface PlanVideoShortsInput {
  sceneGroups?: string[][];
  captionStyle?: string;
  ctaText?: string | null;
  replaceExistingPlanned?: boolean;
}

export interface UpdateVideoShortInput {
  title?: string | null;
  hookText?: string | null;
  sceneIds?: string[] | null;
  startMs?: number | null;
  endMs?: number | null;
  cropMode?: VideoShortCropMode | null;
  captionStyle?: string | null;
  ctaText?: string | null;
  status?: VideoShortStatus | null;
  expectedVersion?: string | null;
  expectedUpdatedAt?: string | null;
}

export interface RenderVideoShortInput {
  scenePadMs?: number;
}

export interface CreateYouTubeDraftInput {
  privacy: YouTubePrivacy;
  madeForKids: boolean;
  alteredContent: boolean;
  title?: string;
  description?: string;
  tags?: string[];
  thumbnailMediaId?: string;
}

export interface CreateShortDraftsInput {
  platforms?: ShortDraftPlatform[];
  ctaText?: string;
  captions?: Partial<Record<ShortDraftPlatform, string>>;
}

export interface GenerateSceneVisualInput {
  prompt?: string;
  overlayTitle?: string;
  overlaySubtitle?: string;
  provider?: VisualImageProvider;
  useMascotReference?: boolean;
  referenceMediaId?: string;
}

export interface GenerateThumbnailInput {
  prompt?: string;
  overlayTitle?: string;
  overlaySubtitle?: string;
  provider?: VisualImageProvider;
  useMascotReference?: boolean;
  referenceMediaId?: string;
}
