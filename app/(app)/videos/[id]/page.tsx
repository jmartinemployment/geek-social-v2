import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import {
  generateStoryboardAction,
  reloadStoryboardAction,
  saveStoryboardAction,
} from "@/app/(app)/videos/[id]/actions";
import { ButtonLink, PageFrame, ReadFailed, Skeleton } from "@/components/ui";
import { StoryboardEditor } from "@/components/videos/StoryboardEditor";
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
      intro="Generate and edit grounded 16:9 storyboards with save-time Brand Brain guardrails and optimistic concurrency."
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

  const [projectRes, storyboardRes, brandRes, mediaRes] = await Promise.all([
    outcome(() => renderApi.videoProject(id)),
    outcome(() => renderApi.videoStoryboard(id)),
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

  const brand = brandRes.ok ? brandRes.value : null;
  const workspaceMedia = mediaRes.ok
    ? mediaRes.value.media.filter(
        (item) =>
          item.contentType.startsWith("image/") || item.contentType.startsWith("video/"),
      )
    : [];

  return (
    <div className="space-y-6">
      <StoryboardEditor
        project={projectRes.value}
        initialStoryboard={initialStoryboard}
        brand={brand}
        workspaceMedia={workspaceMedia}
        role={workspace.value.role ?? "owner"}
        demo={workspace.value.workspace.demo}
        storyboardLoadError={storyboardLoadError}
        onGenerateStoryboard={generateStoryboardAction}
        onSaveStoryboard={saveStoryboardAction}
        onReloadStoryboard={reloadStoryboardAction}
      />
    </div>
  );
}
