"use client";

import Image from "next/image";
import { formatDurationMs } from "@/app/(app)/videos/VideosIndexClient";
import { Time } from "@/components/Time";
import { Badge, buttonClass, counted } from "@/components/ui";
import {
  JOB_STATUS_META,
  JOB_TYPE_LABELS,
  RENDER_STAGES,
  type JobDisplayItem,
} from "@/components/videos/render-job-helpers";

export function ActiveRenderJobSection({
  activeJob,
  activeStageIndex,
  editable,
  cancelling,
  onCancel,
}: {
  activeJob: JobDisplayItem;
  activeStageIndex: number;
  editable: boolean;
  cancelling: boolean;
  onCancel: (jobId: string) => void;
}) {
  return (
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
              onClick={() => onCancel(activeJob.id)}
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
  );
}

export function RenderedOutputPreview({
  sourceTitle,
  videoSrc,
  thumbnailSrc,
  durationMs,
  localProjectPath,
  onCopyLocalPath,
}: {
  sourceTitle: string;
  videoSrc: string | null;
  thumbnailSrc: string | null;
  durationMs: number | null;
  localProjectPath: string | null;
  onCopyLocalPath: () => void;
}) {
  if (videoSrc) {
    return (
      <section aria-label="Rendered output preview" className="space-y-4">
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="m-0 font-heading text-sm font-bold text-navy">
                Rendered 16:9 MP4 preview
              </h3>
              {durationMs != null ? (
                <span className="font-mono text-xs text-soft">
                  Duration: {formatDurationMs(durationMs)}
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
                    alt={`Rendered video thumbnail for ${sourceTitle}`}
                    width={640}
                    height={360}
                    unoptimized
                    className="aspect-video h-auto w-full object-cover"
                  />
                </div>
              </div>
            ) : null}

            {localProjectPath ? (
              <LocalProjectPathCard
                path={localProjectPath}
                onCopy={onCopyLocalPath}
                showHint
              />
            ) : null}
          </div>
        </div>
      </section>
    );
  }

  if (localProjectPath) {
    return <LocalProjectPathCard path={localProjectPath} onCopy={onCopyLocalPath} />;
  }

  return null;
}

function LocalProjectPathCard({
  path,
  onCopy,
  showHint = false,
}: {
  path: string;
  onCopy: () => void;
  showHint?: boolean;
}) {
  return (
    <div className="space-y-2 rounded-xl border border-line bg-ground p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="m-0 text-xs font-semibold uppercase tracking-wide text-soft">
          Local Concat project path
        </h4>
        <button type="button" onClick={onCopy} className={buttonClass.secondary}>
          Copy path
        </button>
      </div>
      <code className="block break-all rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-xs text-navy">
        {path}
      </code>
      {showHint ? (
        <p className="m-0 text-xs text-soft">
          Open this folder in Concat to refine cuts, then click Re-export from Local Concat above.
        </p>
      ) : null}
    </div>
  );
}

export function RenderJobHistory({ jobs }: { jobs: JobDisplayItem[] }) {
  if (jobs.length === 0) return null;
  return (
    <section aria-label="Render job history" className="space-y-2 border-t border-line pt-4">
      <h3 className="m-0 text-xs font-semibold uppercase tracking-wide text-soft">
        Job history ({counted(jobs.length, "job")})
      </h3>
      <ul className="divide-y divide-line/80 rounded-xl border border-line bg-white">
        {jobs.slice(0, 8).map((job) => {
          const meta = JOB_STATUS_META[job.status];
          return (
            <li
              key={job.id}
              className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-xs"
            >
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold text-navy">{JOB_TYPE_LABELS[job.jobType]}</span>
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
  );
}
