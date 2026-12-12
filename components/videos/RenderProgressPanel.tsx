"use client";

import Image from "next/image";
import { useCallback, useMemo, useState, useTransition } from "react";
import { useLiveEvent, type LiveEventName } from "@/components/LiveProvider";
import { LiveRefresh } from "@/components/LiveRefresh";
import { Time } from "@/components/Time";
import { useToast } from "@/components/Toaster";
import {
  Badge,
  ErrorNote,
  Notice,
  Panel,
  buttonClass,
  counted,
  type BadgeTone,
} from "@/components/ui";
import { formatDurationMs } from "@/app/(app)/videos/VideosIndexClient";
import { canEditDrafts, roleLabel } from "@/lib/geekapi/team-types";
import {
  RENDER_JOB_STATUSES,
  VIDEO_PROJECT_STATUSES,
  type RenderJob,
  type RenderJobStatus,
  type RenderJobType,
  type VideoProject,
  type VideoProjectStatus,
  type VideoStoryboard,
} from "@/lib/geekapi/video/types";

export type RenderJobActionResult =
  | { ok: true; job: RenderJob }
  | { ok: false; error: string; code?: string | null; status?: number };

export interface ProjectMediaPatch {
  status?: VideoProjectStatus;
  longFormMediaId?: string | null;
  localProjectPath?: string | null;
}

export interface RenderProgressPanelProps {
  project: VideoProject;
  storyboard: VideoStoryboard | null;
  initialJobs: RenderJob[];
  jobsLoadError?: string | null;
  role: string;
  demo?: boolean;
  onRenderLongForm: (projectId: string, scenePadMs?: number) => Promise<RenderJobActionResult>;
  onReExport: (projectId: string) => Promise<RenderJobActionResult>;
  onCancelJob: (projectId: string, jobId: string) => Promise<RenderJobActionResult>;
  onProjectMediaReady?: (patch: ProjectMediaPatch) => void;
  headerActions?: React.ReactNode;
  disableLiveRefresh?: boolean;
}

interface JobDisplayItem {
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

interface ParsedVideoEvent {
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

const ACTIVE_JOB_STATUSES = new Set<RenderJobStatus>([
  "queued",
  "claimed",
  "generating_speech",
  "assembling",
  "exporting",
  "uploading",
]);

const KNOWN_JOB_STATUSES = new Set<string>(RENDER_JOB_STATUSES);
const KNOWN_PROJECT_STATUSES = new Set<string>(VIDEO_PROJECT_STATUSES);

const RENDER_STAGES: ReadonlyArray<{ key: RenderJobStatus; label: string }> = [
  { key: "queued", label: "Queued" },
  { key: "claimed", label: "Claimed" },
  { key: "generating_speech", label: "Speech" },
  { key: "assembling", label: "Assembly" },
  { key: "exporting", label: "Export" },
  { key: "uploading", label: "Upload" },
  { key: "ready", label: "Ready" },
];

const JOB_TYPE_LABELS: Record<RenderJobType, string> = {
  long_form: "Long-form render",
  re_export: "Re-export",
  short_repurpose: "Short repurpose",
  preview_frame: "Preview frame",
};

const JOB_STATUS_META: Record<RenderJobStatus, { label: string; tone: BadgeTone }> = {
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

const REFRESH_EVENTS: LiveEventName[] = [
  "JobCompleted",
  "JobFailed",
  "JobCancelled",
  "ProjectUpdated",
  "Resync",
];

function toDisplayItem(job: RenderJob): JobDisplayItem {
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

function sortJobsNewestFirst(items: JobDisplayItem[]): JobDisplayItem[] {
  return [...items].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
}

function parseVideoEvent(body: unknown): ParsedVideoEvent | null {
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

function isRenderJobStatus(value: string | null): value is RenderJobStatus {
  return value !== null && KNOWN_JOB_STATUSES.has(value);
}

function isVideoProjectStatus(value: string | null): value is VideoProjectStatus {
  return value !== null && KNOWN_PROJECT_STATUSES.has(value);
}

function defaultStatusForEvent(eventName: LiveEventName): RenderJobStatus | null {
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

export function RenderProgressPanel({
  project,
  storyboard,
  initialJobs,
  jobsLoadError = null,
  role,
  demo = false,
  onRenderLongForm,
  onReExport,
  onCancelJob,
  onProjectMediaReady,
  headerActions,
  disableLiveRefresh = false,
}: RenderProgressPanelProps) {
  const editable = canEditDrafts(role);
  const toast = useToast();

  const [jobs, setJobs] = useState<JobDisplayItem[]>(() =>
    sortJobsNewestFirst(initialJobs.map(toDisplayItem)),
  );
  const [liveProject, setLiveProject] = useState<VideoProject>(project);
  const [prevPropJobs, setPrevPropJobs] = useState<RenderJob[]>(initialJobs);
  const [prevPropProject, setPrevPropProject] = useState<VideoProject>(project);
  const [demoServerRefusal, setDemoServerRefusal] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const [queueingRender, startQueueRender] = useTransition();
  const [queueingReExport, startQueueReExport] = useTransition();
  const [cancelling, startCancel] = useTransition();

  if (initialJobs !== prevPropJobs) {
    setPrevPropJobs(initialJobs);
    setJobs(sortJobsNewestFirst(initialJobs.map(toDisplayItem)));
  }

  if (project !== prevPropProject) {
    setPrevPropProject(project);
    setLiveProject(project);
  }

  const applyJobEvent = useCallback(
    (eventName: LiveEventName, rawBody: unknown) => {
      const parsed = parseVideoEvent(rawBody);
      if (!parsed || !parsed.projectId || parsed.projectId !== liveProject.id) return;

      const resolvedStatus: RenderJobStatus | null = isRenderJobStatus(parsed.status)
        ? parsed.status
        : defaultStatusForEvent(eventName);

      const matchedJob = parsed.jobId ? jobs.find((item) => item.id === parsed.jobId) : undefined;
      const isPreviewFrame =
        matchedJob?.jobType === "preview_frame" || parsed.jobType === "preview_frame";

      if (parsed.jobId && resolvedStatus) {
        const nowIso = new Date().toISOString();
        setJobs((prev) => {
          const existingIdx = prev.findIndex((item) => item.id === parsed.jobId);
          if (existingIdx >= 0) {
            const current = prev[existingIdx];
            const updated: JobDisplayItem = {
              ...current,
              status: resolvedStatus,
              progressPct:
                parsed.progressPct !== null
                  ? parsed.progressPct
                  : resolvedStatus === "ready"
                    ? 100
                    : current.progressPct,
              outputMediaId: parsed.outputMediaId ?? current.outputMediaId,
              localProjectPath: parsed.localProjectPath ?? current.localProjectPath,
              errorMessage:
                resolvedStatus === "failed"
                  ? (parsed.errorMessage ?? current.errorMessage)
                  : current.errorMessage,
              updatedAt: nowIso,
              completedAt:
                resolvedStatus === "ready" ||
                resolvedStatus === "failed" ||
                resolvedStatus === "cancelled"
                  ? nowIso
                  : current.completedAt,
            };
            const next = [...prev];
            next[existingIdx] = updated;
            return next;
          }

          const syntheticJobType: RenderJobType =
            parsed.jobType === "preview_frame"
              ? "preview_frame"
              : parsed.jobType === "re_export"
                ? "re_export"
                : parsed.shortId
                  ? "short_repurpose"
                  : "long_form";

          const synthetic: JobDisplayItem = {
            id: parsed.jobId!,
            jobType: syntheticJobType,
            videoShortId: parsed.shortId,
            status: resolvedStatus,
            progressPct:
              parsed.progressPct !== null
                ? parsed.progressPct
                : resolvedStatus === "ready"
                  ? 100
                  : 0,
            outputMediaId: parsed.outputMediaId,
            thumbnailMediaId: null,
            localProjectPath: parsed.localProjectPath,
            errorMessage: parsed.errorMessage,
            createdAt: nowIso,
            updatedAt: nowIso,
            completedAt:
              resolvedStatus === "ready" ||
              resolvedStatus === "failed" ||
              resolvedStatus === "cancelled"
                ? nowIso
                : null,
          };
          return [synthetic, ...prev];
        });
      }

      if (eventName === "JobCompleted" && !parsed.shortId && !isPreviewFrame) {
        const patch: ProjectMediaPatch = {
          status: "rendered",
          ...(parsed.outputMediaId ? { longFormMediaId: parsed.outputMediaId } : {}),
          ...(parsed.localProjectPath ? { localProjectPath: parsed.localProjectPath } : {}),
        };
        setLiveProject((prev) => ({
          ...prev,
          status: "rendered",
          longFormMediaId: parsed.outputMediaId ?? prev.longFormMediaId,
          localProjectPath: parsed.localProjectPath ?? prev.localProjectPath,
        }));
        onProjectMediaReady?.(patch);
      }

      if (eventName === "ProjectUpdated") {
        const nextStatus = isVideoProjectStatus(parsed.status) ? parsed.status : undefined;
        if (nextStatus || parsed.outputMediaId || parsed.localProjectPath) {
          const patch: ProjectMediaPatch = {
            ...(nextStatus ? { status: nextStatus } : {}),
            ...(parsed.outputMediaId ? { longFormMediaId: parsed.outputMediaId } : {}),
            ...(parsed.localProjectPath ? { localProjectPath: parsed.localProjectPath } : {}),
          };
          setLiveProject((prev) => ({
            ...prev,
            ...(nextStatus ? { status: nextStatus } : {}),
            longFormMediaId: parsed.outputMediaId ?? prev.longFormMediaId,
            localProjectPath: parsed.localProjectPath ?? prev.localProjectPath,
          }));
          onProjectMediaReady?.(patch);
        }
      }
    },
    [jobs, liveProject.id, onProjectMediaReady],
  );

  useLiveEvent("JobQueued", (body) => applyJobEvent("JobQueued", body));
  useLiveEvent("JobClaimed", (body) => applyJobEvent("JobClaimed", body));
  useLiveEvent("JobProgress", (body) => applyJobEvent("JobProgress", body));
  useLiveEvent("JobCompleted", (body) => applyJobEvent("JobCompleted", body));
  useLiveEvent("JobFailed", (body) => applyJobEvent("JobFailed", body));
  useLiveEvent("JobCancelled", (body) => applyJobEvent("JobCancelled", body));
  useLiveEvent("ProjectUpdated", (body) => applyJobEvent("ProjectUpdated", body));

  const projectJobs = useMemo(
    () => jobs.filter((job) => job.videoShortId === null && job.jobType !== "preview_frame"),
    [jobs],
  );

  const activeJob = useMemo(
    () => projectJobs.find((job) => ACTIVE_JOB_STATUSES.has(job.status)) ?? null,
    [projectJobs],
  );

  const latestJob = projectJobs[0] ?? null;

  const demoBlocked =
    demo || liveProject.status === "demo_preview_only" || demoServerRefusal;
  const blockerErrorCount = storyboard?.guardrailReport.errorCount ?? 0;
  const hasStoryboard = storyboard !== null;
  const hasLocalProjectPath = Boolean(liveProject.localProjectPath?.trim());
  const busy = queueingRender || queueingReExport || cancelling;

  const renderDisabledReason = useMemo(() => {
    if (demoBlocked) {
      return "Demo workspaces preview sample renders only and cannot queue Mac or VPS render jobs.";
    }
    if (!hasStoryboard) {
      return "Save or generate a storyboard first.";
    }
    if (blockerErrorCount > 0) {
      return "Resolve all blocker guardrail errors before rendering.";
    }
    if (activeJob) {
      return "A render job is already in progress.";
    }
    return null;
  }, [demoBlocked, hasStoryboard, blockerErrorCount, activeJob]);

  const reExportDisabledReason = useMemo(() => {
    if (demoBlocked) {
      return "Demo workspaces preview sample renders only and cannot queue Mac or VPS render jobs.";
    }
    if (!hasLocalProjectPath) {
      return "Complete an initial render to create a local Concat project before re-exporting.";
    }
    if (activeJob) {
      return "Wait for the active render job to finish before re-exporting.";
    }
    return null;
  }, [demoBlocked, hasLocalProjectPath, activeJob]);

  const handleRenderLongForm = () => {
    if (!editable || renderDisabledReason || busy) return;
    startQueueRender(async () => {
      setActionError(null);
      const result = await onRenderLongForm(liveProject.id);
      if (!result.ok) {
        if (result.code === "demo_preview_only") {
          setDemoServerRefusal(true);
        }
        setActionError(result.error);
        return;
      }
      setJobs((prev) => {
        const nextItem = toDisplayItem(result.job);
        const filtered = prev.filter((item) => item.id !== nextItem.id);
        return sortJobsNewestFirst([nextItem, ...filtered]);
      });
      toast.success("Long-form render queued for your render worker.");
    });
  };

  const handleReExport = () => {
    if (!editable || reExportDisabledReason || busy) return;
    startQueueReExport(async () => {
      setActionError(null);
      const result = await onReExport(liveProject.id);
      if (!result.ok) {
        if (result.code === "demo_preview_only") {
          setDemoServerRefusal(true);
        }
        setActionError(result.error);
        return;
      }
      setJobs((prev) => {
        const nextItem = toDisplayItem(result.job);
        const filtered = prev.filter((item) => item.id !== nextItem.id);
        return sortJobsNewestFirst([nextItem, ...filtered]);
      });
      toast.success("Re-export job queued from your local Concat project.");
    });
  };

  const handleCancelJob = (jobId: string) => {
    if (!editable || busy) return;
    startCancel(async () => {
      setActionError(null);
      const result = await onCancelJob(liveProject.id, jobId);
      if (!result.ok) {
        setActionError(result.error);
        return;
      }
      const cancelledItem = toDisplayItem(result.job);
      setJobs((prev) =>
        prev.map((item) => (item.id === cancelledItem.id ? cancelledItem : item)),
      );
      toast.info("Render job cancelled.");
    });
  };

  const handleCopyLocalPath = async () => {
    const pathValue = liveProject.localProjectPath?.trim();
    if (!pathValue) return;
    try {
      if (!navigator.clipboard?.writeText) {
        throw new Error("Clipboard access is unavailable in this browser.");
      }
      await navigator.clipboard.writeText(pathValue);
      toast.success("Copied local Concat project path.");
    } catch {
      toast.error("Could not copy the local project path.");
    }
  };

  const activeStageIndex = activeJob
    ? RENDER_STAGES.findIndex((stage) => stage.key === activeJob.status)
    : -1;

  const videoSrc = liveProject.longFormMediaId
    ? `/api/videos/media/${encodeURIComponent(liveProject.longFormMediaId)}`
    : null;
  const thumbnailSrc = liveProject.thumbnailMediaId
    ? `/api/videos/media/${encodeURIComponent(liveProject.thumbnailMediaId)}`
    : null;

  return (
    <Panel
      title="Render and output"
      actions={
        <div className="flex flex-wrap items-center gap-2">
          {activeJob ? (
            <Badge tone={JOB_STATUS_META[activeJob.status].tone}>
              {JOB_STATUS_META[activeJob.status].label} ({activeJob.progressPct}%)
            </Badge>
          ) : liveProject.longFormMediaId ? (
            <Badge tone="good">MP4 ready</Badge>
          ) : (
            <Badge tone="neutral">Not rendered yet</Badge>
          )}
          {liveProject.durationMs != null ? (
            <Badge tone="neutral">{formatDurationMs(liveProject.durationMs)}</Badge>
          ) : null}
          {headerActions}
        </div>
      }
      help="Render progress streams live from your workspace realtime hub with zero polling."
    >
      {disableLiveRefresh ? null : (
        <LiveRefresh
          events={REFRESH_EVENTS}
          matches={(body) => {
            if (!body || typeof body !== "object" || !("projectId" in body)) return true;
            const parsed = parseVideoEvent(body);
            return Boolean(parsed?.projectId && parsed.projectId === liveProject.id);
          }}
        />
      )}

      <div className="space-y-5">
        {demoBlocked ? (
          <div data-testid="demo-preview-banner">
            <Notice tone="warn">
              Demo workspaces preview sample renders only and cannot queue Mac or VPS render jobs.
            </Notice>
          </div>
        ) : null}

        {!editable ? (
          <Notice tone="info">
            Signed in as {roleLabel(role)} with read-only access. You can monitor live render progress and preview finished media, while editors, admins, and owners queue or cancel render jobs.
          </Notice>
        ) : null}

        {jobsLoadError ? <ErrorNote message={`Render jobs could not be loaded: ${jobsLoadError}`} /> : null}
        {actionError ? <ErrorNote message={actionError} /> : null}

        {editable ? (
          <div className="flex flex-col gap-3 rounded-xl border border-line bg-ground p-4">
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={handleRenderLongForm}
                disabled={Boolean(renderDisabledReason) || busy}
                className={buttonClass.primary}
              >
                {queueingRender ? "Queueing render..." : "Render long-form video"}
              </button>

              <button
                type="button"
                onClick={handleReExport}
                disabled={Boolean(reExportDisabledReason) || busy}
                title={reExportDisabledReason ?? undefined}
                className={buttonClass.secondary}
              >
                {queueingReExport ? "Queueing re-export..." : "Re-export from Local Concat"}
              </button>
            </div>

            {renderDisabledReason ? (
              <p className="m-0 text-xs text-soft">{renderDisabledReason}</p>
            ) : (
              <p className="m-0 text-xs text-soft">
                Queues a 16:9 render job on your Mac or VPS worker using the latest saved storyboard snapshot.
              </p>
            )}

            {!renderDisabledReason && reExportDisabledReason && !demoBlocked ? (
              <p className="m-0 text-xs text-soft">{reExportDisabledReason}</p>
            ) : null}
          </div>
        ) : null}

        {activeJob ? (
          <section
            aria-label="Active render job"
            className="space-y-4 rounded-xl border border-brand-ocean-blue/25 bg-sky-50/40 p-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="m-0 font-heading text-sm font-bold text-navy">
                  {JOB_TYPE_LABELS[activeJob.jobType]}
                </h3>
                <Badge tone={JOB_STATUS_META[activeJob.status].tone}>
                  {JOB_STATUS_META[activeJob.status].label}
                </Badge>
              </div>
              <div className="flex items-center gap-3">
                <span className="font-mono text-xs font-semibold text-navy">
                  {activeJob.progressPct}%
                </span>
                {editable ? (
                  <button
                    type="button"
                    onClick={() => handleCancelJob(activeJob.id)}
                    disabled={cancelling}
                    className={buttonClass.danger}
                  >
                    {cancelling ? "Cancelling..." : "Cancel render"}
                  </button>
                ) : null}
              </div>
            </div>

            <div className="space-y-1.5">
              <div
                role="progressbar"
                aria-label="Render progress"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={activeJob.progressPct}
                className="h-2.5 w-full overflow-hidden rounded-full bg-slate-200"
              >
                <div
                  className="h-full rounded-full bg-orange transition-all duration-300"
                  style={{ width: `${activeJob.progressPct}%` }}
                />
              </div>
            </div>

            <ol
              aria-label="Render stages"
              className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7"
            >
              {RENDER_STAGES.map((stage, idx) => {
                const isComplete = activeStageIndex > idx;
                const isCurrent = activeStageIndex === idx;
                return (
                  <li
                    key={stage.key}
                    data-testid={`render-stage-${stage.key}`}
                    aria-current={isCurrent ? "step" : undefined}
                    className={`rounded-lg border px-2.5 py-2 text-center text-xs font-semibold ${
                      isCurrent
                        ? "border-orange bg-white text-navy ring-2 ring-orange/20"
                        : isComplete
                          ? "border-status-good/30 bg-status-good-bg text-status-good"
                          : "border-line bg-white/80 text-soft"
                    }`}
                  >
                    {stage.label}
                  </li>
                );
              })}
            </ol>
          </section>
        ) : null}

        {!activeJob && latestJob?.status === "failed" ? (
          <ErrorNote
            message={
              latestJob.errorMessage?.trim() ||
              "The most recent render job failed without returning an error detail."
            }
          />
        ) : null}

        {videoSrc ? (
          <section aria-label="Rendered output preview" className="space-y-4">
            <div className="grid gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="m-0 font-heading text-sm font-bold text-navy">
                    Rendered 16:9 MP4 preview
                  </h3>
                  {liveProject.durationMs != null ? (
                    <span className="font-mono text-xs text-soft">
                      Duration: {formatDurationMs(liveProject.durationMs)}
                    </span>
                  ) : null}
                </div>
                <video
                  controls
                  preload="metadata"
                  src={videoSrc}
                  poster={thumbnailSrc ?? undefined}
                  className="aspect-video w-full rounded-xl border border-line bg-slate-950"
                >
                  Your browser does not support embedded MP4 playback.
                </video>
              </div>

              <div className="space-y-4">
                {thumbnailSrc ? (
                  <div className="space-y-2">
                    <h4 className="m-0 text-xs font-semibold uppercase tracking-wide text-soft">
                      Thumbnail preview
                    </h4>
                    <div className="overflow-hidden rounded-xl border border-line bg-ground">
                      <Image
                        src={thumbnailSrc}
                        alt={`Rendered video thumbnail for ${liveProject.sourceTitle}`}
                        width={640}
                        height={360}
                        unoptimized
                        className="aspect-video h-auto w-full object-cover"
                      />
                    </div>
                  </div>
                ) : null}

                {liveProject.localProjectPath ? (
                  <div className="space-y-2 rounded-xl border border-line bg-ground p-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h4 className="m-0 text-xs font-semibold uppercase tracking-wide text-soft">
                        Local Concat project path
                      </h4>
                      <button
                        type="button"
                        onClick={() => void handleCopyLocalPath()}
                        className={buttonClass.secondary}
                      >
                        Copy path
                      </button>
                    </div>
                    <code className="block break-all rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-xs text-navy">
                      {liveProject.localProjectPath}
                    </code>
                    <p className="m-0 text-xs text-soft">
                      Open this folder in Concat to refine cuts, then click Re-export from Local Concat above.
                    </p>
                  </div>
                ) : null}
              </div>
            </div>
          </section>
        ) : liveProject.localProjectPath ? (
          <div className="space-y-2 rounded-xl border border-line bg-ground p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="m-0 text-xs font-semibold uppercase tracking-wide text-soft">
                Local Concat project path
              </h4>
              <button
                type="button"
                onClick={() => void handleCopyLocalPath()}
                className={buttonClass.secondary}
              >
                Copy path
              </button>
            </div>
            <code className="block break-all rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-xs text-navy">
              {liveProject.localProjectPath}
            </code>
          </div>
        ) : null}

        {projectJobs.length > 0 ? (
          <section aria-label="Render job history" className="space-y-2 border-t border-line pt-4">
            <h3 className="m-0 text-xs font-semibold uppercase tracking-wide text-soft">
              Job history ({counted(projectJobs.length, "job")})
            </h3>
            <ul className="divide-y divide-line/80 rounded-xl border border-line bg-white">
              {projectJobs.slice(0, 8).map((job) => {
                const meta = JOB_STATUS_META[job.status];
                return (
                  <li
                    key={job.id}
                    className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-xs"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-navy">
                        {JOB_TYPE_LABELS[job.jobType]}
                      </span>
                      <Badge tone={meta.tone}>{meta.label}</Badge>
                      <span className="font-mono text-soft">{job.progressPct}%</span>
                    </div>
                    <span className="text-soft">
                      <Time value={job.completedAt ?? job.updatedAt ?? job.createdAt} />
                    </span>
                  </li>
                );
              })}
            </ul>
          </section>
        ) : null}
      </div>
    </Panel>
  );
}
