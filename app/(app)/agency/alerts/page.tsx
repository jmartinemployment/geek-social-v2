import type { Metadata } from "next";
import { Suspense } from "react";
import { AgencySubNav } from "@/app/(app)/agency/AgencySubNav";
import { AlertsSettingsClient } from "@/app/(app)/agency/alerts/AlertsSettingsClient";
import { PageFrame, ReadFailed, Skeleton } from "@/components/ui";
import { outcome, renderApi, requireWorkspace } from "@/lib/geekapi/server";

export const metadata: Metadata = { title: "Alerts & reports" };

export default function AgencyAlertsPage() {
  return (
    <PageFrame
      title="Alerts & scheduled reports"
      intro="Configure automated failure notifications, client review alerts, and recurring client performance digests for the active workspace."
    >
      <AgencySubNav />
      <Suspense fallback={<Skeleton lines={6} />}>
        <AlertsBody />
      </Suspense>
    </PageFrame>
  );
}

async function AlertsBody() {
  const active = await requireWorkspace();
  if (!active.ok) return <ReadFailed what="Your workspace" error={active.error} />;

  const alerts = await outcome(() => renderApi.workspaceAlerts());
  if (!alerts.ok) return <ReadFailed what="Your alert settings" error={alerts.error} />;

  return <AlertsSettingsClient workspaceName={active.value.workspace.name} initial={alerts.value} />;
}
