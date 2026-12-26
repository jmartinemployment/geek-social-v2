import type { Metadata } from "next";
import { Suspense } from "react";
import { AgencyCommandClient } from "@/app/(app)/agency/AgencyCommandClient";
import { AgencySubNav } from "@/app/(app)/agency/AgencySubNav";
import { PageFrame, ReadFailed, Skeleton } from "@/components/ui";
import { outcome, renderApi, requireWorkspace } from "@/lib/geekapi/server";

export const metadata: Metadata = { title: "Clients" };

export default function AgencyPage() {
  return (
    <PageFrame
      title="Client workspaces"
      intro="Monitor connected channel health, pending approvals, and failed posts across every client workspace you manage."
    >
      <AgencySubNav />
      <Suspense fallback={<Skeleton lines={6} />}>
        <AgencyBody />
      </Suspense>
    </PageFrame>
  );
}

async function AgencyBody() {
  const active = await requireWorkspace();
  if (!active.ok) return <ReadFailed what="Your workspace" error={active.error} />;

  const summary = await outcome(() => renderApi.agencySummary());
  if (!summary.ok) return <ReadFailed what="Your client workspaces" error={summary.error} />;

  const canCreateClient =
    !active.value.workspace.demo &&
    summary.value.some((s) => s.role === "owner" || s.role === "admin");

  return (
    <AgencyCommandClient
      activeWorkspaceId={active.value.workspace.id}
      summaries={summary.value}
      canCreateClient={canCreateClient}
    />
  );
}
