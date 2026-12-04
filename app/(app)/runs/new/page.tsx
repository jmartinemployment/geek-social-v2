import type { Metadata } from "next";
import { Suspense } from "react";
import { NewRunForm } from "@/app/(app)/runs/new/NewRunForm";
import { PageFrame, ReadFailed, Skeleton } from "@/components/ui";
import { outcome, renderApi, requireWorkspace } from "@/lib/geekapi/server";

export const metadata: Metadata = { title: "New run" };

export default function NewRun({ searchParams }: PageProps<"/runs/new">) {
  return (
    <Suspense fallback={<div className="p-6"><Skeleton lines={6} /></div>}>
      <NewRunBody searchParams={searchParams} />
    </Suspense>
  );
}

/**
 * Reads what the form offers: the person's projects when the workspace may use the RAG library, and for the project picked, its
 * brief (so an unfinished one is said before the form is filled) and its long-form pages; and the videos on the media server.
 */
async function NewRunBody({ searchParams }: { searchParams: PageProps<"/runs/new">["searchParams"] }) {
  const workspace = await requireWorkspace();
  if (!workspace.ok) {
    return (
      <PageFrame title="New run">
        <ReadFailed what="Your workspace" error={workspace.error} />
      </PageFrame>
    );
  }
  const { ragAccess } = workspace.value;

  const query = await searchParams;
  const asked = typeof query.project === "string" && query.project ? query.project : null;
  const projects = ragAccess ? await outcome(() => renderApi.ragProjects()) : null;
  const projectId = asked && projects?.ok && projects.value.some((project) => project.id === asked) ? asked : null;
  const [brief, pages, media] = await Promise.all([
    projectId ? outcome(() => renderApi.ragProject(projectId)) : Promise.resolve(null),
    projectId ? outcome(() => renderApi.ragPages(projectId)) : Promise.resolve(null),
    outcome(() => renderApi.media()),
  ]);

  return <NewRunForm ragAccess={ragAccess} projects={projects} projectId={projectId} brief={brief} pages={pages} media={media} />;
}
