"use client";

import { useCallback, useMemo, useState, useTransition } from "react";
import { formatDurationMs } from "@/app/(app)/videos/VideosIndexClient";
import { useLiveEvent, type LiveEventName } from "@/components/LiveProvider";
import { LiveRefresh } from "@/components/LiveRefresh";
import { useToast } from "@/components/Toaster";
import { Badge, ErrorNote, Notice, Panel, buttonClass } from "@/components/ui";
import {
  ACTIVE_JOB_STATUSES,
  JOB_STATUS_META,
  REFRESH_EVENTS,
  RENDER_STAGES,
  defaultStatusForEvent,
  isRenderJobStatus,
  isVideoProjectStatus,
  parseVideoEvent,
  sortJobsNewestFirst,
  toDisplayItem,
  type JobDisplayItem,
  type ProjectMediaPatch,
  type RenderJobActionResult,
} from "@/components/videos/render-job-helpers";
import {
  ActiveRenderJobSection,
  RenderJobHistory,
  RenderedOutputPreview,
} from "@/components/videos/RenderOutputSection";
import { canEditDrafts, roleLabel } from "@/lib/geekapi/team-types";
import type {
  RenderJob,
  RenderJobStatus,
  RenderJobType,
  VideoProject,
  VideoStoryboard,
} from "@/lib/geekapi/video/types";

export type { ProjectMediaPatch, RenderJobActionResult };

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
        if (result.code === "demo_preview_only") setDemoServerRefusal(true);
        setActionError(result.error);
        return;
      }
      setJobs((prev) => {
        const nextItem = toDisplayItem(result.job);
        return sortJobsNewestFirst([nextItem, ...prev.filter((item) => item.id !== nextItem.id)]);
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
        if (result.code === "demo_preview_only") setDemoServerRefusal(true);
        setActionError(result.error);
        return;
      }
      setJobs((prev) => {
        const nextItem = toDisplayItem(result.job);
        return sortJobsNewestFirst([nextItem, ...prev.filter((item) => item.id !== nextItem.id)]);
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
      setJobs((prev) => prev.map((item) => (item.id === cancelledItem.id ? cancelledItem : item)));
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
          <ActiveRenderJobSection
            activeJob={activeJob}
            activeStageIndex={activeStageIndex}
            editable={editable}
            cancelling={cancelling}
            onCancel={handleCancelJob}
          />
        ) : null}

        {!activeJob && latestJob?.status === "failed" ? (
          <ErrorNote
            message={
              latestJob.errorMessage?.trim() ||
              "The most recent render job failed without returning an error detail."
            }
          />
        ) : null}

        <RenderedOutputPreview
          sourceTitle={liveProject.sourceTitle}
          videoSrc={videoSrc}
          thumbnailSrc={thumbnailSrc}
          durationMs={liveProject.durationMs ?? null}
          localProjectPath={liveProject.localProjectPath ?? null}
          onCopyLocalPath={() => void handleCopyLocalPath()}
        />

        <RenderJobHistory jobs={projectJobs} />
      </div>
    </Panel>
  );
}
