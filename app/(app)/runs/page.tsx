import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { LiveRefresh } from "@/components/LiveRefresh";
import { RunStatus } from "@/components/run-status";
import { Time } from "@/components/Time";
import { ButtonLink, Notice, PageFrame, Panel, ReadFailed, Skeleton, tableClass } from "@/components/ui";
import { startWords } from "@/components/run/RunColumns";
import { outcome, renderApi, requireWorkspace } from "@/lib/geekapi/server";
import { runName } from "@/lib/geekapi/runs/names";

export const metadata: Metadata = { title: "Runs" };

export default function Runs() {
  return (
    <PageFrame
      title="Runs"
      intro="Each run turns one source into its pieces. Open one to watch its agents work."
      actions={<ButtonLink href="/runs/new">New run</ButtonLink>}
    >
      <Panel title="Your runs" flush>
        <Suspense fallback={<div className="p-5"><Skeleton lines={5} /></div>}>
          <RunList />
        </Suspense>
      </Panel>
    </PageFrame>
  );
}

async function RunList() {
  const workspace = await requireWorkspace();
  if (!workspace.ok) {
    return (
      <div className="p-5">
        <ReadFailed what="Your workspace" error={workspace.error} />
      </div>
    );
  }
  const runs = await outcome(() => renderApi.runs());
  if (!runs.ok) {
    return (
      <div className="p-5">
        <ReadFailed what="Your runs" error={runs.error} />
      </div>
    );
  }

  return (
    <>
      <LiveRefresh events={["AgentRunUpdated"]} />
      {runs.value.length === 0 ? (
        <div className="p-5">
          <Notice tone="info">
            No runs yet. <Link href="/runs/new" className="font-semibold underline">Start your first one.</Link>
          </Notice>
        </div>
      ) : (
        <table className={`${tableClass.table} min-w-[40rem]`}>
          <thead>
            <tr>
              <th className={tableClass.head}>Run</th>
              <th className={tableClass.head}>Started from</th>
              <th className={tableClass.head}>Status</th>
              <th className={tableClass.head}>Started</th>
            </tr>
          </thead>
          <tbody>
            {runs.value.map((run) => (
              <tr key={run.id} className="last:[&>td]:border-b-0">
                <td className={tableClass.cell}>
                  <Link href={`/runs/${run.id}`} className="font-bold text-navy hover:text-orange hover:underline">
                    {runName(run)}
                  </Link>
                </td>
                <td className={tableClass.cell}>{startWords(run)}</td>
                <td className={tableClass.cell}>
                  <RunStatus status={run.status} step={run.currentStep} />
                </td>
                <td className={tableClass.cell}>
                  <Time value={run.createdAt} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}
