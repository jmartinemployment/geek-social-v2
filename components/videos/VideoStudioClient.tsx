"use client";

import { useState } from "react";
import { Panel } from "@/components/ui";
import {
  RenderProgressPanel,
  type ProjectMediaPatch,
  type RenderJobActionResult,
} from "@/components/videos/RenderProgressPanel";
import {
  StoryboardEditor,
  type GenerateStoryboardResult,
  type ReloadStoryboardResult,
  type SaveStoryboardResult,
} from "@/components/videos/StoryboardEditor";
import {
  YouTubeDraftModal,
  type CreateYouTubeDraftActionResult,
} from "@/components/videos/YouTubeDraftModal";
import type { MediaItem } from "@/lib/geekapi/runs/types";
import type {
  CreateYouTubeDraftInput,
  RenderJob,
  TenantBrand,
  UpsertVideoStoryboardInput,
  VideoProject,
  VideoStoryboard,
} from "@/lib/geekapi/video/types";

export interface VideoStudioClientProps {
  initialProject: VideoProject;
  initialStoryboard: VideoStoryboard | null;
  initialJobs: RenderJob[];
  brand: TenantBrand | null;
  workspaceMedia: MediaItem[];
  role: string;
  demo: boolean;
  storyboardLoadError: string | null;
  jobsLoadError: string | null;
  onGenerateStoryboard: (projectId: string) => Promise<GenerateStoryboardResult>;
  onSaveStoryboard: (
    projectId: string,
    payload: UpsertVideoStoryboardInput,
  ) => Promise<SaveStoryboardResult>;
  onReloadStoryboard: (projectId: string) => Promise<ReloadStoryboardResult>;
  onRenderLongForm: (projectId: string, scenePadMs?: number) => Promise<RenderJobActionResult>;
  onReExport: (projectId: string) => Promise<RenderJobActionResult>;
  onCancelJob: (projectId: string, jobId: string) => Promise<RenderJobActionResult>;
  onCreateYouTubeDraft: (
    projectId: string,
    input: CreateYouTubeDraftInput,
  ) => Promise<CreateYouTubeDraftActionResult>;
}

/**
 * Coordinates live studio state between StoryboardEditor, RenderProgressPanel, and
 * YouTubeDraftModal so saving a storyboard immediately updates render guardrail gates
 * and finishing a render immediately unlocks YouTube draft creation.
 */
export function VideoStudioClient({
  initialProject,
  initialStoryboard,
  initialJobs,
  brand,
  workspaceMedia,
  role,
  demo,
  storyboardLoadError,
  jobsLoadError,
  onGenerateStoryboard,
  onSaveStoryboard,
  onReloadStoryboard,
  onRenderLongForm,
  onReExport,
  onCancelJob,
  onCreateYouTubeDraft,
}: VideoStudioClientProps) {
  const [project, setProject] = useState<VideoProject>(initialProject);
  const [storyboard, setStoryboard] = useState<VideoStoryboard | null>(initialStoryboard);
  const [prevPropProject, setPrevPropProject] = useState<VideoProject>(initialProject);
  const [prevPropStoryboard, setPrevPropStoryboard] = useState<VideoStoryboard | null>(
    initialStoryboard,
  );

  if (initialProject !== prevPropProject) {
    setPrevPropProject(initialProject);
    setProject(initialProject);
  }

  if (initialStoryboard !== prevPropStoryboard) {
    setPrevPropStoryboard(initialStoryboard);
    setStoryboard(initialStoryboard);
  }

  const handleProjectMediaReady = (patch: ProjectMediaPatch) => {
    setProject((prev) => ({
      ...prev,
      ...(patch.status ? { status: patch.status } : {}),
      ...(patch.longFormMediaId !== undefined ? { longFormMediaId: patch.longFormMediaId } : {}),
      ...(patch.localProjectPath !== undefined ? { localProjectPath: patch.localProjectPath } : {}),
    }));
  };

  return (
    <div className="space-y-6">
      <RenderProgressPanel
        project={project}
        storyboard={storyboard}
        initialJobs={initialJobs}
        jobsLoadError={jobsLoadError}
        role={role}
        demo={demo}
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
        storyboardLoadError={storyboardLoadError}
        onGenerateStoryboard={onGenerateStoryboard}
        onSaveStoryboard={onSaveStoryboard}
        onReloadStoryboard={onReloadStoryboard}
        onStoryboardChange={setStoryboard}
      />
    </div>
  );
}
