import type { Metadata } from "next";
import { Suspense } from "react";
import { RunLive } from "@/components/run/RunLive";
import { BriefColumn, OutColumn, PiecesColumn, ProjectColumn, type RunScreen } from "@/components/run/RunColumns";
import { articleOf, readRunOutputs } from "@/components/run/RunOutputs";
import { PageFrame, ReadFailed, Skeleton, Workspace } from "@/components/ui";
import type { Read } from "@/lib/geekapi/runs/outputs";
import { runName } from "@/lib/geekapi/runs/names";
import type { RagPage } from "@/lib/geekapi/runs/types";
import { outcome, renderApi, requireWorkspace } from "@/lib/geekapi/server";

export const metadata: Metadata = { title: "Run" };

export default function Run({ params, searchParams }: PageProps<"/runs/[id]">) {
  return (
    <Suspense fallback={<Skeleton lines={8} />}>
      <RunBody params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function RunBody({ params, searchParams }: { params: PageProps<"/runs/[id]">["params"]; searchParams: PageProps<"/runs/[id]">["searchParams"] }) {
  const { id } = await params;
  const query = await searchParams;
  const workspace = await requireWorkspace();
  if (!workspace.ok) {
    return (
      <PageFrame title="Run">
        <ReadFailed what="Your workspace" error={workspace.error} />
      </PageFrame>
    );
  }

  const [read, steps] = await Promise.all([outcome(() => renderApi.run(id)), outcome(() => renderApi.steps(id, null))]);
  if (!read.ok) {
    return (
      <PageFrame title="Run">
        <ReadFailed what="This run" error={read.error} />
      </PageFrame>
    );
  }
  const run = read.value;
  const projectId = run.sourceType === "rag_project" ? run.ragProjectId : null;
  const pageId = run.ragPageId;

  const [project, pages, article] = await Promise.all([
    projectId ? outcome(() => renderApi.ragProject(projectId)) : Promise.resolve(null),
    projectId && pageId ? outcome(() => renderApi.ragPages(projectId)) : Promise.resolve(null),
    // A run from a published page writes no article; any other may have one once its pieces are written.
    pageId ? Promise.resolve(null) : outcome(() => renderApi.article(id)),
  ]);

  let startPage: Read<RagPage> | null = null;
  if (pages) {
    if (!pages.ok) startPage = { ok: false, error: `The page this run started from could not be read: ${pages.error.message}` };
    else {
      const found = pages.value.find((page) => page.id === pageId);
      startPage = found
        ? { ok: true, value: found }
        : { ok: false, error: "The page this run started from is no longer one of the project's long-form pages in Content Creator." };
    }
  }

  const screen: RunScreen = {
    run,
    project,
    startPage,
    outputs: readRunOutputs(run),
    article: articleOf(article),
    steps,
    picked: typeof query.piece === "string" ? query.piece : null,
  };

  return (
    <Workspace>
      <h1 className="sr-only">{runName(run)}</h1>
      <RunLive runId={run.id} status={run.status} currentStep={run.currentStep} />
      <div className="flex flex-col lg:flex-row">
        <ProjectColumn screen={screen} />
        <BriefColumn screen={screen} />
        <PiecesColumn screen={screen} />
        <OutColumn screen={screen} />
      </div>
    </Workspace>
  );
}
