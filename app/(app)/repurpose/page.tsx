import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { LiveRefresh } from "@/components/LiveRefresh";
import { RunStatus } from "@/components/run-status";
import { Time } from "@/components/Time";
import { ButtonLink, Notice, PageFrame, Panel, ReadFailed, Skeleton } from "@/components/ui";
import { outcome, renderApi, requireTenant } from "@/lib/repurposing/server";
import { runName } from "@/lib/repurposing/names";
import { sourceTypeWords } from "@/lib/words";

export const metadata: Metadata = { title: "Runs" };

export default function Runs() {
  return (
    <PageFrame
      title="Runs"
      intro="Each run turns one source into its pieces. Open one to watch its agents work."
      actions={<ButtonLink href="/repurpose/new">New run</ButtonLink>}
    >
      <Panel>
        <Suspense fallback={<Skeleton lines={5} />}>
          <RunList />
        </Suspense>
      </Panel>
    </PageFrame>
  );
}

async function RunList() {
  const tenant = await requireTenant();
  if (!tenant.ok) return <ReadFailed what="Your workspace" error={tenant.error} />;
  const runs = await outcome(() => renderApi.workflows());
  if (!runs.ok) return <ReadFailed what="Your runs" error={runs.error} />;

  return (
    <>
      <LiveRefresh events={["WorkflowProgressUpdated"]} />
      {runs.value.length === 0 ? (
        <Notice tone="info">
          No runs yet. <Link href="/repurpose/new" className="font-semibold underline">Start your first one.</Link>
        </Notice>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[40rem] text-left text-sm">
            <thead className="border-b border-border text-xs uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="py-2 pr-4 font-semibold">Source</th>
                <th className="py-2 pr-4 font-semibold">Status</th>
                <th className="py-2 pr-4 font-semibold">Started</th>
              </tr>
            </thead>
            <tbody>
              {runs.value.map((run) => (
                <tr key={run.id} className="border-b border-border last:border-0">
                  <td className="py-3 pr-4">
                    <Link href={`/repurpose/${run.id}`} className="font-semibold text-brand-ocean-blue hover:underline">
                      {runName(run)}
                    </Link>
                    <div className="text-xs text-muted-foreground">{sourceTypeWords(run.sourceType)}</div>
                  </td>
                  <td className="py-3 pr-4">
                    <RunStatus status={run.status} step={run.currentStep} />
                  </td>
                  <td className="py-3 pr-4 text-xs">
                    <Time value={run.createdAt} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
