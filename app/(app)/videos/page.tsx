import type { Metadata } from "next";
import { Suspense } from "react";
import {
  createLongFormVideoAction,
  deleteVideoProjectAction,
  searchToolsPagesAction,
} from "@/app/(app)/videos/actions";
import { VideosIndexClient } from "@/app/(app)/videos/VideosIndexClient";
import { PageFrame, ReadFailed, Skeleton } from "@/components/ui";
import { outcome, renderApi, requireWorkspace } from "@/lib/geekapi/server";

export const metadata: Metadata = { title: "Videos" };

export default function VideosPage() {
  return (
    <PageFrame
      title="Videos"
      intro="Turn crawled tool pages into grounded 16:9 YouTube videos, edit storyboards with Brand Brain guardrails, and track local renders live."
    >
      <Suspense fallback={<Skeleton lines={6} />}>
        <VideosIndexBody />
      </Suspense>
    </PageFrame>
  );
}

async function VideosIndexBody() {
  const workspace = await requireWorkspace();
  if (!workspace.ok) return <ReadFailed what="Your workspace" error={workspace.error} />;

  const [projectsRes, toolsPagesRes] = await Promise.all([
    outcome(() => renderApi.videoProjects()),
    outcome(() => renderApi.videoToolsPages({ pathPrefix: "/tools/" })),
  ]);

  if (!projectsRes.ok) return <ReadFailed what="Your video projects" error={projectsRes.error} />;

  const initialToolsPages = toolsPagesRes.ok
    ? toolsPagesRes.value
    : { pathPrefix: "/tools/", totalCount: 0, pages: [] };
  const toolsPagesError = toolsPagesRes.ok ? null : toolsPagesRes.error.message;

  return (
    <VideosIndexClient
      projects={projectsRes.value}
      initialToolsPages={initialToolsPages}
      toolsPagesError={toolsPagesError}
      role={workspace.value.role ?? "owner"}
      demo={workspace.value.workspace.demo}
      onCreateProject={createLongFormVideoAction}
      onDeleteProject={deleteVideoProjectAction}
      onSearchToolsPages={searchToolsPagesAction}
    />
  );
}
