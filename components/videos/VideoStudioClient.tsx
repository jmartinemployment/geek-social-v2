"use client";

import { useMemo, useState } from "react";
import type { LiveEventName } from "@/components/LiveProvider";
import { LiveRefresh } from "@/components/LiveRefresh";
import { Badge, Panel } from "@/components/ui";
import {
  RenderProgressPanel,
  type ProjectMediaPatch,
  type RenderJobActionResult,
} from "@/components/videos/RenderProgressPanel";
import {
  ShortsStudioPanel,
  type CreateShortDraftsActionResult,
  type DeleteShortActionResult,
  type PlanShortsActionResult,
  type UpdateShortActionResult,
} from "@/components/videos/ShortsStudioPanel";
import {
  StoryboardEditor,
  type GenerateSceneVisualResult,
  type GenerateStoryboardResult,
  type GenerateThumbnailResult,
  type ReloadStoryboardResult,
  type SaveStoryboardResult,
} from "@/components/videos/StoryboardEditor";
import {
  YouTubeDraftModal,
  type CreateYouTubeDraftActionResult,
} from "@/components/videos/YouTubeDraftModal";
import type { MediaItem } from "@/lib/geekapi/runs/types";
import type {
  CreateShortDraftsInput,
  CreateYouTubeDraftInput,
  GenerateSceneVisualInput,
  GenerateThumbnailInput,
  PlanVideoShortsInput,
  RenderJob,
  TenantBrand,
  UpdateVideoShortInput,
  UpsertVideoStoryboardInput,
  VideoProject,
  VideoShort,
  VideoStoryboard,
} from "@/lib/geekapi/video/types";

export interface VideoStudioClientProps {
  initialProject: VideoProject;
  initialStoryboard: VideoStoryboard | null;
  initialJobs: RenderJob[];
  initialShorts: VideoShort[];
  brand: TenantBrand | null;
  workspaceMedia: MediaItem[];
  role: string;
  demo: boolean;
  storyboardLoadError: string | null;
  jobsLoadError: string | null;
  shortsLoadError: string | null;
  onGenerateStoryboard: (projectId: string) => Promise<GenerateStoryboardResult>;
  onSaveStoryboard: (
    projectId: string,
    payload: UpsertVideoStoryboardInput,
  ) => Promise<SaveStoryboardResult>;
  onReloadStoryboard: (projectId: string) => Promise<ReloadStoryboardResult>;
  onGenerateSceneVisual?: (
    projectId: string,
    sceneId: string,
    input?: GenerateSceneVisualInput,
  ) => Promise<GenerateSceneVisualResult>;
  onGenerateThumbnail?: (
    projectId: string,
    input?: GenerateThumbnailInput,
  ) => Promise<GenerateThumbnailResult>;
  onRenderLongForm: (projectId: string, scenePadMs?: number) => Promise<RenderJobActionResult>;
  onReExport: (projectId: string) => Promise<RenderJobActionResult>;
  onCancelJob: (projectId: string, jobId: string) => Promise<RenderJobActionResult>;
  onCreateYouTubeDraft: (
    projectId: string,
    input: CreateYouTubeDraftInput,
  ) => Promise<CreateYouTubeDraftActionResult>;
  onPlanShorts: (
    projectId: string,
    input?: PlanVideoShortsInput,
  ) => Promise<PlanShortsActionResult>;
  onUpdateShort: (
    projectId: string,
    shortId: string,
    input: UpdateVideoShortInput,
  ) => Promise<UpdateShortActionResult>;
  onDeleteShort: (
    projectId: string,
    shortId: string,
  ) => Promise<DeleteShortActionResult>;
  onRenderShort: (
    projectId: string,
    shortId: string,
    scenePadMs?: number,
  ) => Promise<RenderJobActionResult>;
  onCreateShortDrafts: (
    projectId: string,
    shortId: string,
    input?: CreateShortDraftsInput,
  ) => Promise<CreateShortDraftsActionResult>;
  renderSendToPlannerButton?: (short: VideoShort) => React.ReactNode;
}

type StudioTab = "long_form" | "shorts";

const STUDIO_REFRESH_EVENTS: LiveEventName[] = [
  "StoryboardUpdated",
  "ProjectUpdated",
  "ProjectRemoved",
  "JobCompleted",
  "JobFailed",
  "JobCancelled",
  "ShortsPlanned",
  "ShortUpdated",
  "ShortRemoved",
  "Resync",
];

/**
 * Coordinates live studio state across Long-Form Studio (RenderProgressPanel,
 * YouTubeDraftModal, StoryboardEditor) and Shorts Studio (ShortsStudioPanel) so saving
 * a storyboard updates render guardrail gates, finishing a render unlocks publishing,
 * and switching tabs preserves unsaved edits.
 */
export function VideoStudioClient({
  initialProject,
  initialStoryboard,
  initialJobs,
  initialShorts,
  brand,
  workspaceMedia,
  role,
  demo,
  storyboardLoadError,
  jobsLoadError,
  shortsLoadError,
  onGenerateStoryboard,
  onSaveStoryboard,
  onReloadStoryboard,
  onGenerateSceneVisual,
  onGenerateThumbnail,
  onRenderLongForm,
  onReExport,
  onCancelJob,
  onCreateYouTubeDraft,
  onPlanShorts,
  onUpdateShort,
  onDeleteShort,
  onRenderShort,
  onCreateShortDrafts,
  renderSendToPlannerButton,
}: VideoStudioClientProps) {
  const [activeTab, setActiveTab] = useState<StudioTab>("long_form");
  const [project, setProject] = useState<VideoProject>(initialProject);
  const [storyboard, setStoryboard] = useState<VideoStoryboard | null>(initialStoryboard);
  const [shorts, setShorts] = useState<VideoShort[]>(initialShorts);
  const [hasDirtyShorts, setHasDirtyShorts] = useState(false);

  const [prevPropProject, setPrevPropProject] = useState<VideoProject>(initialProject);
  const [prevPropStoryboard, setPrevPropStoryboard] = useState<VideoStoryboard | null>(
    initialStoryboard,
  );
  const [prevPropShorts, setPrevPropShorts] = useState<VideoShort[]>(initialShorts);

  if (initialProject !== prevPropProject) {
    setPrevPropProject(initialProject);
    if (!(initialProject.version < project.version)) {
      setProject(initialProject);
    }
  }

  if (initialStoryboard !== prevPropStoryboard) {
    setPrevPropStoryboard(initialStoryboard);
    if (
      !(storyboard && initialStoryboard && initialStoryboard.version < storyboard.version) &&
      !(storyboard && initialStoryboard === null && storyboardLoadError)
    ) {
      setStoryboard(initialStoryboard);
    }
  }

  if (initialShorts !== prevPropShorts) {
    setPrevPropShorts(initialShorts);
    if (!(shorts.length > 0 && initialShorts.length === 0 && shortsLoadError)) {
      setShorts(initialShorts);
    }
  }

  const handleProjectMediaReady = (patch: ProjectMediaPatch) => {
    setProject((prev) => ({
      ...prev,
      ...(patch.status ? { status: patch.status } : {}),
      ...(patch.longFormMediaId !== undefined ? { longFormMediaId: patch.longFormMediaId } : {}),
      ...(patch.localProjectPath !== undefined ? { localProjectPath: patch.localProjectPath } : {}),
    }));
  };

  const handleThumbnailGenerated = (thumbnailMediaId: string, projectVersion?: number) => {
    setProject((prev) => ({
      ...prev,
      thumbnailMediaId,
      ...(projectVersion !== undefined ? { version: Math.max(prev.version, projectVersion) } : {}),
    }));
  };

  const renderedShortCount = useMemo(
    () =>
      shorts.filter(
        (short) => Boolean(short.outputMediaId) && short.status !== "source_changed",
      ).length,
    [shorts],
  );
  const sourceChangedShortCount = useMemo(
    () => shorts.filter((short) => short.status === "source_changed").length,
    [shorts],
  );

  const handleTabKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
      event.preventDefault();
      setActiveTab((prev) => (prev === "long_form" ? "shorts" : "long_form"));
    } else if (event.key === "Home") {
      event.preventDefault();
      setActiveTab("long_form");
    } else if (event.key === "End") {
      event.preventDefault();
      setActiveTab("shorts");
    }
  };

  return (
    <div className="space-y-6">
      <LiveRefresh
        events={STUDIO_REFRESH_EVENTS}
        matches={(body) => {
          if (!body || typeof body !== "object" || !("projectId" in body)) return true;
          const incomingId = (body as { projectId?: unknown }).projectId;
          return typeof incomingId === "string" && incomingId === project.id;
        }}
      />

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-white px-3 py-2.5 shadow-xs">
        <div
          role="tablist"
          aria-label="Video studio workspace sections"
          onKeyDown={handleTabKeyDown}
          className="flex flex-wrap items-center gap-2"
        >
          <button
            id="studio-tab-long-form"
            type="button"
            role="tab"
            aria-selected={activeTab === "long_form"}
            aria-controls="studio-panel-long-form"
            tabIndex={activeTab === "long_form" ? 0 : -1}
            onClick={() => setActiveTab("long_form")}
            className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange/35 ${
              activeTab === "long_form"
                ? "bg-navy text-white shadow-2xs"
                : "text-navy hover:bg-ground"
            }`}
          >
            Long-Form Studio
          </button>

          <button
            id="studio-tab-shorts"
            type="button"
            role="tab"
            aria-selected={activeTab === "shorts"}
            aria-controls="studio-panel-shorts"
            tabIndex={activeTab === "shorts" ? 0 : -1}
            onClick={() => setActiveTab("shorts")}
            className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange/35 ${
              activeTab === "shorts"
                ? "bg-navy text-white shadow-2xs"
                : "text-navy hover:bg-ground"
            }`}
          >
            <span>Shorts ({shorts.length})</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {renderedShortCount > 0 ? (
            <Badge tone="good">{renderedShortCount} rendered</Badge>
          ) : null}
          {sourceChangedShortCount > 0 ? (
            <Badge tone="warn">
              {sourceChangedShortCount} {sourceChangedShortCount === 1 ? "Short needs" : "Shorts need"} re-render
            </Badge>
          ) : null}
          {hasDirtyShorts ? <Badge tone="warn">Unsaved Short edits</Badge> : null}
        </div>
      </div>

      <div
        id="studio-panel-long-form"
        role="tabpanel"
        aria-labelledby="studio-tab-long-form"
        hidden={activeTab !== "long_form"}
        className={activeTab === "long_form" ? "space-y-6" : "hidden"}
      >
        <RenderProgressPanel
          project={project}
          storyboard={storyboard}
          initialJobs={initialJobs}
          jobsLoadError={jobsLoadError}
          role={role}
          demo={demo}
          disableLiveRefresh
          onRenderLongForm={onRenderLongForm}
          onReExport={onReExport}
          onCancelJob={onCancelJob}
          onProjectMediaReady={handleProjectMediaReady}
        />

        <Panel
          title="YouTube long-form publishing"
          help="Explicit privacy, audience, and altered-content disclosures are required before creating a YouTube draft."
        >
          <YouTubeDraftModal
            project={project}
            storyboard={storyboard}
            role={role}
            demo={demo}
            onCreateYouTubeDraft={onCreateYouTubeDraft}
            onDraftCreated={(draft) => {
              setProject((prev) => ({ ...prev, youTubeDraftId: draft.id }));
            }}
          />
        </Panel>

        <StoryboardEditor
          project={project}
          initialStoryboard={storyboard}
          brand={brand}
          workspaceMedia={workspaceMedia}
          role={role}
          demo={demo}
          disableLiveRefresh
          storyboardLoadError={storyboardLoadError}
          onGenerateStoryboard={onGenerateStoryboard}
          onSaveStoryboard={onSaveStoryboard}
          onReloadStoryboard={onReloadStoryboard}
          onGenerateSceneVisual={onGenerateSceneVisual}
          onGenerateThumbnail={onGenerateThumbnail}
          onStoryboardChange={setStoryboard}
          onThumbnailGenerated={handleThumbnailGenerated}
        />
      </div>

      <div
        id="studio-panel-shorts"
        role="tabpanel"
        aria-labelledby="studio-tab-shorts"
        hidden={activeTab !== "shorts"}
        className={activeTab === "shorts" ? "space-y-6" : "hidden"}
      >
        <ShortsStudioPanel
          project={project}
          storyboard={storyboard}
          initialShorts={initialShorts}
          initialJobs={initialJobs}
          jobsLoadError={jobsLoadError}
          shortsLoadError={shortsLoadError}
          role={role}
          demo={demo}
          onPlanShorts={onPlanShorts}
          onUpdateShort={onUpdateShort}
          onDeleteShort={onDeleteShort}
          onRenderShort={onRenderShort}
          onCancelJob={onCancelJob}
          onCreateShortDrafts={onCreateShortDrafts}
          renderSendToPlannerButton={renderSendToPlannerButton}
          onShortsChange={setShorts}
          onDirtyChange={setHasDirtyShorts}
        />
      </div>
    </div>
  );
}
