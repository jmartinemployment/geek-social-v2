import type { Metadata } from "next";
import { Suspense } from "react";
import { RunScreen } from "@/components/run/RunScreen";
import { PageFrame, ReadFailed, Skeleton } from "@/components/ui";
import { earlierRuns } from "@/lib/earlier-runs";
import { outcome, renderApi, requireWorkspace } from "@/lib/geekapi/server";

export const metadata: Metadata = { title: "Post" };

export default function Post({ searchParams }: PageProps<"/post">) {
  return (
    <Suspense fallback={<div className="p-6"><Skeleton lines={6} /></div>}>
      <PostBody searchParams={searchParams} />
    </Suspense>
  );
}

/**
 * Reads what the run screen's new state offers: the workspace's runs, for "Earlier posts"; the person's projects when the
 * workspace may use the RAG library, and for the project picked, its brief (so an unfinished one is said before the form is filled) and
 * its long-form pages with their addresses (to start from, or for the short pieces to link to); the videos on the media server; and the
 * CTA library, for the ads.
 */
async function PostBody({ searchParams }: { searchParams: PageProps<"/post">["searchParams"] }) {
  const workspace = await requireWorkspace();
  if (!workspace.ok) {
    return (
      <PageFrame title="Post">
        <ReadFailed what="Your workspace" error={workspace.error} />
      </PageFrame>
    );
  }
  const { ragAccess } = workspace.value;

  const query = await searchParams;
  const asked = typeof query.project === "string" && query.project ? query.project : null;
  const projects = ragAccess ? await outcome(() => renderApi.ragProjects()) : null;
  const projectId = asked && projects?.ok && projects.value.some((project) => project.id === asked) ? asked : null;
  const [earlier, brief, pages, sitePages, media, ctas] = await Promise.all([
    outcome(async () => earlierRuns(await renderApi.runs())),
    projectId ? outcome(() => renderApi.ragProject(projectId)) : Promise.resolve(null),
    projectId ? outcome(() => renderApi.ragPages(projectId)) : Promise.resolve(null),
    projectId ? outcome(() => renderApi.sitePages(projectId)) : Promise.resolve(null),
    outcome(() => renderApi.media()),
    outcome(() => renderApi.ctas()),
  ]);

  return (
    <RunScreen
      mode="new"
      earlier={earlier}
      ragAccess={ragAccess}
      demo={workspace.value.workspace.demo}
      projects={projects}
      projectId={projectId}
      brief={brief}
      pages={pages}
      sitePages={sitePages}
      media={media}
      ctas={ctas}
    />
  );
}
