import type { Metadata } from "next";
import { Suspense } from "react";
import { RunLive } from "@/components/run/RunLive";
import { RunOutputs } from "@/components/run/RunOutputs";
import { Timeline } from "@/components/run/Timeline";
import { RunStatus } from "@/components/run-status";
import { Time } from "@/components/Time";
import { ErrorNote, PageFrame, Panel, ReadFailed, Skeleton } from "@/components/ui";
import { runName } from "@/lib/repurposing/names";
import { outcome, renderApi, requireTenant } from "@/lib/repurposing/server";
import { sourceTypeWords, stepWords } from "@/lib/words";

export const metadata: Metadata = { title: "Run" };

export default function Run({ params }: PageProps<"/repurpose/[id]">) {
  return (
    <Suspense
      fallback={
        <PageFrame title="Run">
          <Skeleton lines={8} />
        </PageFrame>
      }
    >
      <RunBody params={params} />
    </Suspense>
  );
}

async function RunBody({ params }: { params: PageProps<"/repurpose/[id]">["params"] }) {
  const { id } = await params;
  const tenant = await requireTenant();
  if (!tenant.ok) {
    return (
      <PageFrame title="Run">
        <ReadFailed what="Your workspace" error={tenant.error} />
      </PageFrame>
    );
  }

  const [workflow, logs] = await Promise.all([outcome(() => renderApi.workflow(id)), outcome(() => renderApi.stepLogs(id, null))]);
  if (!workflow.ok) {
    return (
      <PageFrame title="Run">
        <ReadFailed what="This run" error={workflow.error} />
      </PageFrame>
    );
  }
  const run = workflow.value;
  // A run from a published page writes no article; any other may have one once its pieces are written.
  const article = run.ragPageId ? null : await outcome(() => renderApi.article(id));

  return (
    <PageFrame
      title={runName(run)}
      intro={
        <span className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <span>{sourceTypeWords(run.sourceType)}</span>
          <span>
            Started <Time value={run.createdAt} />
          </span>
          <RunStatus status={run.status} step={run.currentStep} />
        </span>
      }
    >
      <RunLive workflowId={run.id} status={run.status} currentStep={run.currentStep} />
      {run.status === "failed" ? (
        <ErrorNote
          message={`The run failed${run.failureStep ? ` at "${stepWords(run.failureStep)}"` : ""}: ${run.errorMessage ?? "GeekAPI recorded no reason."}`}
        />
      ) : null}
      <Panel title="What the agents did">
        {logs.ok ? <Timeline workflowId={run.id} initial={logs.value} /> : <ReadFailed what="The run's timeline" error={logs.error} />}
      </Panel>
      <RunOutputs workflow={run} article={article} />
    </PageFrame>
  );
}
