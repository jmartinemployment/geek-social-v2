import type { Metadata } from "next";
import { Suspense } from "react";
import { RunScreen } from "@/components/run/RunScreen";
import { PageFrame, ReadFailed, Skeleton } from "@/components/ui";
import { earlierRuns } from "@/lib/earlier-runs";
import { outcome, renderApi, requireWorkspace } from "@/lib/geekapi/server";
import { kindsOf, runPiecesOf, writesArticle } from "@/lib/run-pieces";

export const metadata: Metadata = { title: "Post" };

/** GeekAPI's largest page of drafts: the newest 200, among which a finished run's graphics are found. */
const DRAFTS_PAGE = 200;

export default function EarlierPost({ params, searchParams }: PageProps<"/post/[id]">) {
  return (
    <Suspense fallback={<Skeleton lines={8} />}>
      <RunBody params={params} searchParams={searchParams} />
    </Suspense>
  );
}

/**
 * Reads what the run screen shows of a run: the run and its log; the workspace's runs, for "Earlier posts"; for a project run,
 * the project's brief and its published pages (the page it starts from or links to); its article when it writes one; the drafts once
 * a run with graphics is complete, for the files they were drawn into; and the CTA library when its ads name a CTA.
 */
async function RunBody({ params, searchParams }: { params: PageProps<"/post/[id]">["params"]; searchParams: PageProps<"/post/[id]">["searchParams"] }) {
  const { id } = await params;
  const query = await searchParams;
  const workspace = await requireWorkspace();
  if (!workspace.ok) {
    return (
      <PageFrame title="Post">
        <ReadFailed what="Your workspace" error={workspace.error} />
      </PageFrame>
    );
  }

  const [read, steps, runs] = await Promise.all([
    outcome(() => renderApi.run(id)),
    outcome(() => renderApi.steps(id, null)),
    outcome(() => renderApi.runs()),
  ]);
  if (!read.ok) {
    return (
      <PageFrame title="Post">
        <ReadFailed what="This run" error={read.error} />
      </PageFrame>
    );
  }
  const run = read.value;
  const projectId = run.sourceType === "rag_project" ? run.ragProjectId : null;
  const pieces = runPiecesOf(run);
  const graphics = pieces.ok && kindsOf(pieces.value).includes("graphic");
  const ctaId = pieces.ok ? pieces.value.ctaId : null;

  const [project, pages, article, drafts, ctas] = await Promise.all([
    projectId ? outcome(() => renderApi.ragProject(projectId)) : Promise.resolve(null),
    projectId ? outcome(() => renderApi.ragPages(projectId)) : Promise.resolve(null),
    writesArticle(run) ? outcome(() => renderApi.article(id)) : Promise.resolve(null),
    run.status === "completed" && graphics ? outcome(() => renderApi.drafts(DRAFTS_PAGE)) : Promise.resolve(null),
    ctaId ? outcome(() => renderApi.ctas()) : Promise.resolve(null),
  ]);

  const n = typeof query.n === "string" && /^\d{1,3}$/.test(query.n) ? Number(query.n) : null;
  return (
    <RunScreen
      mode="run"
      earlier={runs.ok ? { ok: true, value: earlierRuns(runs.value, run) } : runs}
      run={run}
      project={project}
      pages={pages}
      article={article}
      steps={steps}
      drafts={drafts}
      ctas={ctas}
      piece={typeof query.piece === "string" ? query.piece : null}
      n={n}
    />
  );
}
