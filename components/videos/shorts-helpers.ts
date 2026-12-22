import type { LiveEventName } from "@/components/LiveProvider";
import type { BadgeTone } from "@/components/ui";
import {
  RENDER_JOB_STATUSES,
  VIDEO_SHORT_STATUSES,
  type RenderJob,
  type RenderJobStatus,
  type VideoShort,
  type VideoShortCropMode,
  type VideoShortStatus,
} from "@/lib/geekapi/video/types";

export const CAPTION_STYLE_OPTIONS = [
  { value: "word_highlight", label: "Word highlight" },
  { value: "bold_boxed", label: "Bold boxed" },
  { value: "clean_lower_third", label: "Clean lower third" },
  { value: "none", label: "None" },
] as const;

export const NATIVE_CROP_OPTIONS: ReadonlyArray<{ value: VideoShortCropMode; label: string }> = [
  { value: "native_vertical", label: "Native vertical (9:16)" },
];

export const VIDEO_CROP_OPTIONS: ReadonlyArray<{ value: VideoShortCropMode; label: string }> = [
  { value: "center_reframe", label: "Center reframe" },
  { value: "branded_split", label: "Branded split" },
];

export const SHORT_STATUS_META: Record<VideoShortStatus, { label: string; tone: BadgeTone }> = {
  planned: { label: "Planned", tone: "neutral" },
  queued: { label: "Queued", tone: "warn" },
  rendering: { label: "Rendering", tone: "busy" },
  rendered: { label: "Rendered", tone: "good" },
  source_changed: { label: "Source changed", tone: "warn" },
  failed: { label: "Failed", tone: "bad" },
};

export const JOB_STATUS_META: Record<RenderJobStatus, { label: string; tone: BadgeTone }> = {
  queued: { label: "Queued", tone: "warn" },
  claimed: { label: "Claimed", tone: "busy" },
  generating_speech: { label: "Generating speech", tone: "busy" },
  assembling: { label: "Assembling", tone: "busy" },
  exporting: { label: "Exporting", tone: "busy" },
  uploading: { label: "Uploading", tone: "busy" },
  ready: { label: "Ready", tone: "good" },
  failed: { label: "Failed", tone: "bad" },
  cancelled: { label: "Cancelled", tone: "neutral" },
};

export const ACTIVE_JOB_STATUSES = new Set<RenderJobStatus>([
  "queued",
  "claimed",
  "generating_speech",
  "assembling",
  "exporting",
  "uploading",
]);

const KNOWN_JOB_STATUSES = new Set<string>(RENDER_JOB_STATUSES);
const KNOWN_SHORT_STATUSES = new Set<string>(VIDEO_SHORT_STATUSES);

export const DEFAULT_SCENE_PAD_MS = 300;
export const MIN_SCENE_PAD_MS = 0;
export const MAX_SCENE_PAD_MS = 60000;

const EM_DASH_PATTERN = /\u2014/;
const EN_DASH_PATTERN = /\u2013/;
const ABBREVIATED_BUSINESS_PATTERN = /\bsmbs?\b/i;

export interface ShortFormDraft {
  title: string;
  hookText: string;
  sceneIds: string[];
  cropMode: VideoShortCropMode;
  captionStyle: string;
  ctaText: string;
  baseUpdatedAt: string;
  dirty: boolean;
}

export interface ShortJobDisplay {
  id: string;
  videoShortId: string;
  status: RenderJobStatus;
  progressPct: number;
  outputMediaId: string | null;
  thumbnailMediaId: string | null;
  localProjectPath: string | null;
  errorMessage: string | null;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
}

export interface ParsedShortEvent {
  projectId: string | null;
  shortId: string | null;
  jobId: string | null;
  jobType: string | null;
  status: string | null;
  progressPct: number | null;
  outputMediaId: string | null;
  localProjectPath: string | null;
  errorMessage: string | null;
}

export function toShortDraft(short: VideoShort): ShortFormDraft {
  return {
    title: short.title,
    hookText: short.hookText,
    sceneIds: [...short.sceneIds],
    cropMode: short.cropMode,
    captionStyle: short.captionStyle || "word_highlight",
    ctaText: short.ctaText ?? "",
    baseUpdatedAt: short.updatedAt,
    dirty: false,
  };
}

export function buildDraftMap(
  shorts: VideoShort[],
  previous?: Record<string, ShortFormDraft>,
): Record<string, ShortFormDraft> {
  const next: Record<string, ShortFormDraft> = {};
  for (const short of shorts) {
    const existing = previous?.[short.id];
    next[short.id] = existing?.dirty ? existing : toShortDraft(short);
  }
  return next;
}

export function toShortJobDisplay(job: RenderJob): ShortJobDisplay | null {
  if (!job.videoShortId || job.jobType === "preview_frame") return null;
  return {
    id: job.id,
    videoShortId: job.videoShortId,
    status: job.status,
    progressPct: job.progressPct,
    outputMediaId: job.outputMediaId ?? null,
    thumbnailMediaId: job.thumbnailMediaId ?? null,
    localProjectPath: job.localProjectPath ?? null,
    errorMessage: job.errorMessage ?? null,
    createdAt: job.createdAt,
    updatedAt: job.updatedAt,
    completedAt: job.completedAt ?? null,
  };
}

export function sortJobsNewestFirst(items: ShortJobDisplay[]): ShortJobDisplay[] {
  return [...items].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
}

export function parseShortEvent(body: unknown): ParsedShortEvent | null {
  if (!body || typeof body !== "object") return null;
  const record = body as Record<string, unknown>;
  const str = (value: unknown) => (typeof value === "string" && value.trim() ? value.trim() : null);
  const num = (value: unknown) =>
    typeof value === "number" && Number.isFinite(value) ? Math.max(0, Math.min(100, Math.round(value))) : null;

  return {
    projectId: str(record.projectId),
    shortId: str(record.shortId),
    jobId: str(record.jobId),
    jobType: str(record.jobType),
    status: str(record.status),
    progressPct: num(record.progressPct),
    outputMediaId: str(record.outputMediaId),
    localProjectPath: str(record.localProjectPath),
    errorMessage: str(record.errorMessage),
  };
}

export function isRenderJobStatus(value: string | null): value is RenderJobStatus {
  return value !== null && KNOWN_JOB_STATUSES.has(value);
}

export function isVideoShortStatus(value: string | null): value is VideoShortStatus {
  return value !== null && KNOWN_SHORT_STATUSES.has(value);
}

export function defaultJobStatusForEvent(eventName: LiveEventName): RenderJobStatus | null {
  switch (eventName) {
    case "JobQueued":
      return "queued";
    case "JobClaimed":
      return "claimed";
    case "JobCompleted":
      return "ready";
    case "JobFailed":
      return "failed";
    case "JobCancelled":
      return "cancelled";
    default:
      return null;
  }
}

export function clampScenePadMs(raw: string | undefined): number {
  if (raw === undefined || raw.trim() === "") return DEFAULT_SCENE_PAD_MS;
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed)) return DEFAULT_SCENE_PAD_MS;
  return Math.max(MIN_SCENE_PAD_MS, Math.min(MAX_SCENE_PAD_MS, parsed));
}

export function detectCopyHints(values: string[]): string[] {
  let hasEmDash = false;
  let hasEnDash = false;
  let hasAbbreviation = false;

  for (const value of values) {
    if (EM_DASH_PATTERN.test(value)) hasEmDash = true;
    if (EN_DASH_PATTERN.test(value)) hasEnDash = true;
    if (ABBREVIATED_BUSINESS_PATTERN.test(value)) hasAbbreviation = true;
  }

  const hints: string[] = [];
  if (hasEmDash) {
    hints.push("Avoid em dashes in Short copy. Use commas, colons, or separate sentences instead.");
  }
  if (hasEnDash) {
    hints.push("Avoid en dashes in Short copy. Use hyphens or full words instead.");
  }
  if (hasAbbreviation) {
    hints.push('Write "small businesses" in full rather than using the abbreviation.');
  }
  return hints;
}

export function mergePlannedShorts(
  existing: VideoShort[],
  incoming: VideoShort[],
  replaceExistingPlanned: boolean,
): VideoShort[] {
  const incomingIds = new Set(incoming.map((item) => item.id));
  const kept = existing.filter((item) => {
    if (incomingIds.has(item.id)) return false;
    if (replaceExistingPlanned && item.status === "planned") return false;
    return true;
  });
  return [...kept, ...incoming];
}
