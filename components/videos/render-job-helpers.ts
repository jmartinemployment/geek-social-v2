import type { LiveEventName } from "@/components/LiveProvider";
import type { BadgeTone } from "@/components/ui";
import {
  RENDER_JOB_STATUSES,
  VIDEO_PROJECT_STATUSES,
  type RenderJob,
  type RenderJobStatus,
  type RenderJobType,
  type VideoProjectStatus,
} from "@/lib/geekapi/video/types";

export type RenderJobActionResult =
  | { ok: true; job: RenderJob }
  | { ok: false; error: string; code?: string | null; status?: number };

export interface ProjectMediaPatch {
  status?: VideoProjectStatus;
  longFormMediaId?: string | null;
  localProjectPath?: string | null;
}

export interface JobDisplayItem {
  id: string;
  jobType: RenderJobType;
  videoShortId: string | null;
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

export interface ParsedVideoEvent {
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

export const ACTIVE_JOB_STATUSES = new Set<RenderJobStatus>([
  "queued",
  "claimed",
  "generating_speech",
  "assembling",
  "exporting",
  "uploading",
]);

const KNOWN_JOB_STATUSES = new Set<string>(RENDER_JOB_STATUSES);
const KNOWN_PROJECT_STATUSES = new Set<string>(VIDEO_PROJECT_STATUSES);

export const RENDER_STAGES: ReadonlyArray<{ key: RenderJobStatus; label: string }> = [
  { key: "queued", label: "Queued" },
  { key: "claimed", label: "Claimed" },
  { key: "generating_speech", label: "Speech" },
  { key: "assembling", label: "Assembly" },
  { key: "exporting", label: "Export" },
  { key: "uploading", label: "Upload" },
  { key: "ready", label: "Ready" },
];

export const JOB_TYPE_LABELS: Record<RenderJobType, string> = {
  long_form: "Long-form render",
  re_export: "Re-export",
  short_repurpose: "Short repurpose",
  preview_frame: "Preview frame",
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

export const REFRESH_EVENTS: LiveEventName[] = [
  "JobCompleted",
  "JobFailed",
  "JobCancelled",
  "ProjectUpdated",
  "Resync",
];

export function toDisplayItem(job: RenderJob): JobDisplayItem {
  return {
    id: job.id,
    jobType: job.jobType,
    videoShortId: job.videoShortId ?? null,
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

export function sortJobsNewestFirst(items: JobDisplayItem[]): JobDisplayItem[] {
  return [...items].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
}

export function parseVideoEvent(body: unknown): ParsedVideoEvent | null {
  if (!body || typeof body !== "object") return null;
  const record = body as Record<string, unknown>;
  const str = (value: unknown) => (typeof value === "string" && value.trim() ? value.trim() : null);
  const num = (value: unknown) =>
    typeof value === "number" && Number.isFinite(value)
      ? Math.max(0, Math.min(100, Math.round(value)))
      : null;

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

export function isVideoProjectStatus(value: string | null): value is VideoProjectStatus {
  return value !== null && KNOWN_PROJECT_STATUSES.has(value);
}

export function defaultStatusForEvent(eventName: LiveEventName): RenderJobStatus | null {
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
