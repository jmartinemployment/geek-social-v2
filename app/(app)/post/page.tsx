import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { PostComposer } from "@/components/planner/PostComposer";
import { RunScreen } from "@/components/run/RunScreen";
import { PageFrame, Panel, ReadFailed, Skeleton } from "@/components/ui";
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

function ModeTabs({ mode }: { mode: "compose" | "repurpose" }) {
  return (
    <div className="flex items-center gap-1 border-b border-line bg-white px-6 pt-3">
      <Link
        href="/post"
        aria-current={mode === "compose" ? "page" : undefined}
        className={`border-b-2 px-4 py-2.5 text-sm font-semibold transition-colors ${
          mode === "compose"
            ? "border-orange text-navy"
            : "border-transparent text-soft hover:border-slate-300 hover:text-navy"
        }`}
      >
        Create post
      </Link>
      <Link
        href="/post?mode=repurpose"
        aria-current={mode === "repurpose" ? "page" : undefined}
        className={`border-b-2 px-4 py-2.5 text-sm font-semibold transition-colors ${
          mode === "repurpose"
            ? "border-orange text-navy"
            : "border-transparent text-soft hover:border-slate-300 hover:text-navy"
        }`}
      >
        AI Repurpose
      </Link>
    </div>
  );
}

/**
 * Two-tab /post workspace:
 * - Default ("Create post"): direct multi-platform manual composer with visual media picker, Post now, Schedule, and Save draft.
 * - ?mode=repurpose (or ?project=...): multi-agent AI repurposing workflow (RunScreen).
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
  const askedProject = typeof query.project === "string" && query.project ? query.project : null;
  const mode: "compose" | "repurpose" =
    query.mode === "repurpose" || askedProject !== null ? "repurpose" : "compose";

  if (mode === "compose") {
    const [accountsOutcome, mediaOutcome, queuesOutcome] = await Promise.all([
      outcome(() => renderApi.accounts()),
      outcome(() => renderApi.media()),
      outcome(() => renderApi.smartQueues()),
    ]);
    const accounts = accountsOutcome.ok ? accountsOutcome.value.accounts : null;
    const mediaFiles = mediaOutcome.ok ? mediaOutcome.value.media : [];
    const smartQueues = queuesOutcome.ok ? queuesOutcome.value.map((entry) => entry.queue) : [];

    return (
      <div className="flex min-h-full flex-col">
        <ModeTabs mode="compose" />
        <PageFrame
          title="Create post"
          intro="Write your post, attach an uploaded image, video, PDF, or multi-image carousel, and publish immediately, schedule, or add to a Smart Queue."
        >
          <Panel title="Compose">
            <PostComposer mode="inline" accounts={accounts} mediaFiles={mediaFiles} smartQueues={smartQueues} />
          </Panel>
        </PageFrame>
      </div>
    );
  }

  const projects = ragAccess ? await outcome(() => renderApi.ragProjects()) : null;
  const projectId = askedProject && projects?.ok && projects.value.some((project) => project.id === askedProject) ? askedProject : null;
  const [earlier, brief, pages, sitePages, media, ctas] = await Promise.all([
    outcome(async () => earlierRuns(await renderApi.runs())),
    projectId ? outcome(() => renderApi.ragProject(projectId)) : Promise.resolve(null),
    projectId ? outcome(() => renderApi.ragPages(projectId)) : Promise.resolve(null),
    projectId ? outcome(() => renderApi.sitePages(projectId)) : Promise.resolve(null),
    outcome(() => renderApi.media()),
    outcome(() => renderApi.ctas()),
  ]);

  return (
    <div className="flex min-h-full flex-col">
      <ModeTabs mode="repurpose" />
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
    </div>
  );
}
