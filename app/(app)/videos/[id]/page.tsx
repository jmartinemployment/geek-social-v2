import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import {
  cancelRenderJobAction,
  createShortDraftsAction,
  createYouTubeDraftAction,
  deleteShortAction,
  generateSceneVisualAction,
  generateStoryboardAction,
  generateThumbnailAction,
  planShortsAction,
  reExportVideoAction,
  reloadStoryboardAction,
  renderLongFormAction,
  renderShortAction,
  saveStoryboardAction,
  updateShortAction,
} from "@/app/(app)/videos/[id]/actions";
import { ButtonLink, PageFrame, ReadFailed, Skeleton } from "@/components/ui";
import { VideoStudioClient } from "@/components/videos/VideoStudioClient";
import { outcome, renderApi, requireWorkspace } from "@/lib/geekapi/server";

export const metadata: Metadata = { title: "Video studio" };

export default function VideoProjectStudioPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <PageFrame
      title="Video studio"
      intro="Generate grounded 16:9 storyboards, plan and render native 9:16 Shorts, monitor live render progress, and prepare publishing drafts."
      actions={
        <ButtonLink href="/videos" tone="secondary">
          Back to videos
        </ButtonLink>
      }
    >
      <Suspense fallback={<Skeleton lines={8} />}>
        <VideoProjectStudioBody params={params} />
      </Suspense>
    </PageFrame>
  );
}

async function VideoProjectStudioBody({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const workspace = await requireWorkspace();
  if (!workspace.ok) return <ReadFailed what="Your workspace" error={workspace.error} />;

  const [projectRes, storyboardRes, jobsRes, shortsRes, brandRes, mediaRes] = await Promise.all([
    outcome(() => renderApi.videoProject(id)),
    outcome(() => renderApi.videoStoryboard(id)),
    outcome(() => renderApi.videoProjectJobs(id)),
    outcome(() => renderApi.videoShorts(id)),
    outcome(() => renderApi.videoBrand()),
    outcome(() => renderApi.media()),
  ]);

  if (!projectRes.ok) {
    if (projectRes.error.status === 404 || projectRes.error.code === "not_found") {
      notFound();
    }
    return <ReadFailed what="This video project" error={projectRes.error} />;
  }

  const storyboardNotFound =
    !storyboardRes.ok &&
    (storyboardRes.error.status === 404 || storyboardRes.error.code === "not_found");
  const initialStoryboard = storyboardRes.ok ? storyboardRes.value : null;
  const storyboardLoadError =
    storyboardRes.ok || storyboardNotFound ? null : storyboardRes.error.message;

  const initialJobs = jobsRes.ok ? jobsRes.value : [];
  const jobsLoadError = jobsRes.ok ? null : jobsRes.error.message;

  const initialShorts = shortsRes.ok ? shortsRes.value : [];
  const shortsLoadError = shortsRes.ok ? null : shortsRes.error.message;

  const brand = brandRes.ok ? brandRes.value : null;
  const workspaceMedia = mediaRes.ok
    ? mediaRes.value.media.filter(
        (item) =>
          item.contentType.startsWith("image/") || item.contentType.startsWith("video/"),
      )
    : [];

  return (
    <VideoStudioClient
      initialProject={projectRes.value}
      initialStoryboard={initialStoryboard}
      initialJobs={initialJobs}
      initialShorts={initialShorts}
      brand={brand}
      workspaceMedia={workspaceMedia}
      role={workspace.value.role ?? "owner"}
      demo={workspace.value.workspace.demo}
      storyboardLoadError={storyboardLoadError}
      jobsLoadError={jobsLoadError}
      shortsLoadError={shortsLoadError}
      onGenerateStoryboard={generateStoryboardAction}
      onSaveStoryboard={saveStoryboardAction}
      onReloadStoryboard={reloadStoryboardAction}
      onGenerateSceneVisual={generateSceneVisualAction}
      onGenerateThumbnail={generateThumbnailAction}
      onRenderLongForm={renderLongFormAction}
      onReExport={reExportVideoAction}
      onCancelJob={cancelRenderJobAction}
      onCreateYouTubeDraft={createYouTubeDraftAction}
      onPlanShorts={planShortsAction}
      onUpdateShort={updateShortAction}
      onDeleteShort={deleteShortAction}
      onRenderShort={renderShortAction}
      onCreateShortDrafts={createShortDraftsAction}
    />
  );
}
